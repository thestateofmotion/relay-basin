'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startMatch } = require('../lobby.cjs');
const { publicView } = require('../engine.cjs');

const seats = Array.from({ length: 8 }, (_, i) => ({ id: 's' + i, name: 'Commander ' + i }));

function start(count, options = {}) {
  const result = startMatch(seats.slice(0, count), options);
  assert.equal(result.error, undefined);
  return publicView(result.match);
}

test('default FFA fills only a solo lobby and keeps all human callsigns', () => {
  const solo = start(1);
  assert.equal(solo.mode, 'ffa');
  assert.deepEqual(solo.players.map(p => p.name), ['Commander 0', 'Kestrel CPU', 'Flint CPU', 'Tern CPU']);
  assert.deepEqual(solo.players.map(p => p.bot), [false, true, true, true]);
  for (const count of [2, 4, 8]) {
    const match = start(count);
    assert.equal(match.mode, 'ffa');
    assert.equal(match.players.length, count);
    assert.ok(match.players.every(p => !p.bot && !p.teamId));
  }
});

test('2v2 starts with each human selection and fills named bots exactly as previewed', () => {
  const cases = [
    { picks: ['teal'], actual: ['teal','amber','amber','teal'] },
    { picks: ['teal','teal'], actual: ['teal','teal','amber','amber'] },
    { picks: ['amber','teal','teal'], actual: ['amber','teal','teal','amber'] },
    { picks: ['teal','amber','amber','teal'], actual: ['teal','amber','amber','teal'] }
  ];
  for (const { picks, actual } of cases) {
    const humans = seats.slice(0, picks.length);
    const teamAssignments = Object.fromEntries(humans.map((p, i) => [p.id, picks[i]]));
    const match = start(picks.length, { mode: '2v2', teamAssignments });
    assert.equal(match.mode, '2v2');
    assert.deepEqual(match.teams.map(t => [t.id, t.score]), [['amber',0],['teal',0]]);
    assert.deepEqual(match.players.map(p => p.teamId), actual);
    assert.deepEqual(match.players.filter(p => !p.bot).map(p => p.id), humans.map(p => p.id));
    const bots = match.players.filter(p => p.bot);
    assert.deepEqual(bots.map(p => p.name), ['Kestrel CPU','Flint CPU','Tern CPU'].slice(0, 4 - picks.length));
    assert.deepEqual(bots.map(p => p.id), bots.map((_, i) => 'bot-' + i));
    assert.deepEqual(match.winners, []);
    assert.equal(match.winner, null);
  }
  assert.deepEqual(start(3, {mode:'2v2'}).players.map(p => p.teamId), ['amber','teal','amber','teal']);
});

test('invalid mode, overfull teams, and stale or malformed selections cannot start a match', () => {
  const invalid = [
    [0, {}], [2, {mode:'other'}], [5, {mode:'2v2'}],
    [2, {mode:'2v2', teamAssignments:{s0:'amber'}}],
    [2, {mode:'2v2', teamAssignments:{s0:'amber', previous:'teal'}}],
    [2, {mode:'2v2', teamAssignments:{s0:'amber', s1:'teal', extra:'teal'}}],
    [2, {mode:'2v2', teamAssignments:{s0:'amber', s1:'red'}}],
    [3, {mode:'2v2', teamAssignments:{s0:'amber', s1:'amber', s2:'amber'}}]
  ];
  for (const teamAssignments of [null, [], ['amber','teal'], false, 'amber']) {
    invalid.push([2, {mode:'2v2', teamAssignments}]);
  }
  for (const [count, options] of invalid) {
    const result = startMatch(seats.slice(0, count), options);
    assert.equal(typeof result.error, 'string');
    assert.equal(result.match, undefined);
  }
});
