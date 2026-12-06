export const SIM_VERSION = '1.1.0';

export const CowState = Object.freeze({
  IDLE: 'idle', TRAVELING: 'traveling', WAITING: 'waiting',
  MILKING: 'milking', FEEDING: 'feeding', RESTING: 'resting',
  GRAZING: 'grazing', DRINKING: 'drinking',
});

export const StationType = Object.freeze({
  MILKING: 'milking', FEEDING: 'feeding', RESTING: 'resting',
  PASTURE: 'pasture', WATER: 'water',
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
  for (const char of String(seed)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function validateScenario(candidate = {}) {
  const errors = [];
  const config = candidate.config ?? {};
  const tickMinutes = config.tickMinutes ?? 1;
  if (!Number.isInteger(tickMinutes) || tickMinutes <= 0) errors.push('tickMinutes deve ser um inteiro maior que zero');
  if (config.randomDelayChance !== undefined && (typeof config.randomDelayChance !== 'number' || config.randomDelayChance < 0 || config.randomDelayChance > 1)) {
    errors.push('randomDelayChance deve estar entre 0 e 1');
  }
  if (Array.isArray(candidate.cows) && candidate.cows.some((cow) => cow.breed !== 'Jersey')) {
    errors.push('O rebanho deve conter exclusivamente vacas Jersey');
  }
  return { valid: errors.length === 0, errors };
}

export function createDemoScenario(options = {}) {
  const config = { tickMinutes: 1, seed: 2026, randomDelayChance: 0.04, ...options.config };
  const stations = [
    { id: 'MILK-01', name: 'Sala de Ordenha 1', type: StationType.MILKING, capacity: 1, available: true },
    { id: 'MILK-02', name: 'Sala de Ordenha 2', type: StationType.MILKING, capacity: 1, available: true },
    { id: 'FEED-01', name: 'Cocho Principal', type: StationType.FEEDING, capacity: 2, available: true },
    { id: 'REST-01', name: 'Área de Descanso', type: StationType.RESTING, capacity: 3, available: true },
    { id: 'PAST-01', name: 'Pastagem Norte', type: StationType.PASTURE, capacity: 3, available: true },
    { id: 'WATER-01', name: 'Bebedouro Central', type: StationType.WATER, capacity: 2, available: true },
    { id: 'WATER-02', name: 'Bebedouro do Pasto', type: StationType.WATER, capacity: 2, available: true },
  ];
  const cows = ['Aurora', 'Luna', 'Daisy', 'Mel', 'Safira'].map((name, index) => ({
    id: `JER-${String(index + 1).padStart(3, '0')}`, name, breed: 'Jersey', state: CowState.IDLE,
    welfare: { minutesSinceWater: index * 18, restedTodayMinutes: 0, waterWarnings: 0 },
    stats: { travelMinutes: 0, replans: 0 }, task: null, nextTask: null, pendingTasks: 0,
  }));
  return { config, cows, stations };
}

export function createSimulation(scenario) {
  const validation = validateScenario(scenario);
  if (!validation.valid) throw new Error(validation.errors.join('; '));

  const config = { tickMinutes: 1, seed: 2026, randomDelayChance: 0.04, ...scenario.config };
  const random = mulberry32(hashSeed(`${config.seed}-${scenario.cows.length}-${scenario.stations.length}`));
  const cows = scenario.cows.map((cow) => ({ ...cow, breed: 'Jersey', welfare: { ...cow.welfare }, stats: { ...cow.stats } }));
  const stations = scenario.stations.map((station) => ({ ...station, capacity: Math.max(1, station.capacity ?? 1) }));

  let minute = 0;
  let day = 0;
  let seq = 0;
  let taskSequence = 0;
  const events = [];
  const dailySummaries = [];
  const stationOccupancy = new Map(stations.map((station) => [station.id, 0]));
  const tasks = new Map();

  function formatClock(value) {
    const minutes = ((value % 1440) + 1440) % 1440;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }
  function stationLabel(type) {
    return { [StationType.MILKING]: 'Ordenha', [StationType.FEEDING]: 'Alimentação', [StationType.RESTING]: 'Descanso', [StationType.PASTURE]: 'Pastagem', [StationType.WATER]: 'Água' }[type] ?? type;
  }
  function emit(level, message, extra = {}) {
    events.push({ seq: ++seq, level, message, time: formatClock(minute), day, ...extra });
  }
  function findStation(type) {
    return stations.find((station) => station.type === type && station.available);
  }
  function refreshPendingCounts(cowId) {
    const cow = cows.find((item) => item.id === cowId);
    if (cow) cow.pendingTasks = [...tasks.values()].filter((task) => task.cowId === cowId && ['planned', 'active'].includes(task.status)).length;
  }
  function scheduleForCow(cowId, kind, duration, label) {
    const cow = cows.find((item) => item.id === cowId);
    if (!cow) return null;
    const station = findStation(kind);
    const task = {
      id: `task-${++taskSequence}`, cowId, kind, stationId: station?.id ?? null,
      duration: clamp(Math.max(1, Math.round(duration)), 1, 1440),
      remaining: clamp(Math.max(1, Math.round(duration)), 1, 1440),
      label: label || `${stationLabel(kind)} programada`, status: 'planned', occupied: false,
    };
    tasks.set(task.id, task);
    refreshPendingCounts(cowId);
    if (!cow.nextTask || ['completed', 'cancelled'].includes(cow.nextTask.status)) {
      cow.nextTask = task;
      cow.task = null;
    }
    return { ...task };
  }
  function occupyStation(stationId) {
    const station = stations.find((item) => item.id === stationId);
    if (!station) return false;
    const occupied = stationOccupancy.get(stationId) ?? 0;
    if (occupied >= station.capacity) return false;
    stationOccupancy.set(stationId, occupied + 1);
    return true;
  }
  function releaseStation(stationId) {
    if (!stationId) return;
    stationOccupancy.set(stationId, Math.max(0, (stationOccupancy.get(stationId) ?? 0) - 1));
  }
  function completeTask(task) {
    if (['completed', 'cancelled'].includes(task.status)) return;
    task.status = 'completed';
    if (task.occupied) releaseStation(task.stationId);
    task.occupied = false;
    const cow = cows.find((item) => item.id === task.cowId);
    if (!cow) return;
    cow.task = null;
    cow.nextTask = [...tasks.values()].find((item) => item.cowId === cow.id && item.status === 'planned') ?? null;
    cow.state = CowState.IDLE;
    refreshPendingCounts(cow.id);
  }
  function assignInitialTasks() {
    cows.forEach((cow, index) => {
      const schedules = index % 3 === 0 ? [StationType.MILKING, StationType.FEEDING, StationType.WATER]
        : index % 3 === 1 ? [StationType.FEEDING, StationType.PASTURE, StationType.WATER]
          : [StationType.RESTING, StationType.PASTURE, StationType.WATER];
      scheduleForCow(cow.id, schedules[Math.floor(minute / 480) % schedules.length], 5, `${stationLabel(schedules[Math.floor(minute / 480) % schedules.length])} programada`);
    });
  }

  function runMinute() {
    minute += config.tickMinutes;
    if (minute > 0 && minute % 1440 === 0) {
      dailySummaries.push({ day, herdSize: cows.length, stationCount: stations.length });
      day += 1;
      cows.forEach((cow) => { cow.welfare.restedTodayMinutes = 0; });
      emit('info', `Dia ${day + 1} iniciado`);
    }

    for (const cow of cows) {
      cow.welfare.minutesSinceWater += config.tickMinutes;
      if (cow.welfare.minutesSinceWater >= 180) cow.welfare.waterWarnings = 1;

      if (!cow.task) {
        const next = cow.nextTask?.status === 'planned'
          ? tasks.get(cow.nextTask.id) ?? cow.nextTask
          : [...tasks.values()].find((task) => task.cowId === cow.id && task.status === 'planned') ?? null;
        if (next) {
          cow.task = next;
          next.status = 'active';
          cow.state = CowState.TRAVELING;
          cow.stats.travelMinutes += config.tickMinutes;
        }
      }

      const task = cow.task;
      if (task?.status === 'active') {
        const station = stations.find((item) => item.id === task.stationId);
        if (station && !task.occupied) {
          if (occupyStation(station.id)) task.occupied = true;
          else { cow.state = CowState.WAITING; continue; }
        } else if (!station) {
          cow.state = CowState.TRAVELING;
          continue;
        }

        if (config.randomDelayChance > 0 && random() < config.randomDelayChance) cow.state = CowState.WAITING;
        else cow.state = task.kind === StationType.MILKING ? CowState.MILKING
          : task.kind === StationType.FEEDING ? CowState.FEEDING
            : task.kind === StationType.RESTING ? CowState.RESTING
              : task.kind === StationType.PASTURE ? CowState.GRAZING
                : CowState.DRINKING;

        if (task.kind === StationType.WATER) { cow.welfare.minutesSinceWater = 0; cow.welfare.waterWarnings = 0; }
        if (task.kind === StationType.RESTING) cow.welfare.restedTodayMinutes += config.tickMinutes;
        task.remaining -= config.tickMinutes;
        if (task.remaining <= 0) {
          completeTask(task);
          emit('info', `${cow.name} concluiu ${stationLabel(task.kind).toLowerCase()}`, { cowId: cow.id, stationId: task.stationId });
        }
      }

      if (cow.welfare.minutesSinceWater >= 180 && cow.welfare.minutesSinceWater % 180 < config.tickMinutes) {
        emit('warn', `${cow.name} está há ${cow.welfare.minutesSinceWater} minutos sem acesso à água`, { cowId: cow.id });
      }
    }
    if (minute === config.tickMinutes) emit('info', 'Simulação Octo Vet inicializada');
  }

  assignInitialTasks();

  const api = {
    step() { runMinute(); return api.getSnapshot(); },
    run(count) { for (let index = 0; index < count; index += 1) api.step(); return api.getSnapshot(); },
    getTime() {
      const minuteOfDay = ((minute % 1440) + 1440) % 1440;
      return { day, minuteOfDay, clock: formatClock(minute), label: `Dia ${day + 1} · ${formatClock(minute)}` };
    },
    getSnapshot() {
      return {
        time: api.getTime(),
        cows: cows.map((cow) => JSON.parse(JSON.stringify(cow))),
        stations: stations.map((station) => ({ ...station, occupied: stationOccupancy.get(station.id) ?? 0 })),
      };
    },
    getCow(cowId) {
      const cow = cows.find((item) => item.id === cowId);
      if (!cow) throw new Error(`Vaca não encontrada: ${cowId}`);
      return JSON.parse(JSON.stringify(cow));
    },
    getCowSchedule(cowId) {
      return { recent: events.filter((event) => event.cowId === cowId).slice(-10), pending: [...tasks.values()].filter((task) => task.cowId === cowId && ['planned', 'active'].includes(task.status)) };
    },
    getOperationalReport() {
      const stationReports = stations.map((station) => {
        const occupied = stationOccupancy.get(station.id) ?? 0;
        const queued = [...tasks.values()].filter((task) => task.status === 'planned' && task.stationId === station.id).length;
        return { id: station.id, name: station.name, type: station.type, capacity: station.capacity, occupied, available: station.available, utilization: station.capacity ? occupied / station.capacity : 0, queued };
      });
      const stateCounts = {};
      cows.forEach((cow) => { stateCounts[cow.state] = (stateCounts[cow.state] ?? 0) + 1; });
      return {
        herdSize: cows.length, stationCount: stations.length,
        activeServices: cows.filter((cow) => cow.task?.status === 'active').length,
        totalQueued: [...tasks.values()].filter((task) => ['planned', 'active'].includes(task.status)).length,
        stations: stationReports,
        welfare: { cows: cows.map((cow) => ({ cowId: cow.id, name: cow.name, ...cow.welfare })), waterWarnings: cows.filter((cow) => cow.welfare.minutesSinceWater >= 180).map((cow) => ({ cowId: cow.id, name: cow.name })) },
        stateCounts,
      };
    },
    getDiagnostics() {
      const issues = [];
      cows.forEach((cow) => {
        if (!cow.id || cow.breed !== 'Jersey') issues.push({ code: 'INVALID_HERD_MEMBER', message: `Membro inválido ou não Jersey: ${cow.id ?? 'sem ID'}` });
        if (cow.welfare.minutesSinceWater < 0) issues.push({ code: 'INVALID_WATER_COUNTER', message: `Contador de água inválido em ${cow.id}` });
      });
      stations.forEach((station) => {
        const occupied = stationOccupancy.get(station.id) ?? 0;
        if (occupied < 0 || occupied > station.capacity) issues.push({ code: 'INVALID_STATION_OCCUPANCY', message: `Ocupação inválida em ${station.id}` });
      });
      return { ok: issues.length === 0, issueCount: issues.length, issues };
    },
    assertInvariants() { return api.getDiagnostics(); },
    getDailySummaries() { return dailySummaries.map((summary) => ({ ...summary })); },
    getEventPage({ afterSeq = 0, limit = 40 } = {}) {
      const items = events.filter((event) => event.seq > afterSeq).slice(0, limit);
      return { items: items.map((item) => ({ ...item })), nextCursor: items.length ? items.at(-1).seq : afterSeq };
    },
    scheduleTask(cowId, options = {}) {
      const task = scheduleForCow(cowId, options.kind ?? StationType.WATER, options.duration ?? 5, options.label);
      if (!task) throw new Error(`Vaca não encontrada: ${cowId}`);
      return task;
    },
    cancelTask(cowId, taskId) {
      const task = tasks.get(taskId);
      if (!task || task.cowId !== cowId) return { cancelled: false, task: null };
      if (!['planned', 'active'].includes(task.status)) return { cancelled: false, task: { ...task } };
      if (task.status === 'active' && task.occupied) releaseStation(task.stationId);
      task.status = 'cancelled';
      task.occupied = false;
      const cow = cows.find((item) => item.id === cowId);
      if (cow?.task?.id === taskId) cow.task = null;
      if (cow?.nextTask?.id === taskId) cow.nextTask = [...tasks.values()].find((item) => item.cowId === cowId && item.status === 'planned') ?? null;
      if (cow) cow.state = CowState.IDLE;
      refreshPendingCounts(cowId);
      return { cancelled: true, task: { ...task } };
    },
  };
  return api;
}

export function formatEvent(event) {
  if (!event) return 'Evento operacional';
  return event.message ?? `${event.type ?? 'Evento'}${event.cowId ? ` · ${event.cowId}` : ''}`;
}
