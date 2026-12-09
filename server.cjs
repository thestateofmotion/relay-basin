'use strict';

const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { randomBytes, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const QRCode = require('./vendor/qrcode');
const qrLevels = require('./vendor/qrcode/QRErrorCorrectLevel');
const { tick, command, publicView, playerView, RULES_VERSION } = require('./engine.cjs');
const { startMatch } = require('./lobby.cjs');

const publicFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/board', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/battle.css', ['battle.css', 'text/css; charset=utf-8']],
  ['/debrief.css', ['debrief.css', 'text/css; charset=utf-8']],
  ['/debrief.js', ['debrief.js', 'text/javascript; charset=utf-8']],
  ['/replay-map.js', ['replay-map.js', 'text/javascript; charset=utf-8']],
  ['/board-sound.js', ['board-sound.js', 'text/javascript; charset=utf-8']],
  ...['capture','surge','lead','finish'].map(cue => [`/sfx/${cue}.mp3`, [`sfx/${cue}.mp3`, 'audio/mpeg']]),
  ['/basin-dusk.webp', ['basin-dusk.webp', 'image/webp']],
  ['/panel-chrome.js', ['panel-chrome.js', 'text/javascript; charset=utf-8']],
  ['/window-layout.js', ['window-layout.js', 'text/javascript; charset=utf-8']],
  ['/battle.js', ['battle.js', 'text/javascript; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/atlas.js', ['atlas.js', 'text/javascript; charset=utf-8']],
  ['/travel.js', ['travel.js', 'text/javascript; charset=utf-8']],
]);

function pickLanAddress() {
  const options = [];
  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    if (/vpn|virtual|tailscale|wireguard|vmware|vethernet|loopback|bluetooth|pseudo|motionhomepc/i.test(name)) continue;
    for (const address of addresses) {
      if (address.internal || address.family !== 'IPv4' || /^169\.254\./.test(address.address)) continue;
      const priority = /wi-?fi|wireless|wlan/i.test(name) ? 2 : 1;
      options.push({ address: address.address, priority });
    }
  }
  return options.sort((a, b) => b.priority - a.priority)[0]?.address;
}

function qrImage(url) {
  const code = new QRCode(-1, qrLevels.M);
  code.addData(url);
  code.make();
  const size = code.getModuleCount();
  const pixels = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (code.isDark(y, x)) pixels.push(`M${x + 4} ${y + 4}h1v1h-1z`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size + 8} ${size + 8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#101917" d="${pixels.join('')}"/></svg>`;
}

function answer(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function receive(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new Error('Send a JSON request.');
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 2048) throw new Error('Request is too large.');
    chunks.push(chunk);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error('Expected an object.');
  return data;
}

function createRoom({ port, lan }) {
  const seats = new Map();
  const hostAddress = `127.0.0.1:${port}`;
  const joinUrl = `http://${lan || '127.0.0.1'}:${port}/`;
  const allowedHosts = new Set([hostAddress, `localhost:${port}`, new URL(joinUrl).host]);
  const qr = qrImage(joinUrl);
  let match = null;

  function roster() {
    return [...seats.values()].map(({ id, name }) => ({ id, name }));
  }

  async function handle(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    const host = req.headers.host;
    if (!allowedHosts.has(host)) return answer(res, 403, { error: 'Use the game address shown on the host.' });
    const origin = req.headers.origin;
    if (origin && origin !== `http://${host}`) return answer(res, 403, { error: 'Open the game directly.' });
    const route = req.url.split('?')[0];
    const canHost = req.socket.remoteAddress === '127.0.0.1' && (host === hostAddress || host === `localhost:${port}`);
    const token = req.headers['x-player-token'];
    const seat = seats.get(token) || null;
    const phase = match?.phase || 'lobby';

    if (req.method === 'GET') {
      if (route === '/api/state') {
        return answer(res, 200, { game: 'relay-basin', rulesVersion: RULES_VERSION, phase, canHost, joinUrl, seat, roster: roster(),
          match: match ? publicView(match) : null,
          private: match && seat ? playerView(match, seat.id) : null });
      }
      if (route === '/join-qr.svg') {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
        return res.end(qr);
      }
      const file = publicFiles.get(route);
      if (file) {
        const data = await fs.promises.readFile(path.join(__dirname, 'public', file[0]));
        res.writeHead(200, { 'Content-Type': file[1] });
        return res.end(data);
      }
    }
    if (req.method !== 'POST' || !route.startsWith('/api/')) return answer(res, 404, { error: 'Page not found.' });

    let input;
    try { input = await receive(req); }
    catch { return answer(res, 400, { error: 'Send a small JSON object.' }); }

    // Recheck these values after reading the body. Other requests may have run.
    if (route === '/api/join') {
      if (match) return answer(res, 409, { error: 'A match is underway. Join from the lobby next round.' });
      if (seats.has(token)) return answer(res, 200, { token, playerId: seats.get(token).id });
      if (seats.size >= 8) return answer(res, 409, { error: 'All eight seats are filled. You can watch the table map.' });
      const name = typeof input.name === 'string' ? input.name.normalize('NFC').trim().replace(/\s+/gu, ' ') : '';
      if (!name || [...name].length > 18 || /[\p{Cc}\p{Cf}]/u.test(name)) return answer(res, 400, { error: 'Use a name of 1 to 18 characters.' });
      if (roster().some(s => s.name.toLowerCase() === name.toLowerCase())) return answer(res, 409, { error: 'That name is taken. Pick another callsign.' });
      const newToken = randomBytes(24).toString('hex');
      const id = randomUUID();
      seats.set(newToken, { id, name });
      return answer(res, 201, { token: newToken, playerId: id });
    }
    if (route === '/api/start' || route === '/api/reset') {
      if (!canHost) return answer(res, 403, { error: 'The host computer controls the match.' });
      if (route === '/api/reset') {
        if (match?.phase !== 'ended') return answer(res, 409, { error: 'Finish the current match first.' });
        match = null;
      } else {
        if (match) return answer(res, 409, { error: 'The match has already started.' });
        const started = startMatch(roster(), input);
        if (started.error) return answer(res, 409, { error: started.error });
        match = started.match;
      }
      return answer(res, 200, { ok: true });
    }
    if (!seats.has(token)) return answer(res, 401, { error: 'Join the lobby to issue orders.' });
    if (route === '/api/leave') {
      if (match) return answer(res, 409, { error: 'Seats are reserved until the match ends.' });
      seats.delete(token);
      return answer(res, 200, { ok: true });
    }
    if (route === '/api/command') {
      if (match?.phase !== 'playing') return answer(res, 409, { error: 'Orders open when the match starts.' });
      const error = command(match, seat.id, input);
      return answer(res, error ? 400 : 200, error ? { error } : { ok: true });
    }
    return answer(res, 404, { error: 'Unknown action.' });
  }
  let last = performance.now();
  function advance() {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 1);
    last = now;
    if (match?.phase === 'playing') tick(match, dt);
  }
  return { handle, advance, joinUrl };
}

function openHost(url) {
  if (process.argv.includes('--open') && process.platform === 'win32') {
    spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true, stdio: 'ignore', detached: true }).unref();
  }
}

async function launch() {
  const port = Number(process.env.RELAY_PORT || 8741);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Choose a port from 1 to 65535.');
  const lan = process.argv.includes('--loopback') ? null : pickLanAddress();
  const room = createRoom({ port, lan });
  const hostUrl = `http://127.0.0.1:${port}/`;
  const servers = [];
  try {
    for (const address of ['127.0.0.1', ...(lan ? [lan] : [])]) {
      const srv = http.createServer((req, res) => room.handle(req, res).catch(err => {
        console.error(err.message);
        if (!res.headersSent) answer(res, 500, { error: 'The host could not complete this request.' });
        else res.end();
      }));
      await new Promise((resolve, reject) => srv.once('error', reject).listen(port, address, resolve));
      servers.push(srv);
    }
  } catch (error) {
    servers.forEach(server => server.close());
    if (!servers.length && error.code === 'EADDRINUSE' && process.argv.includes('--open')) {
      const state = await fetch(hostUrl + 'api/state', { signal: AbortSignal.timeout(1500) })
        .then(r => r.json()).catch(() => null);
      if (state?.game === 'relay-basin' && state.canHost) {
        openHost(hostUrl);
        return;
      }
    }
    throw error;
  }
  setInterval(room.advance, 100);
  console.log('Relay Basin\nHost controls   ' + hostUrl + '\nTable projector ' + hostUrl + 'board\nPlayers         ' + room.joinUrl);
  if (!lan) console.log('Local preview only. Connect this computer to Wi-Fi and relaunch for phone play.');
  openHost(hostUrl);
}

module.exports = { createRoom, pickLanAddress };
if (require.main === module) launch().catch(err => { console.error(err.message); process.exitCode = 1; });
