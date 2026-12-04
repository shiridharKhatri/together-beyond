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

## Second pass: audit fixes (4 December 2026, GPT-6.2 Astra, then Claude)

| Reported | Cause | Now |
|---|---|---|
| Players jump up cliffs and look over walls | Touching a steep face counted as standing, the new ledge-grab accepted slopes, and cliffs were smooth ramps | Standing needs walkable footing, ledge-grab needs a flat top, and cliffs rise sharply. A test tries it along the whole valley |
| Characters inside rocks | Colliders were smaller than the models and off-centre; scattered rocks, engines, standing stones, crystals, levers and lanterns had none | Hulls come from the real meshes (`scripts/generate-colliders.mjs`) |
| Powers work from far away | Ranges up to 24 m, through walls | 3.5 to 6.5 m and line of sight; 7 to 11 m only for targets out over water, the gorge or overhead. "Too far away" is shown otherwise |
| Carried stone goes through the body | Pinned between the hands of a pose that did not hold it | Held in front of the chest with both arms reaching it |
| Washed-out colour, heavy haze | Mostly the light-shaft sheets, not the fog | Slim beams that face the camera and fade up close |
| Rectangular waterfalls (Astra) | Flat planes | Curved sheets that follow the cliff, with foam and mist |
| Ripples, splashes, wading (Astra) | Missing | Added. Swimmers now also float with the head above water |
| Bent posture (Astra) | Clips applied without matching bind poses | Retargeted, with foot placement. Falling no longer sits cross-legged |
| 270-input backlog (Astra) | Server kept the oldest inputs; sequence restarted after reload | Newest kept, unacknowledged input capped at 48 frames |
| Flickering pressure plates (Astra) | Hard edge | Hysteresis |

## Tests, as last executed

| Suite | Result |
|---|---|
| `npm test` | 76 of 76 passed |
| `npm run test:e2e` | 8 of 8 passed in 5.5 minutes, two separate browser processes, including the full chapter. Run before a final ambient-light adjustment, after which the unit and menu tests were repeated |
| `npm run build` | Succeeds; assets validated first |

## Performance measured

Apple M4, 16 GB, headless Chromium, frame limit removed, 1920 × 1080 internal, WebGPU, seven fixed viewpoints, one client, no characters. All three builds measured back to back with the machine otherwise quiet.

| Build | High FPS | High p95 | Ultra FPS | Ultra p95 | Ultra mean frame |
|---|---|---|---|---|---|
| Original (743f2b6) | 140 to 177 | 9.9 to 14.6 ms | 87 to 106 | 10.3 to 25.7 ms | 10.6 ms |
| Astra's handoff | 142 to 181 | 6.6 to 7.6 ms | 88 to 112 | 9.7 to 11.8 ms | 10.3 ms |
| Now | 169 to 212 | 5.0 to 6.2 ms | 102 to 129 | 7.9 to 10.0 ms | 8.9 ms |

- CPU time to record an Ultra frame fell by about 45% (`scripts/compare.mjs`, builds alternating). Vegetation buffers were being re-uploaded in every pass of every frame.
- Bloom went from twelve render passes to four. Ambient occlusion uses 9 samples instead of 16 but is now filtered, which removed visible blocks.
- Two live clients, one on Ultra at 1600 × 900: 60 FPS at the display limit, p95 16.7 ms, over the first three puzzles.
- **Ultra's default resolution changed** from up to 3.7 megapixels to 2.1, the "approximately 1080p" in the brief. 3.7 is still available under Settings, Graphics, Render resolution. Browsers that already saved Ultra keep their old value until Ultra is chosen again.
- JavaScript heap after garbage collection grows about 2.3 MB per graphics rebuild (it was about 14 MB, measured less strictly).
- Low, Medium and WebGL 2 were not re-measured in this pass.

Tools: `benchmark.mjs` (uncapped frame times), `profile.mjs --ablate --cpu` (what each feature costs), `compare.mjs` (two builds taking turns, for a busy machine).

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
- Running the game in two tabs of one window pauses the hidden one. This is browser behaviour.
- Rain, fog, snow, sunset and night exist in the atmosphere system but Chapter 1 uses only clear morning, afternoon and golden hour, and the others were not reviewed visually.
- Not implemented from the wish list: screen-space reflections, depth of field, volumetric fog, cascaded shadows, boats, texture-quality scaling (the preset field has no effect), streaming of distant decoration, switching chapters in one session, local split screen.
- `Dockerfile`, `docker-compose.yml` and `nginx.conf` were written but never run, because the Docker daemon was off. `scripts/convert-models.py` was never run, because Blender is not installed and no current asset needs it.
- Ambient occlusion also darkens what lies under transparent water, because it only sees solid depth.
- Facing direction uses trigonometry, so it can differ in the last digit between browser engines. Reconciliation absorbs it.
- Level edits while a room is running need a server restart; rooms do not survive one, saves do.

## Manual actions

None are required to play. Optional: install Blender for FBX conversion, start Docker to try the container.

## Next

1. Watch two people play and fix what confuses them.
2. Play once over the internet through HTTPS.
3. Make the room and `ChapterWorld` read the chapter id, then start Chapter 2.
