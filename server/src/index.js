import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { matchMaker, Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAME } from '@tb/shared/protocol/messages.js';
import { initPhysics } from '@tb/shared/sim/physics-world.js';
import { config, ROOT } from './config/env.js';
import { connectStore, store } from './persistence/store.js';
import { AdventureRoom } from './rooms/AdventureRoom.js';

await initPhysics();
const backing = await connectStore();
const allowed = (origin, host) => !config.allowedOrigins.length || !origin || config.allowedOrigins.includes(origin) || new URL(origin).host === host;

// Colyseus answers every request with "Access-Control-Allow-Origin: *" plus "Allow-Credentials: true", which browsers
// reject together. Only an allowed page's own origin is echoed back; same-origin requests need no CORS headers at all.
const { 'Access-Control-Allow-Origin': _any, 'Access-Control-Allow-Credentials': _creds, ...cors } = matchMaker.controller.DEFAULT_CORS_HEADERS;
matchMaker.controller.DEFAULT_CORS_HEADERS = cors;
matchMaker.controller.getCorsHeaders = (h) => { const o = h.get('origin'); return o && allowed(o, h.get('host')) ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Credentials': 'true', Vary: 'Origin' } : {}; }; // credentials are fine with one named origin, never with *
/** Sends the .br or .gz that scripts/precompress.mjs wrote beside a file, when the browser accepts it. */
const precompressed = (dist) => (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next(); let rel; try { rel = decodeURIComponent(req.path); } catch { return next(); }
  const file = path.join(dist, rel); if (!file.startsWith(dist + path.sep)) return next(); const accept = String(req.headers['accept-encoding'] ?? '');
  for (const [enc, ext] of [['br', '.br'], ['gzip', '.gz']]) if (new RegExp(`\\b${enc}\\b`).test(accept) && existsSync(file + ext)) { res.type(path.extname(file)); res.set({ 'Content-Encoding': enc, Vary: 'Accept-Encoding' }); req.url = req.url.replace(req.path, req.path + ext); break; }
  next();
};

const server = new Server({
  greet: false,
  transport: new WebSocketTransport({ maxPayload: 16384 /* a voice chat handshake is a few kilobytes; everything else is tiny */, pingInterval: 4000, pingMaxRetries: 3, verifyClient: ({ origin, req }) => allowed(origin, req.headers.host) }),
  express: (app) => {
    app.disable('x-powered-by');
    if (config.trustProxy) app.set('trust proxy', 1);
    app.use((_q, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' }); next(); });
    app.get('/healthz', (_q, res) => res.json({ ok: true, saves: store.kind }));
    const dist = path.join(ROOT, 'client/dist');
    if (existsSync(dist)) {
      app.use(precompressed(dist)); app.use(express.static(dist, { index: false, setHeaders: (res, f) => res.set('Cache-Control', /\/build\//.test(f) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600') }));
      const page = (_q, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(dist, 'index.html'));
      app.get('/', page); app.get('/play/:code', page);
    }
  },
});
server.define(ROOM_NAME, AdventureRoom);
if (config.simulateLatency) server.simulateLatency(config.simulateLatency);
server.onShutdown(() => backing.close());
await server.listen(config.port, config.host);
console.log(`Together Beyond server on http://localhost:${config.port} (saves: ${backing.kind})`);
