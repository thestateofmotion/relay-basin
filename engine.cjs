'use strict';

const { randomInt, randomUUID } = require('node:crypto');
const { travelSeconds, turretApproach } = require('./public/travel.js');

const RULES_VERSION = 7;
const COLORS = ['#55d9ce', '#ff9568', '#ab9bff', '#f5d16a', '#7ac9ff', '#f497c8', '#aad676', '#e7d9bd'];
const STEP = 0.25;
const ROUND_SECONDS = 9 * 60;
const TARGET_SCORE = 100;
const SECONDS_PER_CHARGE = 6;
const REPORT_INTERVAL_TICKS = 15 / STEP;
const MAX_REPLAY_CAPTURES = 256;
const RECENT_CAPTURE_SECONDS = 15;
const SURGE_WARNING_TICK = 45 / STEP;
const SURGE_START_TICK = 60 / STEP;
const SURGE_END_TICK = 90 / STEP;
const MAX_LEVEL = 3;
const UPGRADE_COSTS = { economy: [28, 48, 72], training: [32, 52, 80], missiles: [30, 50, 75] };
const MINING_COSTS = { rigs: [48, 80], cargo: [24, 44], drive: [18, 36] };
const CARGO_CREDITS = [12, 16, 20];
const CYCLE_SECONDS = [30, 25, 21];
const BASE_SUPPLY_RATE = 0.30;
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
const TEAMS = [{ id: 'amber', name: 'Amber' }, { id: 'teal', name: 'Teal' }];

function supplyRate(player) {
  return player.mining ? BASE_SUPPLY_RATE : 0.70 + player.economy * 0.35;
}

function beginTrip(mining, tickNumber) {
  return { departure: tickNumber, duration: CYCLE_SECONDS[mining.drive] / STEP, reward: CARGO_CREDITS[mining.cargo] };
}

function starterMine() {
  const mining = { cargo: 0, drive: 0, trips: [] };
  mining.trips.push(beginTrip(mining, 0));
  return mining;
}

function miningCost(mining, branch) {
  const level = branch === 'rigs' ? mining.trips.length - 1 : mining[branch];
  return MINING_COSTS[branch][level] ?? null;
}

function deliverOre(player, tickNumber, stats) {
  const mining = player.mining;
  for (let index = 0; index < mining.trips.length; index++) {
    const trip = mining.trips[index];
    if (tickNumber !== trip.departure + trip.duration) continue;
    player.credits += trip.reward;
    if (stats) stats.oreDelivered += trip.reward;
    mining.trips[index] = beginTrip(mining, tickNumber);
  }
}

function trainSize(player) {
  return 4 + player.training * 2;
}

function missileDamage(player) {
  return 5 + player.missiles * 2;
}

function createMatch(roster, { mode = 'ffa' } = {}) {
  if (!Array.isArray(roster) || roster.length < 2 || roster.length > COLORS.length) {
    throw new RangeError('A match needs 2 to 8 commanders.');
  }
  if (mode !== 'ffa' && mode !== '2v2') throw new RangeError('Choose free-for-all or 2v2.');
  if (mode === '2v2' && (roster.length !== 4 || TEAMS.some(team => roster.filter(p => p?.teamId === team.id).length !== 2))) {
    throw new RangeError('2v2 requires two Amber and two Teal commanders.');
  }
  const ids = new Set();
  const players = roster.map((entry, index) => {
    if (!entry || typeof entry.id !== 'string' || !entry.id.trim() || ids.has(entry.id)) {
      throw new TypeError('Each commander needs a unique ID.');
    }
    ids.add(entry.id);
    return {
      id: entry.id, name: String(entry.name || 'Commander ' + (index + 1)),
      ...(mode === '2v2' ? { teamId: entry.teamId } : {}),
      bot: !!entry.bot, slot: index + 1, color: COLORS[index], home: 'base-' + (index + 1),
      score: 0, chargeTicks: 0, credits: 36, economy: 0, training: 0, missiles: 0, mining: starterMine(),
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
  const seriesIds = (mode === '2v2' ? TEAMS : players).map(p => p.id);
  return {
    matchId: randomUUID(), phase: 'playing', mode, players, nodes, fleets: [], pings: [],
    surgeNodeId: relayNames[randomInt(relayNames.length)][0],
    missiles: [], impacts: [], tickNumber: 0, remainderMicros: 0, nextFleetId: 1,
    nextMissileId: 1, turretShots: [], nextShotId: 1, winner: null, winners: [],
    tracking: {
      seriesIds, reason: null, timeline: [{ seconds: 0, scores: seriesIds.map(() => 0) }],
      replay: {
        initialOwners: Object.fromEntries(nodes.filter(n => n.kind === 'relay').map(n => [n.id, n.owner])),
        events: [], captureCount: 0, captureCutoffSeconds: null, recentByNode: {},
        leaderMask: (1 << seriesIds.length) - 1
      },
      stats: players.map(({ id }) => ({ id, captures: 0, squadsSent: 0, squadsTrained: 0, oreDelivered: 0, missilesLaunched: 0 }))
    }
  };
}

function nodeDistance(from, to) {
  return Math.hypot((to.x - from.x) * MAP_SIZE.width, (to.y - from.y) * MAP_SIZE.height);
}

function travelTicks(match, from, to) {
  return travelSeconds(match, from, to) / STEP;
}

function sideOf(match, playerId) {
  if (match.mode !== '2v2' || playerId === null) return playerId;
  return match.players.find(p => p.id === playerId).teamId;
}

function teamScores(match) {
  if (match.mode !== '2v2') return [];
  const chargePeriod = SECONDS_PER_CHARGE / STEP;
  return TEAMS.map(team => {
    const ticks = match.players.filter(p => p.teamId === team.id)
      .reduce((total, p) => total + p.score * chargePeriod + p.chargeTicks, 0);
    return { ...team, score: Math.floor(ticks / chargePeriod) };
  });
}

function batchCount(cmd) {
  const count = Object.hasOwn(cmd, 'batches') ? cmd.batches : 1;
  return Number.isInteger(count) && count >= 1 && count <= 3 ? count : 0;
}

function command(match, playerId, cmd) {
  if (match.phase !== 'playing') return 'This match has ended.';
  const player = match.players.find(p => p.id === playerId);
  if (!player) return 'Join as a commander to give orders.';
  if (!cmd || typeof cmd !== 'object') return 'Choose an order.';
  const stats = match.tracking?.stats[player.slot - 1];
  switch (cmd.type) {
    case 'train': {
      const batches = batchCount(cmd);
      if (!batches) return 'Choose 1, 2, or 3 training batches.';
      const cost = TRAIN_COST * batches;
      if (Math.floor(player.credits) < cost) return 'You need ' + cost + ' credits to train those squads.';
      const home = match.nodes.find(n => n.id === player.home);
      player.credits -= cost;
      const squads = trainSize(player) * batches;
      home.units += squads;
      if (stats) stats.squadsTrained += squads;
      return null;
    }
    case 'upgrade': {
      const branch = cmd.branch;
      if (typeof branch === 'string' && Object.hasOwn(MINING_COSTS, branch)) {
        const mining = player.mining;
        if (!mining) return 'Mining upgrades are unavailable in this match.';
        const cost = miningCost(mining, branch);
        if (cost === null) return 'This upgrade is already at its highest level.';
        if (Math.floor(player.credits) < cost) return 'You need ' + cost + ' credits for this upgrade.';
        player.credits -= cost;
        if (branch === 'rigs') mining.trips.push(beginTrip(mining, match.tickNumber));
        else mining[branch]++;
        return null;
      }
      if (typeof branch !== 'string' || !Object.hasOwn(UPGRADE_COSTS, branch)) return 'Choose an available research branch.';
      if (player.mining && branch === 'economy') return 'Choose a mining upgrade for this match.';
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
      if (!to || to.kind !== 'relay' || sideOf(match, to.owner) === sideOf(match, playerId)) return 'Choose a neutral or rival relay.';
      const batches = batchCount(cmd);
      if (!batches) return 'Choose 1, 2, or 3 missiles.';
      const cost = MISSILE_COST * batches;
      if (player.credits < cost) return 'You need ' + cost + ' credits to launch.';
      player.credits -= cost;
      const duration = Math.ceil(travelTicks(match, from, to) / 3);
      for (let i = 0; i < batches; i++) {
        match.missiles.push({
          id: 'm' + match.nextMissileId++, owner: playerId, from: from.id, to: to.id,
          power: missileDamage(player), duration, arrival: match.tickNumber + duration
        });
      }
      if (stats) stats.missilesLaunched += batches;
      return null;
    }
    case 'send': {
      const from = match.nodes.find(n => n.id === cmd.from);
      const to = match.nodes.find(n => n.id === cmd.to);
      if (!from || from.owner !== playerId) return 'Choose a base or relay you control.';
      if (!to || to.id === from.id) return 'Choose a different destination.';
      if (to.kind === 'base' && to.owner !== playerId) return 'Only your own headquarters can receive your squads.';
      if (!Number.isSafeInteger(cmd.amount) || cmd.amount < 1 || cmd.amount > from.units) {
        return 'Choose between 1 and ' + from.units + ' available squads.';
      }
      const duration = travelTicks(match, from, to);
      from.units -= cmd.amount;
      match.fleets.push({
        id: 'f' + match.nextFleetId++, owner: playerId, from: from.id, to: to.id,
        units: cmd.amount, duration, arrival: match.tickNumber + duration
      });
      if (stats) stats.squadsSent += cmd.amount;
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
    const power = sideOf(match, node.owner) === sideOf(match, missile.owner) ? 0 : missile.power;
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
    const approach = turretApproach(turret.upgrade);
    const cooldown = turret.upgrade === 'rapid' ? RAPID_COOLDOWN_TICKS : TURRET_COOLDOWN_TICKS;
    let target = null;
    let nearest = Infinity;
    for (const fleet of match.fleets) {
      if (fleet.to !== relay.id || fleet.arrival <= now || sideOf(match, fleet.owner) === sideOf(match, relay.owner)) continue;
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

function captureOwner(match, winningSide, arrivals) {
  if (match.mode !== '2v2') return winningSide;
  // The largest landing contribution earns control. A tie goes to the lower
  // seat, independent of request order or a commander subdividing their fleet.
  const contributions = new Map();
  for (const fleet of arrivals) {
    contributions.set(fleet.owner, (contributions.get(fleet.owner) || 0) + fleet.units);
  }
  const teammates = match.players.filter(p => p.teamId === winningSide);
  return teammates.reduce((best, p) => (contributions.get(p.id) || 0) > (contributions.get(best.id) || 0) ? p : best).id;
}

function landFleets(match) {
  const arrivals = new Map();
  const changes = [];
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
    const defendingSide = sideOf(match, defender);
    const forces = new Map([[defendingSide, destination.units]]);
    let hostile = 0;
    for (const fleet of incoming) {
      const side = sideOf(match, fleet.owner);
      forces.set(side, (forces.get(side) || 0) + fleet.units);
      if (side !== defendingSide) hostile += fleet.units;
    }
    const blocked = Math.min(destination.wall, hostile);
    destination.wall -= blocked;
    if (blocked === hostile) {
      destination.units = forces.get(defendingSide);
      continue;
    }
    // The wall repels simultaneous invaders in proportion to their forces.
    // Scale to whole integers until the final survivor count so equal armies
    // stay tied regardless of request order or how their fleets were split.
    for (const [side, units] of forces) {
      forces.set(side, units * (side === defendingSide ? hostile : hostile - blocked));
    }
    const ranked = [...forces].sort((a, b) => b[1] - a[1]);
    const survivors = Math.ceil((ranked[0][1] - (ranked[1]?.[1] || 0)) / hostile);
    if (survivors === 0) destination.owner = null;
    else if (ranked[0][0] !== defendingSide) destination.owner = captureOwner(match, ranked[0][0], incoming);
    destination.units = survivors;
    if (destination.owner !== defender) {
      destination.wall = 0;
      destination.turret = null;
      if (match.tracking && destination.kind === 'relay' && destination.owner !== null) {
        match.tracking.stats.find(p => p.id === destination.owner).captures++;
      }
      if (match.tracking?.replay && destination.kind === 'relay') {
        changes.push({ nodeId: id, fromOwner: defender, toOwner: destination.owner });
      }
    }
  }
  return changes;
}

function botSupport(match, player, ownNodes, relays) {
  if (match.tickNumber < player.nextSupportTick) return false;
  const unwalled = ownNodes.find(n => n.kind === 'relay' && n.wall === 0);
  const unarmed = ownNodes.find(n => n.kind === 'relay' && !n.turret);
  const upgradable = ownNodes.find(n => n.turret && !n.turret.upgrade);
  const rivals = relays.filter(n => n.owner && sideOf(match, n.owner) !== sideOf(match, player.id) && n.units + n.wall >= 4);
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
  let branch;
  if (player.mining) {
    // Diversify opening purchases, then add a second rig and larger training batches.
    const first = player.slot % 2 ? 'cargo' : 'drive';
    const second = first === 'cargo' ? 'drive' : 'cargo';
    const plan = [first, 'rigs', 'training', second, 'training', 'cargo', 'rigs', 'drive', 'training'];
    const investments = player.mining.trips.length - 1 + player.mining.cargo + player.mining.drive + player.training;
    branch = match.tickNumber * STEP < ROUND_SECONDS - 120 ? plan[investments] : 'training';
  } else {
    branch = player.economy <= player.training ? 'economy' : 'training';
  }
  const upgradeCost = Object.hasOwn(MINING_COSTS, branch) ? miningCost(player.mining, branch) : UPGRADE_COSTS[branch]?.[player[branch]];
  const canInvest = home.units >= 7 || ownNodes.length >= 2;
  // While establishing a second rig, save its purchase price before optional defenses.
  // A bot without a foothold can still recruit and all squads can still move.
  const savingForRig = branch === 'rigs' && player.mining.trips.length === 1 && canInvest;
  if (savingForRig || !botSupport(match, player, ownNodes, relays)) {
    if (canInvest && upgradeCost && player.credits >= upgradeCost) {
      command(match, player.id, { type: 'upgrade', branch });
    }
    if ((!savingForRig && home.units < 8) || !canInvest || !upgradeCost || player.credits >= upgradeCost + TRAIN_COST) {
      command(match, player.id, { type: 'train' });
    }
  }

  // Each target is evaluated with the troops already moving toward it.
  const announced = publicSurge(match);
  const side = sideOf(match, player.id);
  let best = null;
  for (const to of relays) {
    const reinforcements = match.fleets.filter(f => f.to === to.id);
    const defending = sideOf(match, to.owner) === side;
    const friendly = reinforcements.filter(f => sideOf(match, f.owner) === side).reduce((sum, f) => sum + f.units, 0);
    const hostile = reinforcements.filter(f => sideOf(match, f.owner) !== side).reduce((sum, f) => sum + f.units, 0);
    const defense = to.units + to.wall + (defending ? friendly - hostile : hostile - friendly);
    if (defending && defense >= 5) continue;
    if (!defending && defense < 0) continue;
    for (const from of ownNodes) {
      if (from === to) continue;
      const available = from.units - (from.kind === 'relay' ? 5 : 0);
      const required = defending ? 5 - defense : defense + 2;
      if (available < Math.min(4, required)) continue;
      if (!defending && available <= defense) continue;
      const amount = Math.min(available, Math.max(4, required + 2));
      const travel = travelTicks(match, from, to);
      const arrival = match.tickNumber + travel;
      // Value only the bonus charge the group can still reach. Cap this below
      // the existing eight-point priority for rescuing an endangered relay.
      const boostedTicks = announced?.nodeId === to.id ? Math.max(0, SURGE_END_TICK - Math.max(SURGE_START_TICK, arrival)) : 0;
      const surgeBonus = Math.min(3, boostedTicks * STEP / SECONDS_PER_CHARGE);
      const priority = (defending && defense < 0 ? 8 : 0) + surgeBonus - travel * STEP - Math.max(0, defense) * 0.35;
      if (!best || priority > best.priority) best = { from: from.id, to: to.id, amount, priority };
    }
  }
  if (best) command(match, player.id, { type: 'send', ...best });
}

function surgeActive(tickNumber) {
  return tickNumber >= SURGE_START_TICK && tickNumber < SURGE_END_TICK;
}

function recentLeadCapture(match, side, seconds) {
  let latest = null;
  for (const capture of Object.values(match.tracking.replay.recentByNode)) {
    if (seconds - capture.seconds > RECENT_CAPTURE_SECONDS || sideOf(match, capture.owner) !== side) continue;
    // A relay lost on this tick supplied the old owner for the interval, but
    // cannot be presented as a capture still held by the new leader.
    if (match.nodes.find(n => n.id === capture.nodeId).owner !== capture.owner) continue;
    if (!latest || capture.seconds > latest.seconds || (capture.seconds === latest.seconds && capture.nodeId < latest.nodeId)) {
      latest = capture;
    }
  }
  if (!latest) return null;
  return { ...latest, surge: latest.nodeId === match.surgeNodeId && surgeActive(match.tickNumber - 1) };
}

function recordReplayTick(match, contenders, bestScore, seconds, changes) {
  const replay = match.tracking?.replay;
  if (!replay) return;
  let mask = 0;
  for (let i = 0; i < contenders.length; i++) {
    if (contenders[i].score === bestScore) mask |= 1 << i;
  }
  if (mask === replay.leaderMask && changes.length === 0) return;
  const scores = contenders.map(c => c.score);
  // The interval's charge is settled before simultaneous landings. A capture
  // on this boundary cannot be associated with the score from that interval.
  if (mask !== replay.leaderMask) {
    // Every change to the leading set needs a new charge point. Five relays
    // over 540s plus 30s of surge can award at most 455 points in total.
    const leaders = contenders.filter(c => c.score === bestScore).map(c => c.id);
    const capture = leaders.length === 1 ? recentLeadCapture(match, leaders[0], seconds) : null;
    replay.events.push({ type: 'lead', seconds, scores, leaders, capture });
    replay.leaderMask = mask;
  }
  changes.sort((a, b) => a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0);
  for (const change of changes) {
    const { nodeId, toOwner } = change;
    const surge = nodeId === match.surgeNodeId && surgeActive(match.tickNumber);
    if (toOwner === null) delete replay.recentByNode[nodeId];
    else replay.recentByNode[nodeId] = { seconds, nodeId, owner: toOwner, surgeAtCapture: surge };
    if (replay.captureCount < MAX_REPLAY_CAPTURES) {
      replay.events.push({ type: 'capture', seconds, ...change, surge, scores });
      replay.captureCount++;
    } else if (replay.captureCutoffSeconds === null) {
      replay.captureCutoffSeconds = seconds;
    }
  }
}

function step(match) {
  const chargePeriod = SECONDS_PER_CHARGE / STEP;
  // The interval starting at 60s earns double; the interval starting at 90s earns normal charge.
  const surgeOwner = surgeActive(match.tickNumber)
    ? match.nodes.find(n => n.id === match.surgeNodeId)?.owner : null;
  match.tickNumber++;
  // Pay for the interval using the owners that held it for that interval.
  for (const player of match.players) {
    player.credits = Math.round((player.credits + supplyRate(player) * STEP) * 10000) / 10000;
    if (player.mining) deliverOre(player, match.tickNumber, match.tracking?.stats[player.slot - 1]);
    const held = match.nodes.filter(n => n.kind === 'relay' && n.owner === player.id).length;
    player.chargeTicks += held + (surgeOwner === player.id ? 1 : 0);
    if (player.chargeTicks >= chargePeriod) {
      player.score += Math.floor(player.chargeTicks / chargePeriod);
      player.chargeTicks %= chargePeriod;
    }
  }
  landMissiles(match);
  updateTurrets(match);
  const changes = landFleets(match);
  match.pings = match.pings.filter(p => p.end > match.tickNumber);
  const contenders = match.mode === '2v2' ? teamScores(match) : match.players;
  const bestScore = Math.max(...contenders.map(c => c.score));
  const seconds = match.tickNumber * STEP;
  recordReplayTick(match, contenders, bestScore, seconds, changes);
  const ended = bestScore >= TARGET_SCORE || seconds >= ROUND_SECONDS;
  if (match.tracking && (ended || match.tickNumber % REPORT_INTERVAL_TICKS === 0)) {
    match.tracking.timeline.push({ seconds, scores: contenders.map(c => c.score) });
  }
  if (ended) {
    match.phase = 'ended';
    if (match.tracking) match.tracking.reason = bestScore >= TARGET_SCORE ? 'charge' : 'time';
    const leaders = contenders.filter(c => c.score === bestScore).map(c => c.id);
    match.winners = match.players.filter(p => leaders.includes(sideOf(match, p.id))).map(p => p.id);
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

function publicSurge(match) {
  const time = match.tickNumber;
  if (match.phase !== 'playing' || !match.surgeNodeId || time < SURGE_WARNING_TICK || time >= SURGE_END_TICK) return null;
  const warning = time < SURGE_START_TICK;
  const end = warning ? SURGE_START_TICK : SURGE_END_TICK;
  return { nodeId: match.surgeNodeId, phase: warning ? 'warning' : 'active', secondsLeft: Math.ceil((end - time) * STEP) };
}

function publicView(match) {
  const tracking = match.tracking;
  const report = match.phase === 'ended' && tracking?.reason ? {
    durationSeconds: match.tickNumber * STEP, reason: tracking.reason, seriesIds: [...tracking.seriesIds],
    stats: tracking.stats.map(row => ({ ...row })),
    timeline: tracking.timeline.map(point => ({ seconds: point.seconds, scores: [...point.scores] })),
    ...(tracking.replay ? {
      initialOwners: { ...tracking.replay.initialOwners }, events: structuredClone(tracking.replay.events),
      captureCutoffSeconds: tracking.replay.captureCutoffSeconds
    } : {})
  } : null;
  return {
    matchId: match.matchId, phase: match.phase, report, timeLeft: Math.max(0, Math.ceil(ROUND_SECONDS - match.tickNumber * STEP)),
    mode: match.mode || 'ffa', teams: teamScores(match),
    mapSize: { ...MAP_SIZE }, surge: publicSurge(match), targetScore: TARGET_SCORE, winner: match.winner, winners: [...match.winners],
    players: match.players.map(({ id, name, slot, color, home, bot, score, teamId }) => ({
      id, name, slot, color, home, bot, score, ...(match.mode === '2v2' ? { teamId } : {})
    })),
    nodes: match.nodes.map(({ turret, ...node }) => ({
      ...node, turret: !!turret, turretUpgrade: turret?.upgrade ?? null, turretTarget: turret?.target ?? null,
      turretAim: turret?.aim ? { ...turret.aim } : null
    })),
    fleets: match.fleets.map(({ id, owner, from, to, units, arrival, duration }) => ({
      id, owner, from, to, units, progress: 1 - (arrival - match.tickNumber) / duration
    })),
    miningConvoys: match.players.flatMap(p => (p.mining?.trips || []).map((trip, index) => ({
      owner: p.id, index, progress: (match.tickNumber - trip.departure) / trip.duration, durationSeconds: trip.duration * STEP
    }))),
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
  let mining = null;
  let income = supplyRate(p);
  if (p.mining) {
    const mine = p.mining;
    const arrival = Math.min(...mine.trips.map(trip => trip.departure + trip.duration));
    mining = {
      rigs: mine.trips.length, cargo: CARGO_CREDITS[mine.cargo], cycleSeconds: CYCLE_SECONDS[mine.drive],
      nextCargo: CARGO_CREDITS[mine.cargo + 1] ?? null, nextCycleSeconds: CYCLE_SECONDS[mine.drive + 1] ?? null,
      rigCost: miningCost(mine, 'rigs'), cargoCost: miningCost(mine, 'cargo'), driveCost: miningCost(mine, 'drive'),
      nextDeliverySeconds: (arrival - match.tickNumber) * STEP,
      nextDeliveryCredits: mine.trips.reduce((total, trip) => total + (trip.departure + trip.duration === arrival ? trip.reward : 0), 0)
    };
    income += mining.rigs * mining.cargo / mining.cycleSeconds;
  }
  return {
    credits: Math.floor(p.credits), economy: p.economy, training: p.training, missiles: p.missiles, maxLevel: MAX_LEVEL, mining,
    incomeRate: Number(income.toFixed(2)), trainCost: TRAIN_COST, trainSize: trainSize(p),
    economyCost: p.mining ? null : UPGRADE_COSTS.economy[p.economy] ?? null, trainingCost: UPGRADE_COSTS.training[p.training] ?? null,
    missilesCost: UPGRADE_COSTS.missiles[p.missiles] ?? null, missileCost: MISSILE_COST,
    missileDamage: missileDamage(p), wallCost: WALL_COST, wallStrength: WALL_STRENGTH, turretCost: TURRET_COST,
    turretUpgradeCost: TURRET_UPGRADE_COST
  };
}

module.exports = { RULES_VERSION, createMatch, tick, command, publicView, playerView, travelSeconds };
