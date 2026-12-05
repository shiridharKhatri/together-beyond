import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAME } from '@tb/shared/protocol/messages.js';
import { initPhysics } from '@tb/shared/sim/physics-world.js';
import { config, ROOT } from './config/env.js';
import { connectStore, store } from './persistence/store.js';
import { AdventureRoom } from './rooms/AdventureRoom.js';

await initPhysics();
const backing = await connectStore();
const allowed = (origin, host) => !config.allowedOrigins.length || !origin || config.allowedOrigins.includes(origin) || new URL(origin).host === host;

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
      app.use(express.static(dist, { index: false, setHeaders: (res, f) => res.set('Cache-Control', /\/build\//.test(f) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600') }));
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
