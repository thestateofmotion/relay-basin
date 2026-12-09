'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createMatch, command, tick, publicView, playerView } = require('../engine.cjs');

function room() {
  return createMatch(['North', 'East', 'West'].map(name => ({ id: name, name })));
}

function order(match, player, input) {
  assert.equal(command(match, player, input), null);
}

function until(match, condition) {
  for (let i = 0; i < 120; i++) {
    const board = publicView(match);
    if (condition(board)) return board;
    tick(match, 0.25);
  }
  assert.fail('Condition was not reached within 30 seconds of game time.');
}

const crown = board => board.nodes.find(n => n.id === 'crown');
const fortify = { type: 'fortify', node: 'crown' };

function fromHome(match, player, type, amount) {
  const { home } = publicView(match).players.find(p => p.id === player);
  order(match, player, { type, from: home, to: 'crown', amount });
}

function capture(match) {
  fromHome(match, 'North', 'send', 8);
  const board = until(match, board => !board.fleets.length);
  assert.equal(crown(board).owner, 'North');
  assert.equal(crown(board).units, 3);
}

test('a missile can empty an enemy relay without capturing it', () => {
  const match = room();
  capture(match);
  const before = playerView(match, 'East').credits;
  fromHome(match, 'East', 'missile');
  assert.equal(playerView(match, 'East').credits, before - 24);
  const board = until(match, board => board.impacts.length);
  assert.equal(crown(board).units, 0);
  assert.equal(crown(board).owner, 'North');
  assert.equal(board.impacts[0].damage, 3);
});

test('a relay captured by the launcher during flight takes no friendly damage', () => {
  const match = room();
  fromHome(match, 'North', 'send', 8);
  until(match, board => board.fleets[0]?.progress >= 0.85);
  fromHome(match, 'North', 'missile');
  const board = until(match, board => board.impacts.length);
  assert.equal(crown(board).owner, 'North');
  assert.equal(crown(board).units, 3);
  assert.equal(board.impacts[0].damage, 0);
  assert.equal(board.impacts[0].absorbed, 0);
});

test('a wall blocks squads and missiles, and charges only for a fresh wall', () => {
  const match = room();
  capture(match);
  const before = playerView(match, 'North').credits;
  order(match, 'North', fortify);
  assert.equal(crown(publicView(match)).wall, 5);
  assert.equal(typeof command(match, 'North', fortify), 'string');
  assert.equal(playerView(match, 'North').credits, before - 18);
  fromHome(match, 'East', 'send', 2);
  const afterSquads = until(match, board => !board.fleets.length);
  assert.equal(crown(afterSquads).units, 3);
  assert.equal(crown(afterSquads).wall, 3);
  const afterCredits = playerView(match, 'North').credits;
  assert.equal(typeof command(match, 'North', fortify), 'string');
  assert.equal(playerView(match, 'North').credits, afterCredits);
  fromHome(match, 'West', 'missile');
  const board = until(match, board => board.impacts.length);
  assert.equal(board.impacts[0].absorbed, 3);
  assert.equal(board.impacts[0].damage, 2);
  assert.equal(crown(board).units, 1);
  assert.equal(crown(board).wall, 0);
  order(match, 'North', fortify);
  assert.equal(crown(publicView(match)).wall, 5);
});

test('simultaneous missiles share the same shield and garrison in either launch order', () => {
  for (const attackers of [['East', 'West'], ['West', 'East']]) {
    const match = room();
    capture(match);
    order(match, 'North', fortify);
    for (const attacker of attackers) fromHome(match, attacker, 'missile');
    const board = until(match, board => board.impacts.length);
    assert.equal(board.impacts.length, 2);
    assert.equal(new Set(board.impacts.map(e => e.id)).size, 2);
    assert.equal(board.impacts.reduce((sum, e) => sum + e.absorbed, 0), 5);
    assert.equal(board.impacts.reduce((sum, e) => sum + e.damage, 0), 3);
    assert.equal(crown(board).owner, 'North');
    assert.equal(crown(board).units, 0);
  }
});

test('each match gets its own ID and research stays on the commander screen', () => {
  const match = room();
  order(match, 'East', { type: 'upgrade', branch: 'missiles' });
  const board = publicView(match);
  assert.ok(board.matchId);
  assert.notEqual(board.matchId, publicView(room()).matchId);
  assert.equal(board.matchId, publicView(match).matchId);
  assert.equal(playerView(match, 'East').missileDamage, 7);
  assert.equal(playerView(match, 'West').missileDamage, 5);
  assert.equal(playerView(match, 'spectator'), null);
  for (const player of board.players) {
    for (const key of ['credits', 'missiles', 'missileDamage', 'missilesCost']) {
      assert.equal(Object.hasOwn(player, key), false);
    }
  }
});

const turretOrder = { type: 'turret', node: 'crown' };

function defendedRelay() {
  const match = room();
  capture(match);
  order(match, 'North', turretOrder);
  return match;
}

test('two through eight seats each get an equally fast opening on the larger map', () => {
  for (let seats = 2; seats <= 8; seats++) {
    const match = createMatch(Array.from({ length: seats }, (_, i) => ({ id: 'seat' + i })));
    const board = publicView(match);
    const { width, height } = board.mapSize;
    assert.deepEqual({ width, height }, { width: 1280, height: 760 });
    const range = (a, b) => Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);
    const relays = board.nodes.filter(n => n.kind === 'relay');
    assert.deepEqual(relays.map(r => r.id).sort(), ['crown', 'ember', 'gale', 'quarry', 'tide']);
    board.nodes.forEach((a, i) => {
      for (const b of board.nodes.slice(i + 1)) assert.ok(range(a, b) >= 65, a.id + ' overlaps ' + b.id);
    });
    for (const player of board.players) {
      const base = board.nodes.find(n => n.id === player.home);
      const closest = relays.reduce((a, b) => range(a, base) <= range(b, base) ? a : b);
      order(match, player.id, { type: 'send', from: base.id, to: closest.id, amount: 1 });
    }
    tick(match, 7.25);
    assert.equal(publicView(match).fleets.length, seats);
    tick(match, 0.25);
    assert.equal(publicView(match).fleets.length, 0);
  }
});

test('only the owner can buy one turret per relay and a wall can coexist', () => {
  const match = room();
  assert.equal(typeof command(match, 'North', turretOrder), 'string');
  capture(match);
  const funds = () => playerView(match, 'North').credits;
  const balance = funds();
  assert.equal(playerView(match, 'North').turretCost, 30);
  assert.equal(typeof command(match, 'East', turretOrder), 'string');
  assert.equal(typeof command(match, 'North', { type: 'turret', node: 'base-1' }), 'string');
  order(match, 'North', turretOrder);
  assert.equal(typeof command(match, 'North', turretOrder), 'string');
  assert.equal(funds(), balance - 30);
  tick(match, playerView(match, 'North').mining.nextDeliverySeconds);
  order(match, 'North', fortify);
  assert.equal(crown(publicView(match)).turret, true);
  assert.equal(crown(publicView(match)).wall, 5);
});

test('the turret tracks visibly before firing, respects cooldown, and is lost on capture or tie', () => {
  function assault(amount) {
    const match = defendedRelay();
    fromHome(match, 'East', 'send', amount);
    const hits = new Map();
    let firstLock = null;
    let board = publicView(match);
    for (let time = 0; board.fleets.length && time < 30; time += 0.25) {
      tick(match, 0.25);
      board = publicView(match);
      const relay = crown(board);
      if (relay.turretTarget) {
        firstLock ??= time;
        assert.equal(relay.turretTarget, board.fleets[0].id);
        assert.ok(board.fleets[0].progress >= 0.55);
        assert.ok(relay.turretAim.x >= 0 && relay.turretAim.y >= 0);
      }
      for (const shot of board.turretShots) {
        if (hits.has(shot.id)) continue;
        hits.set(shot.id, time);
        assert.equal(shot.node, 'crown');
        assert.equal(shot.owner, 'North');
        assert.equal(shot.damage, 1);
        assert.equal(shot.ttl, 1.75);
        assert.ok(shot.x >= 0 && shot.x <= 1 && shot.y >= 0 && shot.y <= 1);
      }
    }
    const times = [...hits.values()];
    assert.ok(times.length >= 2);
    assert.ok(firstLock !== null && times[0] - firstLock >= 1);
    for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 1.5);
    const relay = crown(board);
    assert.equal(relay.turret, false);
    assert.equal(relay.turretTarget, null);
    assert.equal(relay.turretAim, null);
    return { hits: hits.size, relay };
  }
  const won = assault(12);
  assert.equal(won.relay.owner, 'East');
  assert.equal(won.relay.units, 12 - won.hits - 3);
  assert.equal(assault(3 + won.hits).relay.owner, null);
});

test('a destroyed convoy never arrives and a fresh observer still sees its shot', () => {
  const match = defendedRelay();
  fromHome(match, 'East', 'send', 1);
  const id = publicView(match).fleets[0].id;
  until(match, board => board.turretShots.length);
  tick(match, 0.75);
  const board = publicView(match);
  assert.equal(board.fleets.length, 0);
  assert.equal(board.turretShots[0].target, id);
  assert.equal(board.turretShots[0].ttl, 1);
  assert.equal(crown(board).units, 3);
  assert.equal(crown(board).turretTarget, null);
  tick(match, 10);
  assert.equal(publicView(match).turretShots.length, 0);
  assert.equal(crown(publicView(match)).units, 3);
});

test('the nearer hostile group keeps the lock when a second one enters range', () => {
  const match = defendedRelay();
  fromHome(match, 'East', 'send', 6);
  const first = publicView(match).fleets[0].id;
  tick(match, 1);
  fromHome(match, 'East', 'send', 4);
  const board = until(match, board => board.fleets.length === 2 && board.fleets.every(f => f.progress >= 0.55));
  assert.equal(crown(board).turretTarget, first);
  assert.ok(board.turretShots.every(shot => shot.target === first));
});

test('a turret ignores allied reinforcements, passing groups and incoming missiles', () => {
  const match = defendedRelay();
  fromHome(match, 'North', 'send', 2);
  fromHome(match, 'East', 'missile');
  order(match, 'West', { type: 'send', from: 'base-3', to: 'gale', amount: 7 });
  for (let i = 0; i < 120; i++) {
    tick(match, 0.25);
    const board = publicView(match);
    assert.equal(crown(board).turretTarget, null);
    assert.equal(crown(board).turretAim, null);
    assert.equal(board.turretShots.length, 0);
  }
  assert.equal(crown(publicView(match)).turret, true);
});

function specialize(branch, node = 'crown') {
  return { type: 'upgrade-turret', node, branch };
}

test('a specialization costs 24 once and each relay can choose a different path', () => {
  const match = room();
  const credits = () => playerView(match, 'North').credits;
  capture(match);
  assert.equal(typeof command(match, 'North', specialize('range')), 'string');
  order(match, 'North', turretOrder);
  const lowFunds = credits();
  assert.ok(lowFunds < 24);
  assert.equal(typeof command(match, 'North', specialize('rapid')), 'string');
  assert.equal(credits(), lowFunds);
  tick(match, 180);
  const before = credits();
  assert.equal(playerView(match, 'North').turretUpgradeCost, 24);
  for (const input of [specialize('unknown'), specialize(null), specialize('range', 'base-1'), specialize('rapid', 'gale')]) {
    assert.equal(typeof command(match, 'North', input), 'string');
  }
  assert.equal(typeof command(match, 'West', specialize('range')), 'string');
  assert.equal(credits(), before);
  assert.equal(crown(publicView(match)).turretUpgrade, null);
  order(match, 'North', specialize('rapid'));
  for (const branch of ['rapid', 'range']) assert.equal(typeof command(match, 'North', specialize(branch)), 'string');
  assert.equal(credits(), before - 24);
  order(match, 'North', fortify);
  order(match, 'North', { type: 'train' });
  order(match, 'North', { type: 'send', from: 'base-1', to: 'gale', amount: 8 });
  until(match, board => !board.fleets.length);
  order(match, 'North', { type: 'turret', node: 'gale' });
  order(match, 'North', specialize('range', 'gale'));
  const board = publicView(match);
  assert.equal(crown(board).wall, 5);
  assert.equal(crown(board).turretUpgrade, 'rapid');
  assert.equal(board.nodes.find(n => n.id === 'gale').turretUpgrade, 'range');
});

test('on the same route, range acquires earlier and rapid shortens only the firing interval', () => {
  function watch(branch) {
    const match = defendedRelay();
    tick(match, 25);
    if (branch) order(match, 'North', specialize(branch));
    order(match, 'East', { type: 'train' });
    order(match, 'East', { type: 'train' });
    fromHome(match, 'East', 'send', 20);
    let lockTime;
    let lockProgress;
    const hits = new Map();
    let board = publicView(match);
    for (let time = 0.25; board.fleets.length && time <= 30; time += 0.25) {
      tick(match, 0.25);
      board = publicView(match);
      if (lockTime === undefined && crown(board).turretTarget) {
        lockTime = time;
        lockProgress = board.fleets[0].progress;
      }
      for (const shot of board.turretShots) {
        if (!hits.has(shot.id)) hits.set(shot.id, time);
        assert.equal(shot.turretUpgrade, branch);
        assert.equal(shot.damage, 1);
      }
    }
    const times = [...hits.values()];
    assert.ok(times.length >= 2);
    assert.equal(times[0] - lockTime, 1);
    const cooldown = branch === 'rapid' ? 0.75 : 1.5;
    for (let i = 1; i < times.length; i++) assert.equal(times[i] - times[i - 1], cooldown);
    assert.equal(crown(board).owner, 'East');
    assert.equal(crown(board).turretUpgrade, null);
    return { lockTime, lockProgress, times };
  }
  const base = watch(null);
  const range = watch('range');
  const rapid = watch('rapid');
  assert.ok(range.lockProgress >= 0.3 && range.lockProgress < 0.33);
  assert.ok(base.lockProgress >= 0.55 && base.lockProgress < 0.58);
  assert.ok(range.lockTime < base.lockTime);
  assert.equal(rapid.lockTime, base.lockTime);
  assert.equal(rapid.times[0], base.times[0]);
  assert.ok(rapid.times.length > base.times.length);
});

test('rapid fire installed during a cooldown retains the time elapsed since the last shot', () => {
  const match = defendedRelay();
  tick(match, 25);
  fromHome(match, 'East', 'send', 12);
  until(match, board => board.turretShots.length);
  tick(match, 0.25);
  order(match, 'North', specialize('rapid'));
  tick(match, 0.25);
  assert.equal(publicView(match).turretShots.length, 1);
  tick(match, 0.25);
  assert.deepEqual(publicView(match).turretShots.map(shot => shot.turretUpgrade), [null, 'rapid']);
  assert.equal(Object.hasOwn(publicView(match).turretShots[0], 'barrel'), false);
  assert.equal(publicView(match).turretShots[1].barrel, 0);
});

test('rapid turret shot events identify the same alternating barrel for every observer', () => {
  const match = defendedRelay();
  tick(match, 25);
  order(match, 'North', specialize('rapid'));
  fromHome(match, 'East', 'send', 12);
  const first = until(match, board => board.turretShots.length).turretShots[0];
  assert.equal(first.barrel, 0);
  tick(match, 2.25);
  const lateObserver = publicView(match).turretShots;
  assert.ok(lateObserver.every(shot => shot.id !== first.id));
  assert.deepEqual(lateObserver.map(shot => shot.barrel), [1, 0, 1]);
  assert.deepEqual(publicView(match).turretShots, lateObserver);
});

test('the surge warns at 45s, activates at 60s and ends at 90s, including across reconnects', () => {
  const match = room();
  tick(match, 44.75);
  assert.equal(publicView(match).surge, null);
  assert.equal(Object.hasOwn(publicView(match), 'surgeNodeId'), false);
  tick(match, 0.25);
  const { nodeId } = publicView(match).surge;
  assert.ok(publicView(match).nodes.some(n => n.kind === 'relay' && n.id === nodeId));
  assert.deepEqual(publicView(match).surge, { nodeId, phase: 'warning', secondsLeft: 15 });
  const restored = JSON.parse(JSON.stringify(match));
  for (const [dt, expected] of [
    [14.75, { nodeId, phase: 'warning', secondsLeft: 1 }],
    [0.25, { nodeId, phase: 'active', secondsLeft: 30 }],
    [29.75, { nodeId, phase: 'active', secondsLeft: 1 }],
    [0.25, null], [30, null]
  ]) {
    tick(match, dt);
    tick(restored, dt);
    assert.deepEqual(publicView(match).surge, expected);
    assert.deepEqual(publicView(restored), publicView(match));
  }
});

// One charge takes 24 quarter-second ticks. Include partial charge to catch any
// one-tick error at phase and capture boundaries, before public integer rounding.
const earned = player => player.score * 24 + player.chargeTicks;

test('holding the marked relay adds exactly five charge; other relays and legacy matches score normally', () => {
  const match = room();
  const relays = match.nodes.filter(n => n.kind === 'relay');
  relays.find(n => n.id === match.surgeNodeId).owner = 'North';
  relays.find(n => n.id !== match.surgeNodeId).owner = 'East';
  const legacy = structuredClone(match);
  delete legacy.surgeNodeId;
  for (const [dt, extraTicks] of [[59.75, 0], [0.25, 0], [0.25, 1], [29.5, 119], [0.25, 120], [0.25, 120]]) {
    tick(match, dt);
    tick(legacy, dt);
    assert.equal(earned(match.players[0]) - earned(legacy.players[0]), extraTicks);
    assert.equal(earned(match.players[1]), earned(legacy.players[1]));
    assert.equal(publicView(legacy).surge, null);
  }
  assert.equal(match.players[0].score - legacy.players[0].score, 5);
});

test('a neutral surge earns nothing and the bonus changes hands on the capture tick', () => {
  const match = room();
  tick(match, 60);
  const nodeId = publicView(match).surge.nodeId;
  const relay = match.nodes.find(n => n.id === nodeId);
  const distance = base => Math.hypot((base.x - relay.x) * 1280, (base.y - relay.y) * 760);
  const [first, second] = match.nodes.filter(n => n.kind === 'base').sort((a, b) => distance(a) - distance(b));
  const owners = new Set();
  for (let elapsed = 0; elapsed < 30; elapsed += 0.25) {
    if (elapsed === 0) order(match, first.owner, { type: 'send', from: first.id, to: nodeId, amount: 6 });
    if (elapsed === 10) order(match, second.owner, { type: 'send', from: second.id, to: nodeId, amount: 8 });
    const owner = relay.owner;
    owners.add(owner);
    const before = match.players.map(earned);
    tick(match, 0.25);
    match.players.forEach((p, i) => assert.equal(earned(p) - before[i], p.id === owner ? 2 : 0));
  }
  assert.deepEqual([...owners], [null, first.owner, second.owner]);
});

test('practice opponents contest a visible surge only when the order is feasible and arrives in time', () => {
  // From the northern HQ, Gale and Quarry are mirror-image routes. A slightly
  // smaller garrison makes Gale the ordinary choice on this board.
  function destination(time, surge, quarryUnits = 5) {
    const match = room();
    tick(match, time - 0.25);
    match.surgeNodeId = surge;
    for (const relay of match.nodes.filter(n => n.kind === 'relay')) relay.units = 80;
    match.nodes.find(n => n.id === 'gale').units = 4;
    match.nodes.find(n => n.id === 'quarry').units = quarryUnits;
    const bot = match.players[0];
    bot.bot = true;
    bot.nextBotTick = match.tickNumber + 1;
    tick(match, 0.25);
    return publicView(match).fleets.find(f => f.owner === bot.id)?.to;
  }
  for (const time of [44.75, 45, 60, 89, 90]) assert.equal(destination(time, null), 'gale');
  assert.equal(destination(44.75, 'quarry'), 'gale');
  assert.equal(destination(45, 'quarry'), 'quarry');
  assert.equal(destination(60, 'quarry'), 'quarry');
  assert.equal(destination(60, 'quarry', 80), 'gale');
  assert.equal(destination(89, 'quarry'), 'gale');
  assert.equal(destination(90, 'quarry'), 'gale');
});

test('ending a match hides any announced surge', () => {
  const match = room();
  tick(match, 60);
  assert.equal(publicView(match).surge.phase, 'active');
  match.players[0].score = 100;
  tick(match, 0.25);
  assert.equal(publicView(match).phase, 'ended');
  assert.equal(publicView(match).surge, null);
});
