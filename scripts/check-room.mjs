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
assert.equal((await post(endpoint('start'), {mode:'2v2'}, host)).status, 409);
assert.equal((await post(endpoint('start'), {}, host)).status, 200);
const own = await state(first);
assert.equal(own.match.players.length, 8);
assert.equal(own.match.mode, 'ffa');
assert.ok(own.private.credits > 0);
assert.equal(own.private.mining.rigs, 1);
assert.equal(own.private.mining.cargo, 12);
assert.equal(own.match.miningConvoys.length, 8);
assert.equal((await post(endpoint('command'), { type: 'upgrade', branch: 'cargo' }, first)).status, 200);
const retrofitted = await state(first);
assert.equal(retrofitted.private.mining.cargo, 16);
assert.equal(retrofitted.private.mining.nextDeliveryCredits, 12);
const neighbor = await state({ 'X-Player-Token': players[1].token });
assert.equal(neighbor.private.mining.cargo, 12);
const sender = own.match.players.find(player => player.id === players[0].playerId);
const target = own.match.nodes.find(node => node.kind === 'relay');
assert.equal((await post(endpoint('command'), { type: 'send', from: sender.home, to: target.id, amount: 6 }, first)).status, 200);
const board = await state();
assert.equal(board.seat, null);
assert.equal(board.private, null);
assert.ok(board.match.fleets.some(fleet => fleet.owner === sender.id && fleet.to === target.id));
assert.ok(board.match.players.every(player => !('credits' in player)));
assert.ok(board.match.miningConvoys.every(rig => !('cargo' in rig) && !('credits' in rig)));
await delay(1200);
assert.ok((await state()).match.timeLeft < own.match.timeLeft);
const another = await createRoom();
const separate = await fetch(new URL('api/state', another.joinUrl), { headers: { ...first, ...host } });
const lobby = await separate.json();
assert.equal(lobby.canHost, false);
assert.equal(lobby.seat, null);
assert.equal(lobby.roster.length, 0);

const teamApi = name => new URL('api/' + name, another.joinUrl);
const teamHost = { 'X-Host-Token': another.hostToken };
const teamPlayers = [];
for (const name of ['River', 'Glen']) {
  const joined = await post(teamApi('join'), {name});
  assert.equal(joined.status, 201);
  teamPlayers.push(await joined.json());
}
const [river, glen] = teamPlayers;
const riverHeaders = { 'X-Player-Token': river.token };
const glenHeaders = { 'X-Player-Token': glen.token };
const teamState = async (headers = {}) => {
  const response = await fetch(teamApi('state'), {headers});
  assert.equal(response.status, 200);
  return response.json();
};
const teamOrder = async (headers, input, expected = 200) => {
  const response = await post(teamApi('command'), input, headers);
  assert.equal(response.status, expected);
};
const stale = {mode:'2v2',teamAssignments:{[river.playerId]:'amber',departed:'teal'}};
assert.equal((await post(teamApi('start'), stale, teamHost)).status, 409);
assert.equal((await teamState()).phase, 'lobby');
const allies = {mode:'2v2',teamAssignments:{[river.playerId]:'teal',[glen.playerId]:'teal'}};
assert.equal((await post(teamApi('start'), allies, teamHost)).status, 200);
const start = await teamState(riverHeaders);
assert.equal(start.match.mode, '2v2');
assert.deepEqual(start.match.teams.map(t => [t.id,t.score]), [['amber',0],['teal',0]]);
assert.deepEqual(start.match.players.map(p => [p.name,p.teamId,p.bot]), [
  ['River','teal',false], ['Glen','teal',false], ['Kestrel CPU','amber',true], ['Flint CPU','amber',true]
]);
assert.equal(start.seat.id, river.playerId);
const riverHome = start.match.players.find(p => p.id === river.playerId).home;
const atHome = state => state.match.nodes.find(n => n.id === riverHome).units;
await teamOrder(riverHeaders, {type:'train',batches:3}, 400);
const rejected = await teamState(riverHeaders);
assert.equal(atHome(rejected), atHome(start));
assert.ok(rejected.private.credits >= start.private.credits);
await teamOrder(riverHeaders, {type:'train',batches:2});
const trained = await teamState(riverHeaders);
assert.equal(atHome(trained), atHome(start) + 2 * start.private.trainSize);
assert.ok(trained.private.credits < rejected.private.credits);

const glenHome = start.match.players.find(p => p.id === glen.playerId).home;
const salvo = {type:'missile',from:glenHome,to:'crown',batches:2};
await teamOrder(glenHeaders, salvo, 400);
assert(!(await teamState()).match.missiles.some(m => m.owner === glen.playerId));
const deadline = Date.now() + (start.private.mining.nextDeliverySeconds + 10) * 1000;
let launchState = await teamState(glenHeaders);
while (launchState.private.credits < 2 * launchState.private.missileCost && Date.now() < deadline) {
  await delay(500);
  launchState = await teamState(glenHeaders);
}
assert.ok(launchState.private.credits >= 2 * launchState.private.missileCost, 'Glen must earn enough to launch two missiles');
await teamOrder(glenHeaders, salvo);
const launched = await teamState(glenHeaders);
const visible = [...launched.match.missiles, ...launched.match.impacts].filter(m => m.owner === glen.playerId);
assert.equal(new Set(visible.map(m => m.id)).size, 2);
assert.ok(launched.private.credits < launchState.private.credits);
const teamBoard = await teamState();
assert.equal(teamBoard.private, null);
assert.deepEqual(teamBoard.match.players.map(p => p.teamId), ['teal','teal','amber','amber']);
console.log('Passed eight-player FFA, mining upgrades and delivery timing, private cargo, host controls, public board, room isolation, 2v2 host picks and bot fill, batch training, and a two-missile salvo.');
