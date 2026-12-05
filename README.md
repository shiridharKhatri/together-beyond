# Together Beyond

A two-player cooperative adventure that runs in the browser. One person makes a room, sends the link, and you play Chapter 1, *The Forgotten Forest*, together. Luna freezes, reveals and slows. Sol grows and kindles. No puzzle can be solved by one of you.

## Play it locally

Needs Node 22 or newer. MongoDB is optional: without it, saves are written to `server/.data`.

```bash
npm run setup
npm run dev
```

Open http://localhost:5173 in two windows. Keep both visible: browsers pause hidden tabs, so use two windows side by side or two machines, not two tabs in one window.

**Two devices on one network:** open `http://<this-computer's-IP>:5173` on both (Vite prints the address). Browsers only offer WebGPU on `localhost` or HTTPS, so the other device will use the WebGL 2 renderer, which looks the same.

| | Keyboard and mouse | Controller |
|---|---|---|
| Move, look | WASD, mouse | Sticks |
| Jump, sprint | Space, Shift | A, LB or L3 |
| First and second ability | Q, R (or the mouse buttons) | RT, LT |
| Interact | E | X |
| Together: partner menu, accept, let go | F | Y |
| Decline or let go | X | B |
| Mute my microphone (voice chat) | V | Pause menu |
| Mark a place, messages and emotes | G, B | D-pad up, down |
| Objective detail, pause | Tab, Esc | View, Menu |

Keys can be changed in Settings.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Client and server with reload |
| `npm run build`, then `npm start` | Production: one Node process serves the game and the sockets on `PORT` (default 2567) |
| `npm test` | Unit tests, including a headless two-player playthrough |
| `npm run test:e2e` | Two real browsers, about 7 minutes. First time: `npx playwright install chromium` |
| `npm run assets` | Rebuild every asset from its source (download, prepare, optimize, manifest, validate) |
| `npm run assets:validate` | Verify shipped assets against `ASSET_MANIFEST.json` |
| `node scripts/benchmark.mjs` | Uncapped frame times at seven viewpoints, per preset |

Development pages, only in `npm run dev`: `/?editor` places props, blocks and triggers and saves the level JSON; `/?gallery` shows every imported model and animation.

## How it fits together

- `shared/` is the game: terrain, movement, puzzles and level data, with no rendering or networking. The server runs it as the authority; the client runs the same code to predict.
- `server/` wraps it in a Colyseus room: private codes, reconnection, validation and saves.
- `client/src/engine` draws and plays it with Three.js (WebGPU, or WebGL 2 when unavailable). `client/src/gameplay` joins the two. React renders menus and the HUD only.
- `scripts/` acquires and builds assets.

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Current state, measurements and known gaps are in [BUILD_STATUS.md](BUILD_STATUS.md). Asset sources are in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

## Voices

Luna and Sol are fully voiced. Every line is recorded ahead of time on your own computer with [Kokoro TTS](https://huggingface.co/hexgrad/Kokoro-82M); players download only small MP3 packs.

```bash
npm run voices
```

Add or change lines in `shared/dialogue/lines.js` and run that again: only what changed is recorded. The first run sets up Kokoro inside `.asset-cache` (about 1 GB) and needs `ffmpeg` plus either `uv` or Python 3.10 to 3.12. Then run `npm run assets:manifest`.

- `npm run voices -- --say "Hello there|happy" --who sol` tries a line without adding it.
- `npm run voices -- --check` listens back with a speech recogniser and lists doubtful takes.
- Voices and moods are tuned in `scripts/voice/voices.json`.

**Voice chat** is optional and off until each player turns it on from the lobby or the pause menu. It needs https or localhost.
