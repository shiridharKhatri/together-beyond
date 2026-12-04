# Build status

Last updated 4 December 2026. Chapter 1 is playable from beginning to ending by two people over a private room. Chapters 2 to 5 are listed in the menu and not built.

## Working

- Private rooms by link or six-character code, exactly two players, character choice, ready and host start, reconnection within 120 seconds, resume from a save, replacement of a partner who left
- Server-authoritative 60 Hz simulation, client prediction with reconciliation, remote interpolation, platform-relative movement
- Walk, run, sprint, jump, climb, swim, carry, ride platforms, bounce; coyote time, jump buffering, checkpoints
- Eleven solved-together milestones: Twin Gates, Threefold Gate, Singing River, Restless Gorge, Climbing Grove, Listening Court, Two-Hearted Lift, Held Breath, and three seals. Eight hidden memories, eight lanterns (checkpoints)
- Opening and ending cinematics plus three scenic ones, with captions and two-player skip voting
- WebGPU and WebGL 2 renderers, four presets, dynamic resolution, graphics, sound, key binding and comfort settings
- Level editor (`/?editor`) and asset gallery (`/?gallery`) in development

## Tests, as last executed

| Suite | Result |
|---|---|
| `npm test` | 62 of 62 passed |
| `npm run test:e2e` | 8 of 8 passed in 5.8 minutes, two separate browser processes |
| `npm run build` | Succeeds; assets validated first |
| WebKit (Safari's engine) via Playwright | Loads and draws the menu on WebGPU. Not played through |

The unit suite plays the whole chapter headlessly with two scripted players who can only press buttons, and checks that each major puzzle stalls when either partner does nothing. The browser suite repeats the full playthrough with two real clients.

## Performance measured

Apple M4, 16 GB, headless Chromium with the frame limit removed, 1920 × 1080 window, one client, fixed viewpoints without characters. Other applications were running. Reproduce with `node scripts/benchmark.mjs`.

| Preset | Internal resolution | WebGPU FPS (worst to best view) | WebGL 2 FPS | Triangles | Draw calls | GPU memory |
|---|---|---|---|---|---|---|
| Low | 1300 × 731 | 355 to 406 | not measured | 0.5 to 0.8 M | 195 to 342 | 65 MB |
| Medium | 1633 × 919 | 175 to 225 | 137 to 171 | 0.7 to 1.0 M | 237 to 409 | 134 MB |
| High | 1920 × 1080 | 122 to 171 | 90 to 108 | 0.7 to 1.2 M | 251 to 438 | 135 MB |
| Ultra | 1920 × 1080 | 62 to 108 | not measured | 0.9 to 1.5 M | 283 to 484 | 255 MB |

- Ultra was limited by the window to 1080p here. On a Retina display it renders up to 3.7 megapixels and will be slower.
- Download on first visit: about 54 MB before the menu, with sounds loaded as needed.
- Server simulation: about 0.15 ms per tick for a two-player room.
- Prediction error in play on one machine: zero apart from cutscene starts and stalls. With simulated 120 ms one-way latency and 40 ms jitter, still under 2 mm.
- GPU memory is flat across repeated world rebuilds. The JavaScript heap grows about 14 MB each time graphics settings rebuild the world (see problems).

## Assets

78 shipped files, 62 MB, all CC0 except the Apache-2.0 texture transcoder. Details in `ASSET_MANIFEST.json`.

Differences from the brief:

- **Characters are from Quaternius, not KayKit.** The Quaternius outfits, base bodies, hair and animation library share one skeleton and match the forest kit. Luna and Sol are assembled and recoloured from them.
- **Kenney sounds come from his OpenGameArt uploads.** kenney.nl answers scripts with 403, including for `robots.txt`, so the pipeline does not use it.
- **Climbing, waving and high fives are procedural,** layered on existing clips, because the free packs have no such clips. There is no pulling animation, and nothing in the chapter is pulled.
- Puzzle mechanisms, crystals, giant mushrooms, vines and block masonry are modelled in code with downloaded textures.

## Known problems and gaps

- **No two people have played it yet.** Scripted players take about four minutes because they never explore, talk or fail. The 15 to 30 minute target is an estimate, and puzzle clarity needs real players.
- Sound levels and mix were checked by file (all 57 decode and are audible), not by ear.
- Controller support follows the standard mapping but was not tried on a physical controller.
- Not played through in real Safari or Firefox, or between two networks.
- Heap growth on graphics changes. A reload clears it.
- Running the game in two tabs of one window pauses the hidden one. This is browser behaviour.
- Rain, fog, snow, sunset and night exist in the atmosphere system but Chapter 1 uses only clear morning, afternoon and golden hour, and the others were not reviewed visually.
- Not implemented from the wish list: screen-space reflections, depth of field, volumetric fog, cascaded shadows, boats, texture-quality scaling (the preset field has no effect), streaming of distant decoration, switching chapters in one session, local split screen.
- `Dockerfile`, `docker-compose.yml` and `nginx.conf` were written but never run, because the Docker daemon was off. `scripts/convert-models.py` was never run, because Blender is not installed and no current asset needs it.
- Level edits while a room is running need a server restart; rooms do not survive one, saves do.

## Manual actions

None are required to play. Optional: install Blender for FBX conversion, start Docker to try the container.

## Next

1. Watch two people play and fix what confuses them.
2. Play once over the internet through HTTPS.
3. Make the room and `ChapterWorld` read the chapter id, then start Chapter 2.
