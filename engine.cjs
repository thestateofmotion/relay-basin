'use strict';

const { randomUUID } = require('node:crypto');

const COLORS = ['#55d9ce', '#ff9568', '#ab9bff', '#f5d16a', '#7ac9ff', '#f497c8', '#aad676', '#e7d9bd'];
const STEP = 0.25;
const ROUND_SECONDS = 9 * 60;
const TARGET_SCORE = 100;
const SECONDS_PER_CHARGE = 6;
const MAX_LEVEL = 3;
const UPGRADE_COSTS = { economy: [28, 48, 72], training: [32, 52, 80], missiles: [30, 50, 75] };
const TRAIN_COST = 14;
const MISSILE_COST = 24;
const WALL_COST = 18;
const WALL_STRENGTH = 5;
const TURRET_COST = 30;
const TURRET_UPGRADE_COST = 24;
const TURRET_WINDUP_TICKS = 1 / STEP;
const TURRET_COOLDOWN_TICKS = 1.5 / STEP;
const RAPID_COOLDOWN_TICKS = 0.75 / STEP;
const MAP_SIZE = { width: 1280, height: 760 };

function incomeRate(player) {
  return 0.70 + player.economy * 0.35;
}

function trainSize(player) {
  return 4 + player.training * 2;
}

function missileDamage(player) {
  return 5 + player.missiles * 2;
}

function createMatch(roster) {
  if (!Array.isArray(roster) || roster.length < 2 || roster.length > COLORS.length) {
    throw new RangeError('A match needs 2 to 8 commanders.');
  }
  const ids = new Set();
  const players = roster.map((entry, index) => {
    if (!entry || typeof entry.id !== 'string' || !entry.id.trim() || ids.has(entry.id)) {
      throw new TypeError('Each commander needs a unique ID.');
    }
    ids.add(entry.id);
    return {
      id: entry.id, name: String(entry.name || 'Commander ' + (index + 1)),
      bot: !!entry.bot, slot: index + 1, color: COLORS[index], home: 'base-' + (index + 1),
      score: 0, chargeTicks: 0, credits: 36, economy: 0, training: 0, missiles: 0,
      nextSupportTick: (28 + index * 3) / STEP, supportChoice: index % 3,
      nextTurretBranch: index % 3 === 1 ? 'range' : 'rapid',
      nextBotTick: (5 + index) / STEP, pingReadyTick: 0
    };
  });

  // Opposite seats for two. At larger tables, seat one faces the northern relay.
  const startAngle = roster.length === 2 ? Math.PI : -Math.PI / 2;
  const nodes = players.map((player, index) => {
    const angle = startAngle + index * 2 * Math.PI / players.length;
    return {
      id: player.home, kind: 'base', name: player.name + ' HQ', owner: player.id, units: 12, wall: 0, turret: null,
      x: 0.5 + 0.405 * Math.cos(angle), y: 0.46 + 0.36 * Math.sin(angle)
    };
  });
  const relayNames = [
    ['crown', 'Crown Relay'], ['gale', 'Gale Relay'], ['ember', 'Ember Relay'],
    ['tide', 'Tide Relay'], ['quarry', 'Quarry Relay']
  ];
  relayNames.forEach(([id, name], index) => {
    const angle = -Math.PI / 2 + index * 2 * Math.PI / relayNames.length;
    nodes.push({
      id, kind: 'relay', name, owner: null, units: 5, wall: 0, turret: null,
      x: 0.5 + 0.25 * Math.cos(angle), y: 0.46 + 0.22 * Math.sin(angle)
    });
  });
  return {
    matchId: randomUUID(), phase: 'playing', players, nodes, fleets: [], pings: [],
    missiles: [], impacts: [], tickNumber: 0, remainderMicros: 0, nextFleetId: 1,
    nextMissileId: 1, turretShots: [], nextShotId: 1, winner: null, winners: []
  };
}

function nodeDistance(from, to) {
  return Math.hypot((to.x - from.x) * MAP_SIZE.width, (to.y - from.y) * MAP_SIZE.height);
}

function travelTicks(match, from, to) {
  const distance = nodeDistance(from, to);
  // Give every seat the same opening travel time to its nearest relay.
  const base = from.kind === 'base' ? from : to.kind === 'base' ? to : null;
  if (base) {
    const nearest = Math.min(...match.nodes.filter(n => n.kind === 'relay').map(n => nodeDistance(base, n)));
    return Math.ceil((7.5 + (distance - nearest) / 56) / STEP);
  }
  return Math.ceil((3 + distance / 56) / STEP);
}

function command(match, playerId, cmd) {
  if (match.phase !== 'playing') return 'This match has ended.';
  const player = match.players.find(p => p.id === playerId);
  if (!player) return 'Join as a commander to give orders.';
  if (!cmd || typeof cmd !== 'object') return 'Choose an order.';
  switch (cmd.type) {
    case 'train': {
      if (Math.floor(player.credits) < TRAIN_COST) return 'You need ' + TRAIN_COST + ' credits to train squads.';
      const home = match.nodes.find(n => n.id === player.home);
      player.credits -= TRAIN_COST;
      home.units += trainSize(player);
      return null;
    }
    case 'upgrade': {
      const branch = cmd.branch;
      if (typeof branch !== 'string' || !Object.hasOwn(UPGRADE_COSTS, branch)) return 'Choose an available research branch.';
      const level = player[branch];
      if (level >= MAX_LEVEL) return 'This upgrade is already at its highest level.';
      const cost = UPGRADE_COSTS[branch][level];
      if (Math.floor(player.credits) < cost) return 'You need ' + cost + ' credits for this upgrade.';
      player.credits -= cost;
      player[branch]++;
      return null;
    }
    case 'fortify': {
      const node = match.nodes.find(n => n.id === cmd.node);
      if (!node || node.kind !== 'relay' || node.owner !== playerId) return 'Choose a relay you control.';
      if (node.wall > 0) return 'This wall is still standing.';
      if (player.credits < WALL_COST) return 'You need ' + WALL_COST + ' credits to build a wall.';
      player.credits -= WALL_COST;
      node.wall = WALL_STRENGTH;
      return null;
    }
    case 'turret': {
      const node = match.nodes.find(n => n.id === cmd.node);
      if (!node || node.kind !== 'relay' || node.owner !== playerId) return 'Choose a relay you control.';
      if (node.turret) return 'This relay already has a turret.';
      if (player.credits < TURRET_COST) return 'You need ' + TURRET_COST + ' credits to build a turret.';
      player.credits -= TURRET_COST;
      node.turret = { upgrade: null, target: null, aim: null, lockTick: 0, lastShotTick: -TURRET_COOLDOWN_TICKS };
      return null;
    }
    case 'upgrade-turret': {
      const node = match.nodes.find(n => n.id === cmd.node);
      if (!node || node.kind !== 'relay' || node.owner !== playerId) return 'Choose a relay you control.';
      if (!node.turret) return 'Build a turret at this relay first.';
      if (node.turret.upgrade) return 'This turret already has a specialization.';
      if (cmd.branch !== 'range' && cmd.branch !== 'rapid') return 'Choose extended range or rapid fire.';
      if (player.credits < TURRET_UPGRADE_COST) return 'You need ' + TURRET_UPGRADE_COST + ' credits to specialize this turret.';
      player.credits -= TURRET_UPGRADE_COST;
      node.turret.upgrade = cmd.branch;
      if (cmd.branch === 'rapid') node.turret.nextBarrel = 0;
      return null;
    }
    case 'missile': {
      const from = match.nodes.find(n => n.id === cmd.from);
      const to = match.nodes.find(n => n.id === cmd.to);
      if (!from || from.owner !== playerId) return 'Choose a launch site you control.';
      if (!to || to.kind !== 'relay' || to.owner === playerId) return 'Choose a neutral or rival relay.';
      if (player.credits < MISSILE_COST) return 'You need ' + MISSILE_COST + ' credits to launch.';
      player.credits -= MISSILE_COST;
      const duration = Math.ceil(travelTicks(match, from, to) / 3);
      match.missiles.push({
        id: 'm' + match.nextMissileId++, owner: playerId, from: from.id, to: to.id,
        power: missileDamage(player), duration, arrival: match.tickNumber + duration
      });
      return null;
    }
    case 'send': {
      const from = match.nodes.find(n => n.id === cmd.from);
      const to = match.nodes.find(n => n.id === cmd.to);
      if (!from || from.owner !== playerId) return 'Choose a base or relay you control.';
      if (!to || to.id === from.id) return 'Choose a different destination.';
      if (to.kind === 'base' && to.owner !== playerId) return 'Rival headquarters are protected.';
      if (!Number.isSafeInteger(cmd.amount) || cmd.amount < 1 || cmd.amount > from.units) {
        return 'Choose between 1 and ' + from.units + ' available squads.';
      }
      const duration = travelTicks(match, from, to);
      from.units -= cmd.amount;
      match.fleets.push({
        id: 'f' + match.nextFleetId++, owner: playerId, from: from.id, to: to.id,
        units: cmd.amount, duration, arrival: match.tickNumber + duration
      });
      return null;
    }
    case 'ping': {
      const target = match.nodes.find(n => n.id === (cmd.to ?? cmd.node));
      if (!target) return 'Choose a map location to ping.';
      if (player.pingReadyTick > match.tickNumber) return 'Wait a moment before pinging again.';
      player.pingReadyTick = match.tickNumber + 1 / STEP;
      match.pings = match.pings.filter(p => p.owner !== player.id);
      match.pings.push({ owner: player.id, node: target.id, end: match.tickNumber + 4 / STEP });
      return null;
    }
    default: return 'Unknown order.';
  }
}

function landMissiles(match) {
  match.impacts = match.impacts.filter(impact => impact.end > match.tickNumber);
  // Missiles reach the existing garrison before convoys land in this tick. The
  // launch sequence attributes hits; their combined effect is order-independent.
  match.missiles = match.missiles.filter(missile => {
    if (missile.arrival > match.tickNumber) return true;
    const node = match.nodes.find(n => n.id === missile.to);
    const power = node.owner === missile.owner ? 0 : missile.power;
    const absorbed = Math.min(node.wall, power);
    const damage = Math.min(node.units, power - absorbed);
    node.wall -= absorbed;
    node.units -= damage;
    match.impacts.push({ id: missile.id, node: node.id, owner: missile.owner,
      damage, absorbed, end: match.tickNumber + 3 / STEP });
    return false;
  });
}

function updateTurrets(match) {
  const now = match.tickNumber;
  match.turretShots = match.turretShots.filter(shot => shot.end > now);
  for (const relay of match.nodes) {
    const turret = relay.turret;
    if (!turret) continue;
    const approach = turret.upgrade === 'range' ? 0.70 : 0.45;
    const cooldown = turret.upgrade === 'rapid' ? RAPID_COOLDOWN_TICKS : TURRET_COOLDOWN_TICKS;
    let target = null;
    let nearest = Infinity;
    for (const fleet of match.fleets) {
      if (fleet.to !== relay.id || fleet.owner === relay.owner || fleet.arrival <= now) continue;
      const remaining = (fleet.arrival - now) / fleet.duration;
      if (remaining > approach) continue;
      const from = match.nodes.find(n => n.id === fleet.from);
      const distance = nodeDistance(from, relay) * remaining;
      // In a distance tie, keep the earlier-dispatched group in the sights.
      if (distance >= nearest) continue;
      nearest = distance;
      target = fleet;
      turret.aim = { x: relay.x + (from.x - relay.x) * remaining, y: relay.y + (from.y - relay.y) * remaining };
    }
    if (!target) {
      turret.target = null;
      continue;
    }
    if (turret.target !== target.id) {
      turret.target = target.id;
      turret.lockTick = now;
    }
    if (now - turret.lockTick < TURRET_WINDUP_TICKS || now - turret.lastShotTick < cooldown) continue;
    target.units--;
    turret.lastShotTick = now;
    const shot = {
      id: 's' + match.nextShotId++, node: relay.id, owner: relay.owner, target: target.id,
      x: turret.aim.x, y: turret.aim.y, turretUpgrade: turret.upgrade, damage: 1, end: now + 1.75 / STEP
    };
    if (turret.upgrade === 'rapid') {
      shot.barrel = turret.nextBarrel;
      turret.nextBarrel = 1 - turret.nextBarrel;
    }
    match.turretShots.push(shot);
    if (target.units === 0) {
      match.fleets = match.fleets.filter(fleet => fleet !== target);
      turret.target = null;
    }
  }
}

function landFleets(match) {
  const arrivals = new Map();
  match.fleets = match.fleets.filter(fleet => {
    if (fleet.arrival > match.tickNumber) return true;
    if (!arrivals.has(fleet.to)) arrivals.set(fleet.to, []);
    arrivals.get(fleet.to).push(fleet);
    return false;
  });
  for (const [id, incoming] of arrivals) {
    const destination = match.nodes.find(n => n.id === id);
    // Resolve simultaneous arrivals together, including any defending garrison.
    const defender = destination.owner;
    const forces = new Map([[defender, destination.units]]);
    let hostile = 0;
    for (const fleet of incoming) {
      forces.set(fleet.owner, (forces.get(fleet.owner) || 0) + fleet.units);
      if (fleet.owner !== defender) hostile += fleet.units;
    }
    const blocked = Math.min(destination.wall, hostile);
    destination.wall -= blocked;
    if (blocked === hostile) {
      destination.units = forces.get(defender);
      continue;
    }
    // The wall repels simultaneous invaders in proportion to their forces.
    // Scale to whole integers until the final survivor count so equal armies
    // stay tied regardless of request order or how their fleets were split.
    for (const [owner, units] of forces) {
      forces.set(owner, units * (owner === defender ? hostile : hostile - blocked));
    }
    const ranked = [...forces].sort((a, b) => b[1] - a[1]);
    const survivors = Math.ceil((ranked[0][1] - (ranked[1]?.[1] || 0)) / hostile);
    destination.owner = survivors > 0 ? ranked[0][0] : null;
    destination.units = survivors;
    if (destination.owner !== defender) {
      destination.wall = 0;
      destination.turret = null;
    }
  }
}

function botSupport(match, player, ownNodes, relays) {
  if (match.tickNumber < player.nextSupportTick) return false;
  const unwalled = ownNodes.find(n => n.kind === 'relay' && n.wall === 0);
  const unarmed = ownNodes.find(n => n.kind === 'relay' && !n.turret);
  const upgradable = ownNodes.find(n => n.turret && !n.turret.upgrade);
  const rivals = relays.filter(n => n.owner && n.owner !== player.id && n.units + n.wall >= 4);
  const target = rivals.sort((a, b) => b.units + b.wall - a.units - a.wall)[0];
  const choices = [
    unwalled && { type: 'fortify', node: unwalled.id, cost: WALL_COST },
    unarmed && { type: 'turret', node: unarmed.id, cost: TURRET_COST },
    upgradable && { type: 'upgrade-turret', node: upgradable.id, branch: player.nextTurretBranch, cost: TURRET_UPGRADE_COST },
    target && { type: 'missile', to: target.id, cost: MISSILE_COST }
  ];
  let chosen = player.supportChoice;
  for (let i = 0; i < choices.length && !choices[chosen]; i++) chosen = (chosen + 1) % choices.length;
  const order = choices[chosen];
  if (!order) return false;
  // Save until the chosen action is affordable. Squad dispatch continues.
  if (player.credits >= order.cost) {
    if (order.type === 'missile') {
      const launch = ownNodes.reduce((a, b) => nodeDistance(a, target) <= nodeDistance(b, target) ? a : b);
      order.from = launch.id;
    }
    command(match, player.id, order);
    if (order.type === 'upgrade-turret') player.nextTurretBranch = order.branch === 'range' ? 'rapid' : 'range';
    player.supportChoice = (chosen + 1) % choices.length;
    const delay = order.type === 'turret' ? 12 : 32;
    player.nextSupportTick = match.tickNumber + (delay + player.slot * 2) / STEP;
  }
  return true;
}

function botTurn(match, player) {
  const ownNodes = match.nodes.filter(n => n.owner === player.id);
  const home = ownNodes.find(n => n.kind === 'base');
  const relays = match.nodes.filter(n => n.kind === 'relay');
  // Spend surplus on infrastructure. Alternate buying power and batch size.
  const branch = player.economy <= player.training ? 'economy' : 'training';
  const upgradeCost = UPGRADE_COSTS[branch][player[branch]];
  const canInvest = home.units >= 7 || ownNodes.length >= 2;
  if (!botSupport(match, player, ownNodes, relays)) {
    if (canInvest && upgradeCost && player.credits >= upgradeCost) {
      command(match, player.id, { type: 'upgrade', branch });
    }
    if (home.units < 8 || !canInvest || !upgradeCost || player.credits >= upgradeCost + TRAIN_COST) {
      command(match, player.id, { type: 'train' });
    }
  }

  // Each target is evaluated with the troops already moving toward it.
  let best = null;
  for (const to of relays) {
    const reinforcements = match.fleets.filter(f => f.to === to.id);
    const friendly = reinforcements.filter(f => f.owner === player.id).reduce((sum, f) => sum + f.units, 0);
    const hostile = reinforcements.filter(f => f.owner !== player.id).reduce((sum, f) => sum + f.units, 0);
    const defense = to.units + to.wall + (to.owner === player.id ? friendly - hostile : hostile - friendly);
    if (to.owner === player.id && defense >= 5) continue;
    if (to.owner !== player.id && defense < 0) continue;
    for (const from of ownNodes) {
      if (from === to) continue;
      const available = from.units - (from.kind === 'relay' ? 5 : 0);
      const required = to.owner === player.id ? 5 - defense : defense + 2;
      if (available < Math.min(4, required)) continue;
      if (to.owner !== player.id && available <= defense) continue;
      const amount = Math.min(available, Math.max(4, required + 2));
      const priority = (to.owner === player.id && defense < 0 ? 8 : 0) - travelTicks(match, from, to) * STEP - Math.max(0, defense) * 0.35;
      if (!best || priority > best.priority) best = { from: from.id, to: to.id, amount, priority };
    }
  }
  if (best) command(match, player.id, { type: 'send', ...best });
}

function step(match) {
  const chargePeriod = SECONDS_PER_CHARGE / STEP;
  match.tickNumber++;
  // Pay for the interval using the owners that held it for that interval.
  for (const player of match.players) {
    player.credits = Math.round((player.credits + incomeRate(player) * STEP) * 10000) / 10000;
    const held = match.nodes.filter(n => n.kind === 'relay' && n.owner === player.id).length;
    player.chargeTicks += held;
    if (player.chargeTicks >= chargePeriod) {
      player.score += Math.floor(player.chargeTicks / chargePeriod);
      player.chargeTicks %= chargePeriod;
    }
  }
  landMissiles(match);
  updateTurrets(match);
  landFleets(match);
  match.pings = match.pings.filter(p => p.end > match.tickNumber);
  const bestScore = Math.max(...match.players.map(p => p.score));
  if (bestScore >= TARGET_SCORE || match.tickNumber * STEP >= ROUND_SECONDS) {
    match.phase = 'ended';
    match.winners = match.players.filter(p => p.score === bestScore).map(p => p.id);
    match.winner = match.winners.length === 1 ? match.winners[0] : null;
    return;
  }
  for (const player of match.players) {
    if (player.bot && match.tickNumber >= player.nextBotTick) {
      botTurn(match, player);
      player.nextBotTick += (5 + player.slot % 3) / STEP;
    }
  }
}

function tick(match, dtSeconds) {
  if (match.phase !== 'playing' || !Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
  match.remainderMicros += Math.round(Math.min(dtSeconds, ROUND_SECONDS) * 1e6);
  const stepMicros = STEP * 1e6;
  while (match.phase === 'playing' && match.remainderMicros >= stepMicros) {
    match.remainderMicros -= stepMicros;
    step(match);
  }
}

function publicView(match) {
  return {
    matchId: match.matchId, phase: match.phase, timeLeft: Math.max(0, Math.ceil(ROUND_SECONDS - match.tickNumber * STEP)),
    mapSize: { ...MAP_SIZE }, targetScore: TARGET_SCORE, winner: match.winner, winners: [...match.winners],
    players: match.players.map(({ id, name, slot, color, home, bot, score }) => ({ id, name, slot, color, home, bot, score })),
    nodes: match.nodes.map(({ turret, ...node }) => ({
      ...node, turret: !!turret, turretUpgrade: turret?.upgrade ?? null, turretTarget: turret?.target ?? null,
      turretAim: turret?.aim ? { ...turret.aim } : null
    })),
    fleets: match.fleets.map(({ id, owner, from, to, units, arrival, duration }) => ({
      id, owner, from, to, units, progress: 1 - (arrival - match.tickNumber) / duration
    })),
    missiles: match.missiles.map(({ id, owner, from, to, arrival, duration }) => ({
      id, owner, from, to, progress: 1 - (arrival - match.tickNumber) / duration
    })),
    impacts: match.impacts.map(({ id, owner, node, end, damage, absorbed }) => ({
      id, owner, node, damage, absorbed, ttl: (end - match.tickNumber) * STEP
    })),
    turretShots: match.turretShots.map(({ end, ...shot }) => ({ ...shot, ttl: (end - match.tickNumber) * STEP })),
    pings: match.pings.map(p => ({ owner: p.owner, node: p.node, ttl: (p.end - match.tickNumber) * STEP }))
  };
}

function playerView(match, id) {
  const p = match.players.find(player => player.id === id);
  if (!p) return null;
  return {
    credits: Math.floor(p.credits), economy: p.economy, training: p.training, missiles: p.missiles, maxLevel: MAX_LEVEL,
    incomeRate: Number(incomeRate(p).toFixed(2)), trainCost: TRAIN_COST, trainSize: trainSize(p),
    economyCost: UPGRADE_COSTS.economy[p.economy] ?? null, trainingCost: UPGRADE_COSTS.training[p.training] ?? null,
    missilesCost: UPGRADE_COSTS.missiles[p.missiles] ?? null, missileCost: MISSILE_COST,
    missileDamage: missileDamage(p), wallCost: WALL_COST, wallStrength: WALL_STRENGTH, turretCost: TURRET_COST,
    turretUpgradeCost: TURRET_UPGRADE_COST
  };
}

module.exports = { createMatch, tick, command, publicView, playerView };
