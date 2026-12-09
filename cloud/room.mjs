import { DurableObject } from 'cloudflare:workers';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import engine from '../engine.cjs';

const { createMatch, tick, command, publicView, playerView } = engine;
const CHECKPOINT_MS = 20_000;
const ACTIVITY_BATCH_MS = 5 * 60_000;
const ROOM_LIFETIME_MS = 7 * 24 * 60 * 60_000;
const MAX_BODY = 2048;
const ROOM_PATH = /^\/r\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\/(?:api\/(state|join|start|reset|leave|command)|(__init))$/i;

function json(data, status = 200) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY'
  } });
}

const error = (status, message) => json({ error: message }, status);
const newToken = () => randomBytes(24).toString('hex');
const digest = (token) => createHash('sha256').update(token).digest('hex');
const matches = (hash, stored) => Boolean(hash) && timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(stored, 'hex'));

function tokenHash(request, header) {
  const value = request.headers.get(header);
  return value && /^[a-f0-9]{48}$/i.test(value) ? digest(value) : null;
}

async function inputObject(request) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return null;
  if (!request.body || Number(request.headers.get('content-length')) > MAX_BODY) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const data = JSON.parse(Buffer.concat(chunks, length).toString('utf8'));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function publicSeat({ id, name }) {
  return { id, name };
}

// A room has one authoritative object. Request bodies are read before touching
// state; the subsequent simulation, action, and SQLite commit are synchronous.
export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    const [table] = this.sql.exec("SELECT name FROM sqlite_master WHERE name = 'room_snapshot'");
    const [row] = table ? this.sql.exec('SELECT snapshot FROM room_snapshot WHERE id = 1') : [];
    this.room = row ? JSON.parse(row.snapshot) : null;
    this.lastCheckpoint = this.room?.clock ?? 0;
    this.lastSeen = this.room?.activeAt ?? 0;
  }

  save(room) {
    room.activeAt = this.lastSeen;
    this.sql.exec('INSERT OR REPLACE INTO room_snapshot (id, snapshot) VALUES (1, ?)', JSON.stringify(room));
    this.room = room;
    this.lastCheckpoint = room.clock;
  }

  async alarm() {
    await this.ctx.blockConcurrencyWhile(async () => {
      if (!this.room) return;
      const expiry = this.lastSeen + ROOM_LIFETIME_MS + ACTIVITY_BATCH_MS;
      if (Date.now() < expiry) {
        await this.ctx.storage.setAlarm(expiry);
      } else {
        await this.ctx.storage.deleteAll();
        this.room = null;
      }
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = ROOM_PATH.exec(url.pathname);
    if (!path) return error(404, 'Room endpoint not found.');
    const [, id, api, init] = path;
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return error(403, 'Open the game directly.');
    if (init && request.method === 'POST') {
      if (this.room) return error(409, 'Room already created.');
      const hostToken = newToken();
      const joinUrl = new URL('/r/' + id + '/', url.origin).href;
      this.lastSeen = Date.now();
      this.sql.exec('CREATE TABLE IF NOT EXISTS room_snapshot (id INTEGER PRIMARY KEY, snapshot TEXT NOT NULL)');
      this.save({ id, joinUrl, hostHash: digest(hostToken), seats: [], match: null, clock: this.lastSeen });
      await this.ctx.storage.setAlarm(this.lastSeen + ROOM_LIFETIME_MS + ACTIVITY_BATCH_MS);
      return json({ roomId: id, joinUrl, hostToken }, 201);
    }
    if (!this.room || this.room.id !== id) return error(404, 'Room not found. Check the invite link.');
    if (api === 'state' ? request.method !== 'GET' : !api || request.method !== 'POST') return error(405, 'Method not allowed.');
    const input = api === 'state' ? null : await inputObject(request);
    if (api !== 'state' && !input) return error(400, 'Send a small JSON object.');

    const room = this.room;
    if (!room) return error(404, 'Room expired. Create a new game.');
    const now = Math.max(room.clock, Date.now());
    if (room.match?.phase === 'playing' && now > room.clock) {
      tick(room.match, (now - room.clock) / 1000);
      room.clock = now;
      // Between checkpoints the fixed-step engine can replay from its last
      // durable clock, including bot choices, even after the object is evicted.
      if (room.match.phase === 'ended' || now - this.lastCheckpoint >= CHECKPOINT_MS) this.save(room);
    }
    const host = matches(tokenHash(request, 'x-host-token'), room.hostHash);
    const hash = tokenHash(request, 'x-player-token');
    const seat = room.seats.find(s => matches(hash, s.keyHash));
    if (api === 'state') {
      this.lastSeen = now;
      if (now - room.activeAt >= ACTIVITY_BATCH_MS) this.save(room);
      return json({
        game: 'relay-basin', rulesVersion: 4, roomId: room.id, phase: room.match?.phase ?? 'lobby',
        canHost: host, joinUrl: room.joinUrl, seat: seat ? publicSeat(seat) : null,
        roster: room.seats.map(publicSeat), match: room.match ? publicView(room.match) : null,
        private: room.match && seat ? playerView(room.match, seat.id) : null
      });
    }

    // A failed write must not leave an uncommitted order in the hot object.
    const next = structuredClone(room);
    if (api === 'join') {
      if (next.match) return error(409, 'A match is underway. Join from the lobby next round.');
      if (seat) return json({ token: request.headers.get('x-player-token'), playerId: seat.id });
      if (next.seats.length >= 8) return error(409, 'All eight seats are filled. You can watch the table map.');
      const name = typeof input.name === 'string' ? input.name.normalize('NFC').trim().replace(/\s+/gu, ' ') : '';
      if (!name || [...name].length > 18 || /[\p{Cc}\p{Cf}]/u.test(name)) return error(400, 'Use a name of 1 to 18 characters.');
      if (next.seats.some(s => s.name.toLowerCase() === name.toLowerCase())) return error(409, 'That name is taken. Pick another callsign.');
      const token = newToken();
      const playerId = randomUUID();
      next.seats.push({ id: playerId, name, keyHash: digest(token) });
      this.lastSeen = now;
      this.save(next);
      return json({ token, playerId }, 201);
    }
    if (api === 'start' || api === 'reset') {
      if (!host) return error(403, 'Only the room host controls the match.');
      if (api === 'reset') {
        if (next.match?.phase !== 'ended') return error(409, 'Finish the current match first.');
        next.match = null;
      } else {
        if (next.match) return error(409, 'The match has already started.');
        const players = next.seats.map(publicSeat);
        if (!players.length) return error(409, 'At least one commander must join.');
        if (players.length === 1) {
          ['Kestrel', 'Flint', 'Tern'].forEach((name, i) => players.push({ id: 'bot-' + i, name: name + ' CPU', bot: true }));
        }
        next.match = createMatch(players);
      }
      next.clock = now;
    } else {
      if (!seat) return error(401, 'Join the lobby to issue orders.');
      if (api === 'leave') {
        if (next.match) return error(409, 'Seats are reserved until the next lobby.');
        next.seats = next.seats.filter(s => s.id !== seat.id);
      } else {
        if (next.match?.phase !== 'playing') return error(409, 'Orders open when the match starts.');
        const problem = command(next.match, seat.id, input);
        if (problem) return error(400, problem);
      }
    }
    this.lastSeen = now;
    this.save(next);
    return json({ ok: true });
  }
}
