'use strict';

const { createMatch } = require('./engine.cjs');
const cpuNames = ['Kestrel CPU', 'Flint CPU', 'Tern CPU'];

function startMatch(seats, options) {
  if (!seats.length) return { error: 'At least one commander must join.' };
  const mode = options.mode === undefined ? 'ffa' : options.mode;
  if (mode !== 'ffa' && mode !== '2v2') return { error: 'Choose free-for-all or 2v2.' };
  const players = seats.map(({ id, name }) => ({ id, name }));
  if (mode === '2v2' && players.length > 4) return { error: '2v2 has four seats. Choose free-for-all for this group.' };
  const picks = options.teamAssignments;
  if (mode === '2v2' && picks !== undefined &&
      (!picks || typeof picks !== 'object' || Array.isArray(picks) ||
       Object.keys(picks).length !== seats.length || seats.some(seat => !Object.hasOwn(picks, seat.id)))) {
    return { error: 'The roster changed. Check the teams and start again.' };
  }
  if (mode === '2v2' || players.length === 1) {
    for (let i = 0; players.length < 4; i++) {
      players.push({ id: 'bot-' + i, name: cpuNames[i], bot: true });
    }
  }
  if (mode === '2v2') {
    const counts = { amber: 0, teal: 0 };
    for (const player of players) {
      const team = picks && !player.bot ? picks[player.id] : (counts.amber <= counts.teal ? 'amber' : 'teal');
      if (team !== 'amber' && team !== 'teal') return { error: 'Choose Amber or Teal for each player.' };
      if (counts[team] >= 2) return { error: 'Each team has room for two commanders.' };
      counts[team]++;
      player.teamId = team;
    }
  }
  return { match: createMatch(players, { mode }) };
}

module.exports = { startMatch };
