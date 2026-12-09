import QRCode from '../vendor/qrcode/index.js';
import qrLevels from '../vendor/qrcode/QRErrorCorrectLevel.js';

export { GameRoom } from './room.mjs';

const roomPath = /^\/r\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(\/.*)?$/;
const apiMethods = new Map([
  ['state', 'GET'], ['join', 'POST'], ['start', 'POST'],
  ['reset', 'POST'], ['leave', 'POST'], ['command', 'POST']
]);
const maxRequestBytes = 8192;
const privateHeaders = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };

function error(status, message, headers = {}) {
  return Response.json({ error: message }, { status, headers: { ...privateHeaders, ...headers } });
}

function rejectMethod(allowed) {
  return error(405, 'This request method is not available here.', { Allow: allowed });
}

function allowedOrigin(request, url) {
  const origin = request.headers.get('Origin');
  const site = request.headers.get('Sec-Fetch-Site');
  return (origin === null || origin === url.origin) &&
    (site === null || site === 'same-origin' || site === 'none');
}

async function readBody(request) {
  if (Number(request.headers.get('Content-Length')) > maxRequestBytes) {
    return error(413, 'The game request is too large.');
  }
  if (!request.body) return null;
  const reader = request.body.getReader();
  const payload = new Uint8Array(maxRequestBytes);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.byteLength > maxRequestBytes) {
        await reader.cancel();
        return error(413, 'The game request is too large.');
      }
      payload.set(value, size);
      size += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  if (!size) return null;
  const type = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') return error(415, 'Send the game request as JSON.');
  return payload.subarray(0, size);
}

function joinQR(joinUrl) {
  const code = new QRCode(-1, qrLevels.M);
  code.addData(joinUrl);
  code.make();
  const size = code.getModuleCount();
  const modules = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (code.isDark(y, x)) modules.push(`M${x + 4} ${y + 4}h1v1h-1z`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size + 8} ${size + 8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path fill="#101917" d="${modules.join('')}"/></svg>`;
}

async function publicAsset(env, url, path, method) {
  const asset = await env.ASSETS.fetch(new Request(new URL(path, url), { method }));
  const response = new Response(asset.body, asset);
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

function roomBinding(env, id) {
  return env.ROOMS.get(env.ROOMS.idFromName(id));
}

async function privateResponse(stub, request) {
  const reply = await stub.fetch(request);
  const result = new Response(reply.body, reply);
  for (const [key, value] of Object.entries(privateHeaders)) result.headers.set(key, value);
  return result;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const method = request.method;
    const reading = method === 'GET' || method === 'HEAD';
    if (url.pathname === '/') {
      if (!reading) return rejectMethod('GET, HEAD');
      return publicAsset(env, url, '/online.html', method);
    }

    if (url.pathname === '/api/rooms') {
      if (method !== 'POST') return rejectMethod('POST');
      if (!allowedOrigin(request, url)) return error(403, 'Create a room from this game site.');
      const body = await readBody(request);
      if (body instanceof Response) return body;
      const id = crypto.randomUUID();
      const init = new Request(new URL('/r/' + id + '/__init', url), { method: 'POST' });
      return privateResponse(roomBinding(env, id), init);
    }

    const match = roomPath.exec(url.pathname);
    if (!match) {
      if (/^\/(r|api)(\/|$)/.test(url.pathname)) return error(404, 'Room or action not found.');
      if (!reading) return rejectMethod('GET, HEAD');
      return publicAsset(env, url, url.pathname, method);
    }
    const [, id, path] = match;
    if (!path || path === '/' || path === '/board') {
      if (!reading) return rejectMethod('GET, HEAD');
      if (!path) return Response.redirect(new URL('/r/' + id + '/', url), 308);
      return publicAsset(env, url, '/index.html', method);
    }
    if (path === '/join-qr.svg') {
      if (!reading) return rejectMethod('GET, HEAD');
      const joinUrl = new URL('/r/' + id + '/', url).href;
      return new Response(method === 'HEAD' ? null : joinQR(joinUrl), {
        headers: { ...privateHeaders, 'Content-Type': 'image/svg+xml', 'X-Content-Type-Options': 'nosniff' }
      });
    }
    const action = /^\/api\/([a-z]+)$/.exec(path)?.[1];
    const allowed = apiMethods.get(action);
    if (!allowed) return error(404, 'Room action not found.');
    if (method !== allowed) return rejectMethod(allowed);
    let body = null;
    if (method === 'POST') {
      if (!allowedOrigin(request, url)) return error(403, 'Send game actions from this game site.');
      body = await readBody(request);
      if (body instanceof Response) return body;
    }
    const headers = new Headers();
    for (const key of ['Content-Type', 'X-Host-Token', 'X-Player-Token']) {
      if (request.headers.has(key)) headers.set(key, request.headers.get(key));
    }
    const forwarded = new Request(request.url, { method, headers, body });
    return privateResponse(roomBinding(env, id), forwarded);
  }
};
