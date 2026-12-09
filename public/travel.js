/* Shared by the match simulation and the browser's route preview. */
(function () {
  'use strict';
  const mapSize = { width: 1280, height: 760 };
  const ticksPerSecond = 4;

  function travelSeconds(match, from, to) {
    const world = match.mapSize || mapSize;
    const distance = (a, b) => Math.hypot((b.x-a.x)*world.width, (b.y-a.y)*world.height);
    const length = distance(from, to);
    let seconds = 3 + length / 56;
    // Equalize the opening trip from every seat to its nearest relay.
    const base = from.kind === 'base' ? from : to.kind === 'base' ? to : null;
    if (base) {
      const relays = match.nodes.filter(node => node.kind === 'relay');
      const nearest = Math.min(...relays.map(relay => distance(base, relay)));
      seconds = 7.5 + (length-nearest)/56;
    }
    return Math.ceil(seconds*ticksPerSecond) / ticksPerSecond;
  }

  function turretApproach(upgrade) {
    return upgrade === 'range' ? .70 : .45;
  }

  function scout(match, fromId, toId, playerId) {
    if (!playerId || !match?.nodes || !fromId || !toId || fromId === toId) return null;
    const from = match.nodes.find(node => node.id === fromId);
    const to = match.nodes.find(node => node.id === toId);
    if (!from || !to || from.owner !== playerId || (to.kind !== 'relay' && to.owner !== playerId)) return null;
    const seconds = travelSeconds(match,from,to);
    let approach = 0;
    if (to.kind === 'relay' && to.turret && to.owner && to.owner !== playerId) {
      const team = match.players?.find(player => player.id === playerId)?.teamId;
      const defenderTeam = match.players?.find(player => player.id === to.owner)?.teamId;
      const allied = match.mode === '2v2' && team && team === defenderTeam;
      if (!allied) approach = turretApproach(to.turretUpgrade ?? to.turret?.upgrade);
    }
    // The first tick inside the defended final stretch is the earliest possible lock.
    const entrySeconds = approach ? Math.ceil(seconds*ticksPerSecond*(1-approach)-1e-9)/ticksPerSecond : null;
    return {seconds,approach,entrySeconds};
  }

  const rules = {travelSeconds,turretApproach,scout};
  if (typeof module !== 'undefined' && module.exports) module.exports = rules;
  else if (typeof window !== 'undefined') window.RelayTravel = rules;
})();
