'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createMatch, command, tick, publicView } = require('../engine.cjs');

function match(mode = 'ffa') {
  const roster = mode === '2v2'
    ? ['a', 'b', 'c', 'd'].map((id, i) => ({ id, teamId: i < 2 ? 'amber' : 'teal' }))
    : [{ id: 'a' }, { id: 'b' }];
  const m = createMatch(roster, { mode });
  m.surgeNodeId = null;
  return m;
}

// Schedule arrivals at specific fixed-step boundaries to exercise exact ties,
// independent of route length or elapsed time between real command requests.
function landing(m, seconds, owner, to, units) {
  const arrival = seconds * 4;
  m.fleets.push({
    id: 'fleet-' + m.nextFleetId++, owner, to, units, from: m.players.find(p => p.id === owner).home,
    arrival, duration: arrival - m.tickNumber
  });
}

function finish(m) {
  tick(m, 540);
  assert.equal(m.phase, 'ended');
  return publicView(m).report;
}

test('a real dispatch records its landing and the exact first lead. Active views keep both private', () => {
  const m = match();
  assert.equal(command(m, 'a', { type: 'send', from: 'base-1', to: 'crown', amount: 6 }), null);
  const landed = m.fleets[0].arrival / 4;
  tick(m, landed + 6);
  const view = publicView(m);
  assert.equal(view.report, null);
  assert.ok(!['initialOwners', 'events', 'leaderMask', 'recentByNode'].some(key => JSON.stringify(view).includes(key)));
  const restored = JSON.parse(JSON.stringify(m));
  const report = finish(m);
  while (restored.phase === 'playing') tick(restored, 0.625);
  assert.deepEqual(publicView(restored).report, report);
  assert.deepEqual(report.initialOwners, { crown: null, gale: null, ember: null, tide: null, quarry: null });
  assert.equal(report.captureCutoffSeconds, null);
  assert.deepEqual(report.events, [
    { type: 'capture', seconds: landed, nodeId: 'crown', fromOwner: null, toOwner: 'a', surge: false, scores: [0, 0] },
    { type: 'lead', seconds: landed + 6, leaders: ['a'], scores: [1, 0],
      capture: { seconds: landed, owner: 'a', nodeId: 'crown', surgeAtCapture: false, surge: false } }
  ]);
  report.initialOwners.gale = 'b';
  report.events[1].scores[0] = 200;
  report.events[1].capture.owner = 'b';
  assert.deepEqual(publicView(restored).report, publicView(m).report);
});

test('ties and retakes use exact charge and a previously held capture expires after 15 seconds', () => {
  const m = match();
  landing(m, 0.25, 'a', 'crown', 6);
  landing(m, 3.25, 'b', 'tide', 6);
  const report = finish(m);
  const leads = report.events.filter(e => e.type === 'lead').slice(0, 5);
  assert.deepEqual(leads.map(e => [e.seconds, e.leaders, e.scores, e.capture?.nodeId ?? null]), [
    [6.25, ['a'], [1, 0], 'crown'], [9.25, ['a','b'], [1, 1], null],
    [12.25, ['a'], [2, 1], 'crown'], [15.25, ['a','b'], [2, 2], null],
    [18.25, ['a'], [3, 2], null]
  ]);
});

test('same-tick landings follow the score event and a neutralized or just-captured relay cannot explain it', () => {
  const m = match();
  landing(m, 0.25, 'a', 'gale', 6);
  landing(m, 6.25, 'b', 'gale', 1);
  landing(m, 6.25, 'a', 'crown', 6);
  landing(m, 6.5, 'a', 'crown', 1); // Reinforcement.
  landing(m, 6.75, 'b', 'crown', 1); // Repelled.
  landing(m, 7, 'b', 'crown', 2); // Takes the relay.
  const { events, stats } = finish(m);
  assert.deepEqual(events.filter(e => e.seconds === 6.25), [
    { type: 'lead', seconds: 6.25, leaders: ['a'], scores: [1, 0], capture: null },
    { type: 'capture', seconds: 6.25, nodeId: 'crown', fromOwner: null, toOwner: 'a', surge: false, scores: [1, 0] },
    { type: 'capture', seconds: 6.25, nodeId: 'gale', fromOwner: 'a', toOwner: null, surge: false, scores: [1, 0] }
  ]);
  assert.deepEqual(events.filter(e => e.type === 'capture' && e.seconds > 6.25)
    .map(e => [e.seconds, e.fromOwner, e.toOwner]), [[7, 'a', 'b']]);
  assert.deepEqual(stats.map(p => p.captures), [2, 1]);
});

test('2v2 pooled charge uses team series, deterministic player owners and a stable simultaneous capture link', () => {
  const run = reverse => {
    const m = match('2v2');
    const arrivals = [['a', 'gale', 6], ['a', 'crown', 3], ['b', 'crown', 4]];
    for (const [owner, node, units] of reverse ? arrivals.reverse() : arrivals) landing(m, 0.25, owner, node, units);
    landing(m, 0.5, 'a', 'crown', 2); // Allied reinforcement keeps b in control.
    tick(m, 3.25);
    assert.deepEqual(publicView(m).players.map(p => p.score), [0, 0, 0, 0]);
    assert.deepEqual(publicView(m).teams.map(t => t.score), [1, 0]);
    return finish(m);
  };
  const report = run(false);
  assert.deepEqual(run(true), report);
  assert.deepEqual(report.seriesIds, ['amber','teal']);
  assert.deepEqual(report.events.filter(e => e.type === 'capture').map(e => [e.nodeId, e.toOwner]), [['crown','b'], ['gale','a']]);
  assert.deepEqual(report.events.find(e => e.type === 'lead'), {
    type: 'lead', seconds: 3.25, scores: [1, 0], leaders: ['amber'],
    capture: { seconds: 0.25, nodeId: 'crown', owner: 'b', surgeAtCapture: false, surge: false }
  });
});

test('capture surge flags follow the new interval and a lead link describes the interval just scored', () => {
  function surging(acquired, lost) {
    const m = match();
    m.surgeNodeId = 'gale';
    landing(m, acquired, 'a', 'gale', 6);
    landing(m, lost, 'b', 'gale', 1);
    return finish(m).events;
  }
  const events = surging(60, 90);
  assert.deepEqual(events.filter(e => e.type === 'capture').map(e => [e.seconds, e.surge]), [[60, true], [90, false]]);
  const lead = events.find(e => e.type === 'lead');
  assert.deepEqual([lead.seconds, lead.capture.surgeAtCapture, lead.capture.surge], [63, true, true]);
  const before = surging(59.75, 91).find(e => e.type === 'lead');
  assert.deepEqual([before.seconds, before.capture.surgeAtCapture, before.capture.surge], [63, false, true]);
  const last = surging(87, 90.25).find(e => e.type === 'lead');
  assert.deepEqual([last.seconds, last.capture.surgeAtCapture, last.capture.surge], [90, true, true]);
});

test('capture detail has a bounded chronological prefix while full counts and lead associations continue', () => {
  const m = match();
  for (let i = 1; i <= 258; i++) landing(m, i / 4, i % 2 ? 'a' : 'b', 'crown', i === 1 ? 6 : 2);
  const report = finish(m);
  assert.equal(report.events.filter(e => e.type === 'capture').length, 256);
  assert.equal(report.captureCutoffSeconds, 257 / 4);
  assert.deepEqual(report.stats.map(p => p.captures), [129, 129]);
  assert.ok(report.events.some(e => e.type === 'lead' && e.capture?.seconds === 258 / 4));
  assert.ok(report.events.every((e, i, list) => i === 0 || list[i - 1].seconds <= e.seconds));
});

test('old tracking retains its real report without acquiring event detail; a new quiet draw has an empty event list', () => {
  const m = match();
  delete m.tracking.replay;
  landing(m, 2, 'a', 'tide', 7);
  const old = finish(m);
  assert.equal(old.stats[0].captures, 1);
  for (const key of ['events', 'initialOwners', 'captureCutoffSeconds']) assert.equal(Object.hasOwn(old, key), false);
  const quiet = finish(match());
  assert.deepEqual(quiet.events, []);
  assert.equal(quiet.captureCutoffSeconds, null);
});
