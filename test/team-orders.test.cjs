'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { RULES_VERSION, createMatch, tick, command, publicView, playerView, travelSeconds } = require('../engine.cjs');

const roster = [
  { id: 'a', teamId: 'amber' }, { id: 'b', teamId: 'amber' },
  { id: 'c', teamId: 'teal' }, { id: 'd', teamId: 'teal' }
];
const teams = () => createMatch(roster, { mode: '2v2' });
const node = (m, id) => m.nodes.find(n => n.id === id);
const give = (m, who, input) => assert.equal(command(m, who, input), null);
const send = (m, who, from, to, amount) => give(m, who, { type: 'send', from, to, amount });

test('2v2 requires two players per team and old FFA snapshots preserve the original rules', () => {
  assert.ok(RULES_VERSION >= 6);
  assert.throws(() => createMatch(roster.slice(1), { mode: '2v2' }));
  assert.throws(() => createMatch([...roster.slice(0, 3), { id: 'd', teamId: 'amber' }], { mode: '2v2' }));
  const team = publicView(teams());
  assert.equal(team.mode, '2v2');
  assert.deepEqual(team.teams, [{ id: 'amber', name: 'Amber', score: 0 }, { id: 'teal', name: 'Teal', score: 0 }]);
  assert.deepEqual(team.players.map(p => p.teamId), roster.map(p => p.teamId));
  const legacy = createMatch(roster);
  delete legacy.mode;
  node(legacy, 'crown').owner = 'b';
  give(legacy, 'a', { type: 'missile', from: 'base-1', to: 'crown' });
  assert.equal(publicView(legacy).mode, 'ffa');
  assert.deepEqual(publicView(legacy).teams, []);
  assert(!Object.hasOwn(publicView(legacy).players[0], 'teamId'));
});

test('friendly arrivals reinforce a teammate and both commanders retain personal command permissions', () => {
  const m = teams();
  const relay = node(m, 'crown');
  relay.owner = 'b';
  give(m, 'b', { type: 'turret', node: 'crown' });
  tick(m, playerView(m, 'b').mining.nextDeliverySeconds);
  give(m, 'b', { type: 'fortify', node: 'crown' });
  for (const bad of [
    { type: 'send', from: 'crown', to: 'gale', amount: 1 },
    { type: 'missile', from: 'crown', to: 'gale' },
    { type: 'missile', from: 'base-1', to: 'crown' },
    { type: 'upgrade-turret', node: 'crown', branch: 'rapid' }
  ]) assert.equal(typeof command(m, 'a', bad), 'string');
  send(m, 'a', 'base-1', 'crown', 8);
  const eta = travelSeconds(publicView(m), node(m, 'base-1'), relay);
  tick(m, eta - 0.25);
  assert.equal(m.fleets.length, 1);
  assert.equal(m.fleets[0].units, 8);
  tick(m, 0.25);
  assert.equal(m.fleets.length, 0);
  assert.equal(relay.owner, 'b');
  assert.equal(relay.units, 13);
  assert.equal(relay.wall, 5);
  assert.ok(relay.turret);
  assert.equal(m.nextShotId, 1);
});

test('allied assaults combine irrespective of arrival order or subdivided fleets', () => {
  function assault(troops, defender = 'c') {
    const m = teams();
    const relay = node(m, 'crown');
    relay.owner = defender;
    for (const [who, amount] of troops) {
      const home = m.players.find(p => p.id === who).home;
      send(m, who, home, relay.id, amount);
    }
    // Force all authored orders to touch down on the same simulation boundary.
    for (const fleet of m.fleets) fleet.arrival = m.tickNumber + 1;
    tick(m, 0.25);
    return [relay.owner, relay.units];
  }
  assert.deepEqual(assault([['a',3],['b',4]]), ['b',2]);
  assert.deepEqual(assault([['b',2],['a',3],['b',2]]), ['b',2]);
  assert.deepEqual(assault([['b',4],['a',4]], null), ['a',3]);
  assert.deepEqual(assault([['b',8],['c',7]], 'a'), ['a',6]);
  assert.deepEqual(assault([['a',2],['b',3]]), [null,0]);
});

test('friendly ownership at impact protects the relay from the whole salvo', () => {
  const m = teams();
  tick(m, 60);
  give(m, 'a', { type: 'missile', from: 'base-1', to: 'crown', batches: 3 });
  node(m, 'crown').owner = 'b';
  node(m, 'crown').wall = 5;
  tick(m, m.missiles[0].duration * 0.25);
  assert.equal(node(m,'crown').units, 5);
  assert.equal(node(m,'crown').wall, 5);
  assert.deepEqual(m.impacts.map(e => [e.damage,e.absorbed]), [[0,0],[0,0],[0,0]]);
});

test('shared scores pool fractional contributions, double the surging relay, and award team victory or draw', () => {
  const m = teams();
  tick(m, 60);
  const relays = m.nodes.filter(n => n.kind === 'relay');
  relays.find(n => n.id === m.surgeNodeId).owner = 'a';
  relays.find(n => n.id !== m.surgeNodeId).owner = 'b';
  tick(m, 2);
  assert.deepEqual(publicView(m).players.map(p=>p.score), [0,0,0,0]);
  assert.equal(publicView(m).teams[0].score, 1);
  tick(m, 4);
  assert.deepEqual(publicView(m).players.map(p=>p.score), [2,1,0,0]);
  assert.equal(publicView(m).teams[0].score, 3);
  m.players[0].score = 50; m.players[1].score = 49;
  tick(m, 2);
  assert.equal(publicView(m).teams[0].score, 100);
  assert.deepEqual(publicView(m).winners, ['a','b']);
  assert.equal(publicView(m).winner, null);
  const draw = teams();
  tick(draw, 540);
  assert.deepEqual(publicView(draw).winners, ['a','b','c','d']);
});

test('a practice commander reinforces an understrength allied relay without spending allied troops', () => {
  const m = teams();
  const a = m.players[0];
  a.bot = true;
  a.nextBotTick = 1;
  const relay = node(m, 'gale');
  relay.owner = 'b';
  relay.units = 0;
  for (const n of m.nodes.filter(n => n.kind === 'relay' && n !== relay)) n.units = 80;
  tick(m, 0.25);
  assert.equal(m.fleets.length, 1);
  assert.equal(m.fleets[0].to, relay.id);
  assert.equal(m.fleets[0].from, a.home);
  assert.equal(m.fleets[0].owner, 'a');
  tick(m, m.fleets[0].duration * 0.25);
  assert.equal(relay.owner, 'b');
  assert.ok(relay.units > 0);
});

test('batch training validates the entire order before debiting and uses the current training level', () => {
  const m = teams();
  const home = node(m, 'base-1');
  const funds = () => playerView(m,'a').credits;
  for (const invalid of [0,4,-1,1.5,'2',null,undefined]) {
    assert.equal(typeof command(m, 'a', {type:'train',batches:invalid}), 'string');
  }
  assert.equal(typeof command(m, 'a', {type:'train',batches:3}), 'string');
  assert.equal(funds(),36);
  assert.equal(home.units,12);
  give(m,'a',{type:'train',batches:2});
  assert.equal(funds(),8);
  assert.equal(home.units,20);
  tick(m,100);
  give(m,'a',{type:'upgrade',branch:'training'});
  const before = funds();
  give(m,'a',{type:'train',batches:3});
  assert.equal(funds(),before-42);
  assert.equal(home.units,38);
});

test('bulk launches share an arrival time, charge exactly once and preserve per-missile impacts', () => {
  const m = teams();
  const shot = {type:'missile',from:'base-1',to:'crown'};
  for (const invalid of [0,4,-1,1.5,'2',null,undefined]) {
    assert.equal(typeof command(m,'a',{...shot,batches:invalid}), 'string');
  }
  assert.equal(typeof command(m,'a',{...shot,batches:2}), 'string');
  assert.equal(m.nextMissileId,1);
  assert.equal(m.missiles.length,0);
  assert.equal(playerView(m,'a').credits,36);
  tick(m,60);
  const before = playerView(m,'a').credits;
  const relay = node(m,'crown');
  relay.owner='c'; relay.units=12; relay.wall=5;
  give(m,'a',{...shot,batches:3});
  assert.equal(playerView(m,'a').credits,before-72);
  assert.equal(new Set(m.missiles.map(f=>f.arrival)).size,1);
  assert.deepEqual(publicView(m).missiles.map(f=>f.id),['m1','m2','m3']);
  tick(m,m.missiles[0].duration*0.25);
  assert.equal(relay.units,2);
  assert.equal(relay.wall,0);
  assert.deepEqual(m.impacts.map(e=>e.damage),[0,5,5]);
  assert.deepEqual(m.impacts.map(e=>e.absorbed),[5,0,0]);
});
