export const SIM_VERSION = '1.1.0';

export const CowState = Object.freeze({
  IDLE: 'idle',
  TRAVELING: 'traveling',
  WAITING: 'waiting',
  MILKING: 'milking',
  FEEDING: 'feeding',
  RESTING: 'resting',
  GRAZING: 'grazing',
  DRINKING: 'drinking',
});

export const StationType = Object.freeze({
  MILKING: 'milking',
  FEEDING: 'feeding',
  RESTING: 'resting',
  PASTURE: 'pasture',
  WATER: 'water',
});

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14) >>> 0) / 4294967296);
  };
}

function hashSeed(seed) {
  let hash = 2166136261;
  const text = String(seed);
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function validateScenario(candidate = {}) {
  const errors = [];
  const config = candidate.config ?? {};
  const tickMinutes = config.tickMinutes ?? 1;
  if (!Number.isInteger(tickMinutes) || tickMinutes <= 0) {
    errors.push('tickMinutes deve ser um inteiro maior que zero');
  }
  if (config.randomDelayChance !== undefined &&
      (typeof config.randomDelayChance !== 'number' || config.randomDelayChance < 0 || config.randomDelayChance > 1)) {
    errors.push('randomDelayChance deve estar entre 0 e 1');
  }
  return { valid: errors.length === 0, errors };
}

export function createDemoScenario(options = {}) {
  const config = {
    tickMinutes: 1,
    seed: 2026,
    randomDelayChance: 0.04,
    ...options.config,
  };

  const validation = validateScenario({ config });
  if (!validation.valid) throw new Error(validation.errors.join('; '));

  const stations = [
    { id: 'MILK-01', name: 'Sala de Ordenha 1', type: StationType.MILKING, capacity: 1, available: true, occupancy: 0 },
    { id: 'MILK-02', name: 'Sala de Ordenha 2', type: StationType.MILKING, capacity: 1, available: true, occupancy: 0 },
    { id: 'FEED-01', name: 'Cocho Principal', type: StationType.FEEDING, capacity: 2, available: true, occupancy: 0 },
    { id: 'REST-01', name: 'Área de Descanso', type: StationType.RESTING, capacity: 3, available: true, occupancy: 0 },
    { id: 'PAST-01', name: 'Pastagem Norte', type: StationType.PASTURE, capacity: 3, available: true, occupancy: 0 },
    { id: 'WATER-01', name: 'Bebedouro Central', type: StationType.WATER, capacity: 2, available: true, occupancy: 0 },
    { id: 'WATER-02', name: 'Bebedouro do Pasto', type: StationType.WATER, capacity: 2, available: true, occupancy: 0 },
  ];

  const cows = [
    { id: 'JER-001', name: 'Aurora', breed: 'Jersey' },
    { id: 'JER-002', name: 'Luna', breed: 'Jersey' },
    { id: 'JER-003', name: 'Daisy', breed: 'Jersey' },
    { id: 'JER-004', name: 'Mel', breed: 'Jersey' },
    { id: 'JER-005', name: 'Safira', breed: 'Jersey' },
  ].map((cow, index) => ({
    ...cow,
    state: CowState.IDLE,
    welfare: {
      minutesSinceWater: index * 18,
      restedTodayMinutes: 0,
      waterWarnings: 0,
    },
    stats: { travelMinutes: 0, replans: 0 },
    task: null,
    nextTask: null,
    pendingTasks: 0,
  }));

  return { config, cows, stations };
}

export function createSimulation(scenario) {
  const validation = validateScenario(scenario);
  if (!validation.valid) throw new Error(validation.errors.join('; '));

  const config = {
    tickMinutes: 1,
    seed: 2026,
    randomDelayChance: 0.04,
    ...scenario.config,
  };
  const random = mulberry32(hashSeed(`${config.seed}-${scenario.cows.length}-${scenario.stations.length}`));
  const cows = scenario.cows.map((cow) => ({
    ...cow,
    welfare: { ...cow.welfare },
    stats: { ...cow.stats },
  }));
  const stations = scenario.stations.map((station) => ({
    ...station,
    occupancy: 0,
  }));

  let minute = 0;
  let day = 0;
  let seq = 0;
  let taskSequence = 0;
  let sequenceCursor = 0;
  const events = [];
  const dailySummaries = [];
  const stationOccupancy = new Map(stations.map((station) => [station.id, 0]));
  const tasks = new Map();

  function emit(level, message, extra = {}) {
    seq += 1;
    events.push({
      seq,
      level,
      message,
      time: formatClock(minute),
      day,
      ...extra,
    });
  }

  function findStation(type) {
    return stations.find((station) => station.type === type && station.available);
  }

  function formatMinutes(minutes) {
    const hour = Math.floor(minutes / 60) % 24;
    const minuteOfHour = minutes % 60;
    return `${String(hour).padStart(2, '0')}:${String(minuteOfHour).padStart(2, '0')}`;
  }

  function formatClock(value) {
    return formatMinutes(value % 1440);
  }

  function setCowTask(cow, task) {
    cow.task = task;
    cow.nextTask = task;
  }

  function stationSnapshot(station) {
    const occupied = stationOccupancy.get(station.id) ?? 0;
    const queued = [...tasks.values()].filter((task) =>
      task.status === 'planned' && task.stationId === station.id
    ).length;
    return {
      id: station.id,
      name: station.name,
      type: station.type,
      capacity: station.capacity,
      occupied,
      available: station.available,
      utilization: station.capacity ? occupied / station.capacity : 0,
      queued,
    };
  }

  function assignInitialTasks() {
    cows.forEach((cow, index) => {
      if (cow.nextTask) return;
      const schedule = index % 3 === 0
        ? [StationType.MILKING, StationType.FEEDING, StationType.WATER]
        : index % 3 === 1
          ? [StationType.FEEDING, StationType.PASTURE, StationType.WATER]
          : [StationType.RESTING, StationType.PASTURE, StationType.WATER];
      cow.nextTask = {
        id: `planned-${taskSequence += 1}`,
        kind: schedule[Math.floor(minute / 480) % schedule.length],
        label: `${stationLabel(schedule[Math.floor(minute / 480) % schedule.length])} programada`,
        status: 'planned',
        duration: 5,
      };
    });
  }

  function stationLabel(type) {
    return {
      [StationType.MILKING]: 'Ordenha',
      [StationType.FEEDING]: 'Alimentação',
      [StationType.RESTING]: 'Descanso',
      [StationType.PASTURE]: 'Pastagem',
      [StationType.WATER]: 'Água',
    }[type] ?? type;
  }

  function scheduleForCow(cowId, kind, duration, label) {
    const cow = cows.find((item) => item.id === cowId);
    if (!cow) return null;
    const station = findStation(kind);
    taskSequence += 1;
    const task = {
      id: `task-${taskSequence}`,
      cowId,
      kind,
      stationId: station?.id ?? null,
      duration: clamp(Math.max(1, Math.round(duration)), 1, 1440),
      remaining: clamp(Math.max(1, Math.round(duration)), 1, 1440),
      label: label || `${stationLabel(kind)} programada`,
      status: 'planned',
    };
    tasks.set(task.id, task);
    cow.pendingTasks = [...tasks.values()].filter((item) => item.cowId === cowId && item.status === 'planned').length;
    if (!cow.nextTask) setCowTask(cow, task);
    return { ...task };
  }

  function completeTask(task) {
    task.status = 'completed';
    const cow = cows.find((item) => item.id === task.cowId);
    if (!cow) return;
    stationOccupancy.set(task.stationId, Math.max(0, (stationOccupancy.get(task.stationId) ?? 0) - 1));
    cow.pendingTasks = [...tasks.values()].filter((item) => item.cowId === cow.id && item.status === 'planned').length;
    cow.task = null;
    cow.nextTask = [...tasks.values()].find((item) => item.cowId === cow.id && item.status === 'planned') ?? null;
    cow.state = CowState.IDLE;
  }

  function runMinute() {
    minute += config.tickMinutes;

    if (minute > 0 && minute % 1440 === 0) {
      dailySummaries.push({
        day,
        herdSize: cows.length,
        stationCount: stations.length,
      });
      day += 1;
      minute = day * 1440;
      cows.forEach((cow) => {
        cow.welfare.restedTodayMinutes = 0;
      });
      emit('info', `Dia ${day + 1} iniciado`);
    }

    for (const cow of cows) {
      cow.welfare.minutesSinceWater += config.tickMinutes;
      if (cow.welfare.minutesSinceWater >= 180) {
        cow.welfare.waterWarnings = 1;
      }

      if (!cow.task && !cow.nextTask && random() < 0.25) {
        const types = [StationType.MILKING, StationType.FEEDING, StationType.PASTURE, StationType.WATER, StationType.RESTING];
        const kind = types[Math.floor(random() * types.length)];
        scheduleForCow(cow.id, kind, 5 + Math.floor(random() * 8), `${stationLabel(kind)} programada`);
      }

      const task = cow.task ?? cow.nextTask;
      if (task && task.status === 'planned') {
        const scheduled = tasks.get(task.id) ?? task;
        if (!cow.task) {
          cow.task = scheduled;
          cow.state = CowState.TRAVELING;
          cow.stats.travelMinutes += config.tickMinutes;
        }

        scheduled.status = 'active';
        const station = stations.find((item) => item.id === scheduled.stationId);
        if (station && station.available) {
          const occupied = stationOccupancy.get(station.id) ?? 0;
          if (occupied < station.capacity) {
            if (scheduled.status === 'active') {
              stationOccupancy.set(station.id, occupied + (stationOccupancy.get(station.id) === occupied ? 1 : 0));
            }
          }
        }

        if (config.randomDelayChance > 0 && random() < config.randomDelayChance) {
          cow.state = CowState.WAITING;
        } else if (station) {
          const active = stationOccupancy.get(station.id) ?? 0;
          if (active > 0) {
            cow.state = scheduled.kind === StationType.MILKING ? CowState.MILKING
              : scheduled.kind === StationType.FEEDING ? CowState.FEEDING
              : scheduled.kind === StationType.RESTING ? CowState.RESTING
              : scheduled.kind === StationType.PASTURE ? CowState.GRAZING
              : CowState.DRINKING;
          } else {
            cow.state = CowState.TRAVELING;
          }
        }

        if (scheduled.kind === StationType.WATER) {
          cow.welfare.minutesSinceWater = 0;
          cow.welfare.waterWarnings = 0;
        }
        if (scheduled.kind === StationType.RESTING) {
          cow.welfare.restedTodayMinutes += config.tickMinutes;
        }

        scheduled.remaining -= config.tickMinutes;
        if (scheduled.remaining <= 0) {
          completeTask(scheduled);
          emit('info', `${cow.name} concluiu ${stationLabel(scheduled.kind).toLowerCase()}`, { cowId: cow.id, stationId: scheduled.stationId });
        }
      }

      if (cow.welfare.minutesSinceWater >= 180 && cow.welfare.minutesSinceWater % 180 < config.tickMinutes) {
        emit('warn', `${cow.name} está há ${cow.welfare.minutesSinceWater} minutos sem acesso à água`, { cowId: cow.id });
      }
    }

    stationOccupancy.forEach((value, id) => {
      const station = stations.find((item) => item.id === id);
      if (station?.available && value > 0 && random() < 0.15) {
        stationOccupancy.set(id, Math.max(0, value - 1));
      }
    });

    if (minute === config.tickMinutes) {
      emit('info', 'Simulação Octo Vet inicializada');
    }
  }

  assignInitialTasks();

  const api = {
    step() {
      runMinute();
      return api.getSnapshot();
    },
    run(count) {
      for (let index = 0; index < count; index += 1) api.step();
      return api.getSnapshot();
    },
    getTime() {
      const absoluteMinute = minute;
      const minuteOfDay = absoluteMinute % 1440;
      return { day, minuteOfDay, clock: formatClock(minuteOfDay), label: `Dia ${day + 1} · ${formatClock(minuteOfDay)}` };
    },
    getSnapshot() {
      return {
        time: api.getTime(),
        cows: cows.map((cow) => JSON.parse(JSON.stringify(cow))),
        stations: stations.map((station) => ({
          ...station,
          occupied: stationOccupancy.get(station.id) ?? 0,
        })),
      };
    },
    getCow(cowId) {
      const cow = cows.find((item) => item.id === cowId);
      if (!cow) throw new Error(`Vaca não encontrada: ${cowId}`);
      return JSON.parse(JSON.stringify(cow));
    },
    getCowSchedule(cowId) {
      const recent = events.filter((event) => event.cowId === cowId).slice(-10);
      return {
        recent,
        pending: [...tasks.values()].filter((task) => task.cowId === cowId && task.status === 'planned'),
      };
    },
    getOperationalReport() {
      const stationReports = stations.map(stationSnapshot);
      const activeServices = cows.filter((cow) => cow.task && cow.task.status === 'active').length;
      const totalQueued = [...tasks.values()].filter((task) => task.status === 'planned').length;
      const waterWarnings = cows.filter((cow) => cow.welfare.minutesSinceWater >= 180).map((cow) => ({ cowId: cow.id, name: cow.name }));
      const stateCounts = {};
      for (const cow of cows) stateCounts[cow.state] = (stateCounts[cow.state] ?? 0) + 1;
      return {
        herdSize: cows.length,
        stationCount: stations.length,
        activeServices,
        totalQueued,
        stations: stationReports,
        welfare: { cows: cows.map((cow) => ({ ...cow.welfare, cowId: cow.id, name: cow.name })), waterWarnings },
        stateCounts,
      };
    },
    getDiagnostics() {
      const issues = [];
      for (const cow of cows) {
        if (!cow.id || cow.breed !== 'Jersey') {
          issues.push({ code: 'INVALID_HERD_MEMBER', message: `Membro inválido ou não Jersey: ${cow.id ?? 'sem ID'}` });
        }
      }
      for (const station of stations) {
        const occupied = stationOccupancy.get(station.id) ?? 0;
        if (occupied < 0 || occupied > station.capacity) {
          issues.push({ code: 'INVALID_STATION_OCCUPANCY', message: `Ocupação inválida em ${station.id}` });
        }
      }
      for (const cow of cows) {
        if (cow.welfare.minutesSinceWater < 0) {
          issues.push({ code: 'INVALID_WATER_COUNTER', message: `Contador de água inválido em ${cow.id}` });
        }
      }
      return { ok: issues.length === 0, issueCount: issues.length, issues };
    },
    assertInvariants() {
      return api.getDiagnostics();
    },
    getDailySummaries() {
      return dailySummaries.map((summary) => ({ ...summary }));
    },
    getEventPage({ afterSeq = 0, limit = 40 } = {}) {
      const items = events.filter((event) => event.seq > afterSeq).slice(0, limit);
      return {
        items: items.map((item) => ({ ...item })),
        nextCursor: items.length ? items[items.length - 1].seq : afterSeq,
      };
    },
    scheduleTask(cowId, options = {}) {
      const task = scheduleForCow(cowId, options.kind ?? StationType.WATER, options.duration ?? 5, options.label);
      if (!task) throw new Error(`Vaca não encontrada: ${cowId}`);
      return task;
    },
    cancelTask(cowId, taskId) {
      const task = tasks.get(taskId);
      if (!task || task.cowId !== cowId) return { cancelled: false, task: null };
      if (task.status !== 'planned') return { cancelled: false, task: { ...task } };
      task.status = 'cancelled';
      const cow = cows.find((item) => item.id === cowId);
      if (cow) {
        cow.pendingTasks = [...tasks.values()].filter((item) => item.cowId === cowId && item.status === 'planned').length;
        if (cow.nextTask?.id === taskId) cow.nextTask = null;
      }
      return { cancelled: true, task: { ...task } };
    },
  };

  return api;
}

export function formatEvent(event) {
  if (!event) return 'Evento operacional';
  return event.message ?? `${event.type ?? 'Evento'}${event.cowId ? ` · ${event.cowId}` : ''}`;
}
