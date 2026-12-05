# Deployment

The production build is one Node process that serves the static client, the matchmaking endpoint and the WebSocket on a single port, plus a MongoDB.

```bash
npm ci
npm run build
NODE_ENV=production PORT=2567 MONGODB_URI=mongodb://… ALLOWED_ORIGINS=https://play.example.com npm start
```

With `NODE_ENV=production`, an unreachable MongoDB stops startup rather than silently saving elsewhere. Set `MONGODB_URI=` (empty) to choose file saves in `SAVE_DIR`.

**HTTPS is required in practice.** Browsers only expose WebGPU and the clipboard on secure origins, and the client uses `wss://` automatically when the page is HTTPS. Put a TLS proxy in front, such as `deploy/nginx.conf`, and set `TRUST_PROXY=1`.

**Voice chat** also needs https. Players' browsers connect to each other directly and find each other through `ICE_SERVERS` (default: one public STUN server). Players behind strict firewalls need a TURN server of your own in that list; its credentials are sent to players, so use short-lived ones.

**Docker:** `docker compose -f deploy/docker-compose.yml up --build` runs the game and MongoDB.

**Split hosting:** upload `client/dist` to any static host with a rewrite of `/play/*` to `/index.html`, build with `VITE_SERVER_URL=wss://your-server`, and add the static origin to `ALLOWED_ORIGINS`.

## Choosing a host

Any always-on small virtual machine or container works. It must keep WebSockets open and must not sleep when idle; that rules out serverless functions and most free tiers. One room costs well under 10% of a modern core. Pick a region near the players, because latency is what they feel. MongoDB's free shared tier is ample: a save is under 2 KB.

Rooms live in one process. Running several needs Colyseus's Redis presence and driver plus routing by process, which this project does not set up.

## Checklist

- `GET /healthz` returns `{"ok":true,"saves":"mongodb"}`
- `ALLOWED_ORIGINS` lists only your domain
- Two devices on different networks can finish the first gate
- Restarting the server ends running rooms. Players return through *Continue* and share a new link.
