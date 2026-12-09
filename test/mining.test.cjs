'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { RULES_VERSION, createMatch, tick, command, publicView, playerView } = require('../engine.cjs');

const room = () => createMatch([{ id: 'a' }, { id: 'b' }]);
const mine = match => playerView(match, 'a').mining;
const trips = match => publicView(match).miningConvoys.filter(rig => rig.owner === 'a');
const upgrade = (match, branch) => command(match, 'a', { type: 'upgrade', branch });

test('starter rigs leave each HQ at launch and the first load pays only on the 30-second return', () => {
  assert.equal(RULES_VERSION, 7);
  const m = room();
  assert.deepEqual(mine(m), { rigs: 1, cargo: 12, cycleSeconds: 30, nextCargo: 16, nextCycleSeconds: 25,
    rigCost: 48, cargoCost: 24, driveCost: 18,
    nextDeliverySeconds: 30, nextDeliveryCredits: 12 });
  const board = publicView(m);
  assert.deepEqual(board.miningConvoys, ['a', 'b'].map(owner => ({ owner, index: 0, progress: 0, durationSeconds: 30 })));
  assert.ok(board.players.every(p => !Object.hasOwn(p, 'mining') && !Object.hasOwn(p, 'credits')));
  assert.equal(playerView(m, 'a').incomeRate, 0.70);
  tick(m, 29.75);
  assert.equal(m.players[0].credits, 44.925);
  assert.equal(mine(m).nextDeliverySeconds, 0.25);
  assert.equal(trips(m)[0].progress, 29.75 / 30);
  tick(m, 0.25);
  assert.equal(playerView(m, 'a').credits, 57);
  assert.equal(trips(m)[0].progress, 0);
  tick(m, 30);
  assert.equal(playerView(m, 'a').credits, 78);
});

test('buying a rig starts an empty trip and changing cargo or drive preserves every existing departure', () => {
  const m = room();
  tick(m, 100);
  const before = trips(m)[0];
  assert.equal(upgrade(m, 'rigs'), null);
  assert.deepEqual(trips(m), [before, { owner: 'a', index: 1, progress: 0, durationSeconds: 30 }]);
  assert.equal(upgrade(m, 'cargo'), null);
  assert.equal(upgrade(m, 'drive'), null);
  assert.equal(mine(m).nextCargo, 20);
  assert.equal(mine(m).nextCycleSeconds, 21);
  assert.equal(mine(m).nextDeliverySeconds, 20);
  assert.equal(mine(m).nextDeliveryCredits, 12);
  assert.equal(playerView(m, 'a').incomeRate, 1.58);
  tick(m, 20);
  assert.equal(playerView(m, 'a').credits, 30);
  assert.deepEqual(trips(m).map(t => [t.progress, t.durationSeconds]), [[0, 25], [2 / 3, 30]]);
  assert.equal(mine(m).nextDeliveryCredits, 12);
  tick(m, 10);
  assert.equal(playerView(m, 'a').credits, 45);
  assert.equal(mine(m).nextDeliverySeconds, 15);
  assert.equal(mine(m).nextDeliveryCredits, 16);
  tick(m, 15);
  assert.equal(m.players[0].credits, 65.5);
});

test('coincident deliveries add their locked loads once and restart both rigs', () => {
  const m = room();
  tick(m, 60);
  assert.equal(upgrade(m, 'cargo'), null);
  assert.equal(upgrade(m, 'rigs'), null);
  assert.deepEqual(trips(m).map(r => r.progress), [0, 0]);
  assert.equal(mine(m).nextDeliveryCredits, 28); // The starter departed just before research.
  tick(m, 30);
  assert.equal(playerView(m, 'a').credits, 43);
  assert.equal(mine(m).nextDeliveryCredits, 32);
  assert.deepEqual(trips(m).map(r => r.progress), [0, 0]);
});

test('mining checks cost and max level atomically and charges each level exactly once', () => {
  const m = room();
  const unchanged = structuredClone(m);
  for (const branch of ['rigs', 'economy', '__proto__']) assert.equal(typeof upgrade(m, branch), 'string');
  assert.deepEqual(m, unchanged);
  tick(m, 360);
  const before = playerView(m, 'a').credits;
  for (const [index, branch, cost] of [[0, 'rigs', 48], [1, 'rigs', 80], [0, 'cargo', 24],
    [1, 'cargo', 44], [0, 'drive', 18], [1, 'drive', 36]]) {
    const prior = playerView(m, 'a').credits;
    const costField = branch === 'rigs' ? 'rigCost' : branch + 'Cost';
    assert.equal(mine(m)[costField], cost);
    assert.equal(upgrade(m, branch), null);
    assert.equal(playerView(m, 'a').credits, prior - cost);
    if (index === 1) {
      assert.equal(mine(m)[costField], null);
      assert.equal(typeof upgrade(m, branch), 'string');
      assert.equal(playerView(m, 'a').credits, prior - cost);
    }
  }
  assert.equal(playerView(m, 'a').credits, before - 250);
  assert.equal(mine(m).rigs, 3);
  assert.equal(mine(m).cycleSeconds, 21);
  assert.equal(mine(m).cargo, 20);
  assert.equal(mine(m).nextCargo, null);
  assert.equal(mine(m).nextCycleSeconds, null);
  assert.equal(mine(m).nextDeliveryCredits, 36);
  tick(m, 30);
  assert.equal(mine(m).nextDeliveryCredits, 60);
  assert.equal(mine(m).nextDeliverySeconds, 21);
});

test('checkpoint and replay preserve fractional timing, independent trips, credits and public projections', () => {
  const m = room();
  tick(m, 80.125);
  assert.equal(upgrade(m, 'drive'), null);
  assert.equal(upgrade(m, 'rigs'), null);
  const restored = JSON.parse(JSON.stringify(m));
  assert.deepEqual(publicView(restored), publicView(m));
  tick(m, 98.375);
  for (let i = 0; i < 787; i++) tick(restored, 0.125);
  assert.deepEqual(restored, m);
  assert.deepEqual(playerView(restored, 'a'), playerView(m, 'a'));
  tick(m, 540);
  const ended = structuredClone(m);
  tick(m, 60);
  assert.deepEqual(m, ended);
});

test('a restored older match keeps continuous income and its existing Economy research', () => {
  const old = room();
  for (const player of old.players) delete player.mining;
  old.players[0].economy = 1;
  const m = JSON.parse(JSON.stringify(old));
  assert.deepEqual(publicView(m).miningConvoys, []);
  assert.equal(mine(m), null);
  assert.equal(playerView(m, 'a').incomeRate, 1.05);
  assert.equal(playerView(m, 'a').economyCost, 48);
  for (const branch of ['rigs', 'cargo', 'drive']) assert.equal(typeof upgrade(m, branch), 'string');
  tick(m, 30);
  assert.equal(m.players[0].credits, 67.5);
  assert.equal(upgrade(m, 'economy'), null);
  tick(m, 30);
  assert.equal(m.players[0].credits, 61.5);
  assert.deepEqual(publicView(m).miningConvoys, []);
});

test('practice opponents invest in different mining openings and keep contesting the map', () => {
  const m = createMatch(['a','b','c','d'].map(id => ({ id, bot: true })));
  m.surgeNodeId = 'crown';
  tick(m, 10);
  assert.deepEqual(m.players.map(p => [p.mining.cargo,p.mining.drive]), [[1,0],[0,1],[1,0],[0,1]]);
  tick(m, 90);
  assert.ok(m.players.some(p => p.mining.trips.length >= 2));
  assert.ok(m.players.every(p => p.score > 0));
});
