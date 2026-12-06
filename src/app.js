import {
  SIM_VERSION,
  CowState,
  StationType,
  createDemoScenario,
  createSimulation,
  formatEvent,
} from './engine/octo-vet-engine.mjs';
import { mountFarmScene } from './octo-vet-visual.js';

const $ = (selector) => document.querySelector(selector);
const els = {
  play: $('#play-button'), step: $('#step-button'), reset: $('#reset-button'), speed: $('#speed-select'),
  status: $('#run-status'), clock: $('#clock-label'), progress: $('#day-progress'), progressLabel: $('#day-progress-label'),
  herd: $('#metric-herd'), active: $('#metric-active'), queue: $('#metric-queue'), water: $('#metric-water'),
  integrity: $('#metric-integrity'), integritySub: $('#metric-integrity-sub'), cows: $('#cow-table'), cowCount: $('#cow-count'),
  stations: $('#station-list'), stationCount: $('#station-count'), events: $('#event-list'), diagnosticBadge: $('#diagnostic-badge'),
  diagnosticCopy: $('#diagnostic-copy'), diagnosticDetails: $('#diagnostic-details'), dialog: $('#cow-dialog'),
  dialogName: $('#dialog-cow-name'), dialogId: $('#dialog-cow-id'), dialogContent: $('#dialog-cow-content'),
};

const farmScene = mountFarmScene($('#farm-scene'));
let simulation;
let running = false;
let timer = null;
let lastEventSeq = 0;

const stateLabels = {
  [CowState.IDLE]: 'Livre', [CowState.TRAVELING]: 'Em deslocamento', [CowState.WAITING]: 'Na fila',
  [CowState.MILKING]: 'Ordenha', [CowState.FEEDING]: 'Alimentação', [CowState.RESTING]: 'Descanso',
  [CowState.GRAZING]: 'Pastagem', [CowState.DRINKING]: 'Bebendo',
};
const stationLabels = {
  [StationType.MILKING]: 'Ordenha', [StationType.FEEDING]: 'Alimentação', [StationType.RESTING]: 'Descanso',
  [StationType.PASTURE]: 'Pastagem', [StationType.WATER]: 'Água',
};

function createFarm() {
  stopSimulation();
  simulation = createSimulation(createDemoScenario({ config: { randomDelayChance: 0.04 } }));
  lastEventSeq = 0;
  els.events.replaceChildren();
  render();
}
function stepSimulation() { simulation.step(); render(); }
function startSimulation() {
  if (running) return;
  running = true;
  els.play.textContent = 'Ⅱ Pausar';
  els.status.classList.add('running');
  els.status.innerHTML = '<i></i> EM EXECUÇÃO';
  timer = window.setInterval(() => {
    const speed = Number(els.speed.value);
    for (let tick = 0; tick < speed; tick += 1) simulation.step();
    render();
  }, 250);
}
function stopSimulation() {
  running = false;
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  if (els.play) {
    els.play.textContent = '▶ Iniciar';
    els.status.classList.remove('running');
    els.status.innerHTML = '<i></i> PAUSADA';
  }
}
function render() {
  const snapshot = simulation.getSnapshot();
  const report = simulation.getOperationalReport();
  const diagnostics = simulation.getDiagnostics();
  const time = snapshot.time;
  const progress = Math.min(100, (time.minuteOfDay / 1440) * 100);
  els.clock.textContent = `DIA ${String(time.day + 1).padStart(2, '0')} · ${time.clock}`;
  els.progress.style.width = `${progress}%`;
  els.progressLabel.textContent = `${Math.floor(progress)}%`;
  els.herd.textContent = report.herdSize;
  els.active.textContent = report.activeServices;
  els.queue.textContent = report.totalQueued;
  els.water.textContent = report.welfare.waterWarnings.length;
  els.integrity.textContent = diagnostics.ok ? 'OK' : 'ERRO';
  els.integritySub.textContent = diagnostics.ok ? 'sem inconsistências' : `${diagnostics.issueCount} problema(s)`;
  els.cowCount.textContent = `${snapshot.cows.length} animais`;
  els.stationCount.textContent = `${snapshot.stations.length} unidades`;
  renderCows(snapshot.cows);
  renderStations(report.stations);
  renderEvents();
  renderDiagnostics(diagnostics);
  farmScene.update(snapshot, report);
}
function renderCows(cows) {
  els.cows.innerHTML = cows.map((cow) => {
    const task = cow.task ?? cow.nextTask;
    const taskLabel = task ? `${task.label} · ${task.status === 'active' ? 'em andamento' : 'próxima'}` : 'Sem tarefa prevista';
    const stateClass = cow.state === CowState.TRAVELING ? 'state-traveling'
      : cow.state === CowState.WAITING ? 'state-waiting'
        : cow.state === CowState.IDLE ? 'state-idle' : '';
    return `<tr>
      <td><span class="cow-name">${escapeHtml(cow.name)}</span><span class="cow-id">${escapeHtml(cow.id)} · Jersey</span></td>
      <td><span class="state-tag ${stateClass}">${escapeHtml(stateLabels[cow.state] ?? cow.state)}</span></td>
      <td>${escapeHtml(taskLabel)}</td>
      <td>${formatDuration(cow.welfare.minutesSinceWater)}</td>
      <td><button class="small-action" data-cow="${escapeHtml(cow.id)}">Perfil</button></td>
    </tr>`;
  }).join('');
  els.cows.querySelectorAll('[data-cow]').forEach((button) => {
    button.addEventListener('click', () => showCowProfile(button.dataset.cow));
  });
}
function renderStations(stations) {
  els.stations.innerHTML = stations.map((station) => {
    const ratio = Math.min(100, station.utilization * 100);
    const status = station.available ? `${station.occupied}/${station.capacity} ocupadas` : 'Indisponível';
    return `<div class="station-row ${station.available ? '' : 'unavailable'}">
      <div class="station-top"><div><div class="station-name">${escapeHtml(station.name)}</div><div class="station-meta">${escapeHtml(stationLabels[station.type] ?? station.type)}</div></div>
      <div class="station-meta">${status} · ${station.queued} na fila</div></div>
      <div class="station-bar"><span style="width:${ratio}%"></span></div></div>`;
  }).join('');
}
function renderEvents() {
  const page = simulation.getEventPage({ afterSeq: lastEventSeq, limit: 40 });
  if (!page.items.length) return;
  const html = page.items.map((event) => {
    lastEventSeq = Math.max(lastEventSeq, event.seq);
    const level = ['info', 'warn', 'alert', 'error'].includes(event.level) ? event.level : 'info';
    return `<div class="event-item ${level}"><span class="event-time">${escapeHtml(event.time ?? '--:--')}</span>
      <span class="event-message"><span class="event-level">${escapeHtml(level)}</span>${escapeHtml(event.message ?? formatEvent(event))}</span></div>`;
  }).join('');
  els.events.insertAdjacentHTML('afterbegin', html);
  while (els.events.children.length > 45) els.events.lastElementChild.remove();
}
function renderDiagnostics(report) {
  els.diagnosticBadge.textContent = report.ok ? 'ÍNTEGRO' : 'ATENÇÃO';
  els.diagnosticBadge.classList.toggle('error', !report.ok);
  els.diagnosticCopy.textContent = report.ok
    ? `Motor consistente. ${report.issueCount} inconsistências encontradas na última verificação.`
    : `${report.issueCount} inconsistência(s) detectada(s) no motor.`;
  els.diagnosticDetails.innerHTML = report.issues.slice(0, 5).map((issue) =>
    `<div class="diagnostic-issue"><strong>${escapeHtml(issue.code)}</strong> · ${escapeHtml(issue.message)}</div>`
  ).join('');
}
function showCowProfile(cowId) {
  const cow = simulation.getCow(cowId);
  const schedule = simulation.getCowSchedule(cowId);
  els.dialogName.textContent = cow.name;
  els.dialogId.textContent = `${cow.id} · Raça ${cow.breed}`;
  els.dialogContent.innerHTML = `<div class="profile-grid">
    <div class="profile-stat"><span>Estado atual</span><strong>${escapeHtml(stateLabels[cow.state] ?? cow.state)}</strong></div>
    <div class="profile-stat"><span>Tempo desde água</span><strong>${formatDuration(cow.welfare.minutesSinceWater)}</strong></div>
    <div class="profile-stat"><span>Descanso acumulado</span><strong>${formatDuration(cow.welfare.restedTodayMinutes)}</strong></div>
    <div class="profile-stat"><span>Tarefas pendentes</span><strong>${cow.pendingTasks}</strong></div>
    <div class="profile-stat"><span>Deslocamento</span><strong>${formatDuration(cow.stats.travelMinutes)}</strong></div>
    <div class="profile-stat"><span>Replanejamentos</span><strong>${cow.stats.replans}</strong></div></div>
    <p class="dialog-subtitle">Próxima atividade: ${escapeHtml(cow.nextTask?.label ?? 'Nenhuma')}</p>
    <p class="dialog-subtitle">Histórico recente: ${schedule.recent.length} registro(s).</p>`;
  els.dialog.showModal();
}
function formatDuration(minutes) {
  const safe = Math.max(0, Math.floor(minutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return hours ? `${hours}h ${String(mins).padStart(2, '0')}m` : `${mins} min`;
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

els.play.addEventListener('click', () => running ? stopSimulation() : startSimulation());
els.step.addEventListener('click', () => { stopSimulation(); stepSimulation(); });
els.reset.addEventListener('click', createFarm);
$('#engine-version').textContent = `v${SIM_VERSION}`;
window.addEventListener('beforeunload', () => { stopSimulation(); farmScene.dispose(); });
createFarm();
