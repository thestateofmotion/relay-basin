import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

// Creates its own test rooms and exercises the same public URLs as the clients.
const origin = new URL(process.argv[2] || 'http://127.0.0.1:8787').origin;
async function post(url, data = {}, headers = {}) {
  return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data) });
}
async function createRoom() {
  const response = await post(origin + '/api/rooms');
  assert.equal(response.status, 201);
  const created = await response.json();
  assert.equal(created.joinUrl, origin + '/r/' + created.roomId + '/');
  return created;
}
const room = await createRoom();
const endpoint = name => new URL('api/' + name, room.joinUrl);
const host = { 'X-Host-Token': room.hostToken };
async function state(headers = {}) {
  const response = await fetch(endpoint('state'), { headers });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  return response.json();
}
assert.equal((await state(host)).canHost, true);
assert.equal((await state()).canHost, false);
const joins = await Promise.all(Array.from({ length: 8 }, (_, i) => post(endpoint('join'), { name: 'Commander ' + (i + 1) })));
assert.ok(joins.every(result => result.status === 201));
const players = await Promise.all(joins.map(result => result.json()));
assert.equal(new Set(players.map(player => player.playerId)).size, 8);
assert.equal((await post(endpoint('join'), { name: 'Ninth' })).status, 409);
const first = { 'X-Player-Token': players[0].token };
assert.equal((await post(endpoint('start'), {}, first)).status, 403);
assert.equal((await post(endpoint('start'), {}, host)).status, 200);
const own = await state(first);
assert.equal(own.match.players.length, 8);
assert.ok(own.private.credits > 0);
const sender = own.match.players.find(player => player.id === players[0].playerId);
const target = own.match.nodes.find(node => node.kind === 'relay');
assert.equal((await post(endpoint('command'), { type: 'send', from: sender.home, to: target.id, amount: 6 }, first)).status, 200);
const board = await state();
assert.equal(board.seat, null);
assert.equal(board.private, null);
assert.ok(board.match.fleets.some(fleet => fleet.owner === sender.id && fleet.to === target.id));
assert.ok(board.match.players.every(player => !('credits' in player)));
await delay(1200);
assert.ok((await state()).match.timeLeft < own.match.timeLeft);
const another = await createRoom();
const separate = await fetch(new URL('api/state', another.joinUrl), { headers: { ...first, ...host } });
const lobby = await separate.json();
assert.equal(lobby.canHost, false);
assert.equal(lobby.seat, null);
assert.equal(lobby.roster.length, 0);
console.log('Passed: eight simultaneous seats, host permissions, squad movement, projector privacy, game clock, and room isolation.');
