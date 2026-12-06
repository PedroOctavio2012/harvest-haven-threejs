import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SIM_VERSION,
  StationType,
  createDemoScenario,
  createSimulation,
  validateScenario,
} from '../src/engine/octo-vet-engine.mjs';

const makeSim = (extraConfig = {}) => createSimulation(
  createDemoScenario({ config: { randomDelayChance: 0, ...extraConfig } }),
);

test('exports the upgraded Octo Vet simulation version', () => {
  assert.equal(SIM_VERSION, '1.1.0');
});

test('same seed and scenario produce matching deterministic snapshots', () => {
  const a = makeSim();
  const b = makeSim();
  a.run(360);
  b.run(360);
  assert.deepEqual(a.getSnapshot(), b.getSnapshot());
});

test('operational report exposes herd, station and welfare telemetry', () => {
  const sim = makeSim();
  const report = sim.getOperationalReport();
  assert.equal(report.herdSize, 5);
  assert.equal(report.stationCount, 7);
  assert.equal(report.welfare.cows.length, 5);
  assert.ok(report.stateCounts);
});

test('invariants remain valid through a full day with scripted disruptions', () => {
  const sim = createSimulation(createDemoScenario());
  for (let i = 0; i < 1440; i++) {
    sim.step();
    if (i % 10 === 0) assert.equal(sim.getDiagnostics().ok, true);
  }
  assert.equal(sim.assertInvariants().ok, true);
});

test('two-day simulation preserves invariants across day rollover and outages', () => {
  const sim = createSimulation(createDemoScenario());
  for (let i = 0; i < 2880; i++) {
    sim.step();
    if (i % 20 === 0) assert.equal(sim.getDiagnostics().ok, true);
  }
  assert.equal(sim.getDailySummaries().length, 2);
  assert.equal(sim.assertInvariants().ok, true);
});

test('manual task can be scheduled and safely cancelled while pending', () => {
  const sim = makeSim();
  const task = sim.scheduleTask('JER-001', {
    kind: StationType.WATER,
    duration: 5,
    label: 'Octo test hydration task',
  });
  assert.equal(task.status, 'planned');
  const result = sim.cancelTask('JER-001', task.id);
  assert.equal(result.cancelled, true);
  assert.equal(result.task.status, 'cancelled');
  assert.equal(sim.getDiagnostics().ok, true);
});

test('event pagination advances by sequence cursor without duplicate events', () => {
  const sim = makeSim();
  const first = sim.getEventPage({ limit: 4 });
  const second = sim.getEventPage({ afterSeq: first.nextCursor, limit: 4 });
  assert.equal(first.items.length, 4);
  assert.ok(second.items.length > 0);
  assert.ok(second.items[0].seq > first.items.at(-1).seq);
});

test('scenario validation reports invalid configuration instead of throwing', () => {
  const result = validateScenario({ config: { tickMinutes: 0 } });
  assert.equal(result.valid, false);
  assert.ok(result.errors.length > 0);
});
