# Build status

Last updated 5 December 2026. Chapter 1 is playable from beginning to ending by two people over a private room. Chapter 2, The Frozen Peaks, can be played from start to finish (checked by scripted players with real physics), with its own story, voices, memories and two side games. Chapters 3 to 5 are listed in the menu and not built.

## Working

- Private rooms by link or six-character code, exactly two players, character choice, ready and host start, reconnection within 120 seconds, resume from a save, replacement of a partner who left
- Server-authoritative 60 Hz simulation, client prediction with reconciliation, remote interpolation, platform-relative movement
- Walk, run, sprint, jump, climb, swim, carry, ride platforms, bounce; coyote time, jump buffering, checkpoints
- Eleven solved-together milestones: Twin Gates, Threefold Gate, Singing River, Restless Gorge, Climbing Grove, Listening Court, Two-Hearted Lift, Held Breath, and three seals. Eight hidden memories, eight lanterns (checkpoints)
- Opening and ending cinematics plus three scenic ones, with captions and two-player skip voting
- WebGPU and WebGL 2 renderers, four presets, dynamic resolution, graphics, sound, key binding and comfort settings
- Level editor (`/?editor`) and asset gallery (`/?gallery`) in development

## Seventh pass: Chapter 2, The Frozen Peaks (in progress, 6 December 2026, Claude)

The plan is in `docs/chapter-2.md`. Done so far:

- **Choosing a chapter.** The Chapters menu starts a room on the chosen chapter, the host can switch it in the lobby, saves reopen in their own chapter, and Chapter Complete offers the next one. Checked with two browsers.
- **The route.** `scripts/levels/frozen-peaks.mjs` builds a 1,000 m valley that climbs from 6 m to 102 m: a frozen lake, a meadow, Pine Hollow, a mill, ice caves, an echo chamber, a slope, a chasm, a cliff path, an avalanche chute, sky stairs, sky ruins and a summit bell. There are 13 lanterns, and a narrow pass blocked by a snowdrift after each game.
- **The snow look.** Snow on the ground and rock tops with trodden paths, pines with snow on their branches and a few bare trees, sparse frosted grass, falling snow, and cold alpine light that warms to a sunset at the top. Chapter 1 is unchanged.
- **Five games** (`shared/sim/games.js`, run by the server like every puzzle):
  - **The Lake Race:** two laps of 7 gates around the meadow, starting together from a ring with a countdown, with your next gate lit.
  - **The Snow Hares:** 6 glowing hares that run from whoever is closest, caught by touch, all within 80 seconds.
  - **The Wind Spirit:** it flies to its next stone when one of you comes near, freezes when you close in together, and is caught when you both reach it.
  - **The Avalanche Run:** a race up the chute.
  - **The Last Run:** the spirit's final, faster chase through the ruins.
  A panel shows the countdown, gates, the partner's progress and the time, and the result is announced. Unit tests cover the gate order, timeouts, fleeing and catching, and the cornering rule. In two browsers, scripted players finished the race and caught 5 of 6 hares in 28 seconds.

- **Seven puzzles**, each needing both players. The ground itself bars the way on until it is solved:
  - **Frozen Lake:** the water is too cold to swim. Luna freezes stepping floes to an island and Sol follows on her ice; there her crystal and his engine raise a bridge.
  - **Mill:** Sol's waterwheel raises a bridge over the millrace, which stays up while anyone is on it. A swinging log knocks you off unless Luna slows it.
  - **Ice Caves:** moss only grows in light, so Luna's crystal lets Sol grow a vine up a 5 m wall. An ice door melts only while her crystal and his brazier burn together.
  - **Echo Chamber:** Luna keeps the hidden runes showing while Sol wakes four stones in their order.
  - **Gondola:** Sol's engine (it needs the spirit's key), Luna's brake crystal, and both aboard.
  - **Cliff Path:** Sol's vine up a rock pillar lets Luna reach the anchor, and with Sol's bridge vine a bridge spans the gap.
  - **Sky Stairs:** four floating stones bob too fast to step between until Luna slows them.
- **Rolling snowballs** cross the avalanche run and knock you back to the lantern.
- **Played through.** `tests/unit/peaks-play.test.js` has two scripted players (`shared/sim/bot-peaks.js`) climb the whole chapter with real physics and button presses only. They finish 32 steps in about 7.5 minutes of game time; people who explore, talk and fail will take far longer. The run found and fixed real level faults:
  - the first lantern could never light;
  - the lake's water did not cover its whole hollow, and the lake bridge stopped short of the shore;
  - the cliff vine's root sat on the crumbling lip of the gap;
  - the sky stones were too far apart to jump between, and the last one was too close to the cliff face.
- Unit tests cover every puzzle's rules (`tests/unit/peaks-puzzles.test.js`), 145 in all.

- **Story and voices.**
  - 14 short exchanges between Luna and Sol, one at each stop, plus the intro and ending narration.
  - 8 hidden memories, each read aloud when found.
  - 48 new lines recorded locally with Kokoro, like Chapter 1's. The speech recogniser understood all 48.
  - Chapter 2's story lines are in their own pack, so neither chapter downloads the other's. Its scene lines are named by chapter, and Chapter 1's 468 recordings are unchanged.
- **Ice caves** have a rock roof and glowing crystals.
- **Two side games, just for fun:**
  - **The Snowfield Dash:** a race around the trailhead.
  - **The Glow Moths:** catch 8 moths by the summit bell.
  
  Each starts only when you both stand in its ring, and neither is needed to go on.

Not yet: nobody has played Chapter 2 for real. Its length, difficulty and hints need real players, as Chapter 1's did. No screenshots of every stop have been kept in docs/screenshots.

## Sixth pass: four powers that look and feel different (5 December 2026, Claude)

Reported: Greenheart and Kindle (and Luna's two) looked the same, with one glow and no hint of what each was for. Cause: every cast played the same `spell` gesture with one burst in the character's colour. Now each power has its own gesture, colour, particles and HUD line:

| Power | What it does | Gesture | Look |
|---|---|---|---|
| Frostlight (Luna, Q) | Freezes water and lights crystals | Two-handed cast | Fast icy specks that fall |
| Stillness (Luna, R) | Reveals hidden runes and slows moving things | Raised palm, held | Slow lilac rings that hang in the air |
| Greenheart (Sol, Q) | Grows roots, vines and giant mushrooms | Crouch, then sweep both hands up | Green sparks spiralling upwards |
| Kindle (Sol, R) | Wakes old engines and standing stones | Wind-up and punch | Orange embers and a bright flash |

The sparks travel along an arc from the hands to the target, the character's rim light takes the power's colour for a moment, and the HUD shows what each power does under its name. Using a power with nothing in reach says what it is for (three times per power). Checked by screenshots in the browser; 125 unit tests pass. Also fixed: a `//` comment inside a shader line had hidden the sparks' size and colour, which drew them as large flat squares.

**Full screen and voice chat in one press.** A small bar in the top-right corner on the menus, in the lobby, when paused and in the HUD while playing: Full screen (O, Esc to leave) and Voice on/off (V). V used to only mute, and turning voice chat on meant finding it in the pause menu; muting is still there. Both checked with two browsers: O enters full screen, Esc leaves, V brings both players to "live" and turns it off again.

**Settings use the whole screen.** On screens 1100 px and wider the settings sit in two columns instead of one narrow strip, with the quality buttons beside their label. The narrow layout is unchanged.

**Music for dancing.** Dancing together used to keep the forest music playing. It now cross-fades to an original salsa loop (son clave, congas, bass tumbao, piano montuno, then a marimba and a flute tune) composed in code by `scripts/compose-dance-music.py`, with no samples and no third-party material. The loop is exactly two passes of the motion-captured dance (17.9 s, 12 bars at 161 bpm) and starts from the dance's own clock, so the steps stay on the beat for both players, including someone who arrives mid-dance. When the dance ends the forest music returns. The partner test checks both: the music is within 0.12 s of the steps on both screens, and it changes back afterwards. The mix was balanced by measurement (spectrum and per-instrument energy), not by ear, so it is worth a listen.

**Never trapped inside something that grows or freezes.** Reported: a player stuck inside a mushroom in the grove. When a bud grew or the geyser froze where someone stood, the new solid shape appeared around them, and the movement controller cannot leave a shape it starts inside. Now each character checks every tick whether its body overlaps anything solid. If it does, it moves to the nearest free spot: straight up first, so a swimmer lands on new ice and a low cap lifts you, then outward in widening rings. It runs the same on the server and both screens. Unit tests place a player where the low cap and the geyser's ice pillar appear, and a swimmer where a floe forms; all three were trapped before and are clear now.

**The grove says what to do next.** Objectives can now list steps per character. The hint and the goal marker follow the first unfinished step, judged by what is switched on and how high the player has climbed. In the grove, Sol is led from the low bud, to Luna's ice pillar (with "ask Luna to freeze the geyser" while it is not frozen), to the bud on the high stone, then to the root at the top. Luna is told to keep the geyser frozen. Checked with the scripted players in two browsers. The other puzzles keep their single hint and can use the same steps if players get lost there.

**Quick wins from the 5 December check.**
- *Smaller download.* `npm run build` now also writes Brotli and gzip copies of the code (`scripts/precompress.mjs`), and the server sends them to browsers that accept them: 7.4 MB of code becomes 2.1 MB, and the physics engine drops from 4.3 MB to 1.2 MB.
- *Correct CORS.* The server no longer answers every request with `Access-Control-Allow-Origin: *` plus credentials. Only an allowed page's own origin is echoed back. Checked: a foreign origin gets no header.
- *Older PCs.* A new Very Low preset, which software rendering now starts on. While the preset is still the game's own choice, play that stays below 80% of the frame-rate target for 6 seconds steps it down one level, at most every 12 seconds, with a message. Picking a preset in Settings turns this off. Checked with the CPU slowed 8×: High, Medium, Low, then Very Low.
- *Phone layout.* The pause menu's voice and full-screen buttons are now part of its menu instead of covering the voice chat text. Off-screen markers keep clear of the corner buttons. In the uncommitted touch work, subtitles fit between the stick and the action buttons, and the messages and pause buttons share the status row.
- *Full screen on iPhone.* Safari on iPhone does not let a page go full screen, so the corner button there explains Add to Home Screen instead, and the page now asks iOS to open from the Home Screen without browser bars.
- *Cleanups.* No more Colyseus `defineTypes()` deprecation warning (same `type()` annotations, same wire format), and the deploy file paths above are corrected.

## Fifth pass: voices, dialogue and voice chat (4 December 2026, Claude)

**Voices.** 468 original lines (about 10.6 minutes, 4.7 MB) spoken by two voices blended from Kokoro-82M's stock English voices and reshaped: Luna at about 250 Hz, Sol at about 180 Hz. The generator steers the model's own melody, length and loudness per mood, makes the vocal tract smaller without changing timing, and builds laughs, giggles, gasps and shouts from syllables. Kokoro runs only on the developer's computer, from `.asset-cache`, with the weights pinned and checked.

**Who speaks when.** `shared/dialogue/host.js` runs on the server, so both players hear the same line at the same moment. There is one floor: higher priority cuts in, equals queue briefly, chatter gives way. Triggers have rest periods, and takes come from a shuffled bag, so none repeats until all have been used. It covers movement, powers, puzzles, discoveries, hints after 100 seconds without progress, partner requests and everything done together, zone remarks, and chats while sitting, holding hands or idling. Jump and landing sounds are chosen on each client, because they have to come with the movement. In a scripted chapter run: 69 lines, talking 42% of the time.

**In the game.** Positional sound from the speaker's mouth with distance attenuation, a stone echo in the cave, and music and forest lowered under speech. Mouth shapes come from the exact length the model gave each sound. Moods drive the face, and heads nod along. The opening and ending are narrated by Luna and Sol about each other. Subtitles, voice volume, mute, and how much they talk are under Settings, Sound. With voices muted, faces and subtitles still run.

**Voice chat.** WebRTC, directly between the two browsers. The microphone is requested only when a player presses the button, sound flows only after both have done so, V mutes, and leaving stops the microphone. The server passes on the handshake and keeps nothing; there is no recording code. Real speech moves the characters' mouths.

Not verified: **nobody has listened to the voices.** They were checked by a speech recogniser (443 of 445 spoken lines understood; the two misses are the shouts "Weeee!" and "Whoaaaa!"), by measured pitch, loudness and rhythm, and by the sound reaching the browser's audio output. Tone and charm need human ears, and `voices.json` is the place to adjust them. Voice chat was tested between two browser processes on one computer with a fake microphone, not across two networks. Strict networks need a TURN server (`ICE_SERVERS`), which this project does not provide.

### Fix: accepted interactions that never started

Reported: some interactions did nothing after being accepted. Cause: the walk to the marks treated movement input as "changed my mind", so a player still holding a movement key when the request was accepted cancelled it. In a sweep across the level, accepted with a key held, that happened about 95% of the time. Hand-holding has no walk-in, which is why it always worked. Now only a fresh push cancels, and jumping or X still stops at once. Two rarer causes are fixed too: marks placed past the invisible valley edge, and marks checked with a body slightly thinner than the real one. In the same sweep every accepted moment now starts (113 of 113, with or without keys held); places with no room are greyed out in the menu with the reason.

## Fourth pass: partner interactions (4 December 2026, Claude)

Press F near the other player for a radial menu. They accept with F or decline with X. Nothing starts without a yes.

| Interaction | How it works |
|---|---|
| Hold hands | One leads, the other walks at their side on their own collider, falls in behind at narrow places, jumps along and turns with them. Whoever starts walking while the other stands takes the lead. Hands are joined by IK and swing with the timing of a recorded couple |
| Hug, kiss (a peck on the cheek), high five, celebrate | Both walk to marks on level, empty ground, then play two halves of one motion on one clock |
| Dance | A nine-second salsa loop retargeted from two motion-captured dancers, including their paths |
| Sit together | Side by side, leaning in, hands joined |
| Piggyback, carry | The carrier is slower and needs headroom. The passenger is seated on the carrier's moving body, with both pairs of hands placed by IK, and is set down on free ground |
| Help climb | A boost from below or a hand from above, onto real ledges between 0.9 and 2.5 m. That is no higher than a jump with a ledge grab already reaches, and the whole path is checked against walls and invisible barriers |
| Catch | Brace with open arms; the partner jumps down and is guided into them |

Luna's hat comes off whenever heads get close: onto her back, the ground, or Sol's head or back.

**Rules.** `shared/sim/partner.js` is one pure module run by the server and both clients, so a hand-holding leader predicts both bodies. `partner-host.js` (server) owns requests and endings: expiry after 12 seconds, a pause after a no, walking away, jumping or moving to stop, deep water, respawns, cut scenes, disconnects. Passengers are drawn from the same delayed snapshots as their carrier.

**Animation sources.** KayKit and the Carnegie Mellon motion capture database (takes 22_08, 60_01, 61_01; free for all uses). The other pairs are authored with IK in `scripts/lib/pair-clips.mjs`. Mixamo needs an Adobe login and was not used. Blender is not installed and was not needed. Quaternius has no paired clips for this skeleton.

**Older faults found on the way.** After any pause in the server's clock, such as a partner reconnecting, the other player moved in visible steps from then on. Reloading after a dropped connection showed the invite screen instead of resuming. Both fixed.

Measured on Ultra at 1600 × 900 in two live browsers: 60 FPS at the display limit with and without an interaction, 0.6 ms of game code per frame in each case.

## Third pass: characters, animation and movement (4 December 2026, Claude)

**Characters.** Luna and Sol are new, built by `scripts/lib/travellers.mjs` from KayKit Adventurers parts (CC0): recoloured, painted faces and beard removed, narrower hat, cape emblems, and extra bones for cape, hair, hat and leaves. Each is two draw calls and about 0.17 MB; the old ones were 8.3 MB.

**Faces.** Eyes, brows, mouth and cheeks are drawn by one shader on patches that follow the head. Nine moods, blinking, small eye movements, and looking at the partner, a spell's target or the lobby camera.

**Animation.** `AnimationMixer` was replaced. Gaits blend by speed on a shared stride phase, transitions are inertial, and gestures play on the upper body while walking. Feet are pinned to where they land, follow slopes and steps, and the hips drop so the lower leg can reach. Clips move only the hips, so there is no root motion to drift. Swimming, climbing, wading, dancing, the high five and the spell are authored in `scripts/lib/author-clips.mjs`, because no pack has them for this skeleton. In a high five the two face each other and their hands meet.

**Cloth and hair.** Damped springs with body colliders, in the manner of VRM spring bones, stable from 30 to 120 FPS.

| Movement fault, measured | Cause | Now |
|---|---|---|
| Stairs doubled your speed (8.5 to 12 m/s at a 5.4 m/s run) | Each step teleported the player 0.46 m forward | Capsule sweeps up, across and down by one tick's travel. Speed stays constant, and the view glides over edges |
| Walking from flat ground onto a 30 degree ramp could stop you dead | Slope sliding was read as a wall hit, every tick | Only walls take speed away, and travel follows the slope. Everything up to 41 degrees tested works; 54 does not |
| Ponds could not be left without jumping | Banks are 54 degrees | Swimming against a bank with flat ground in reach hauls you out. Hazard rivers are excluded |
| Reaching a high ledge in mid-air teleported up to 0.8 m | Same step code | A held jump gets a boost over the lip |

Also new: sprint builds up, hills cost a little speed, and a held jump hangs briefly at the top. Reference reading: Rapier's character controller guide for offset, autostep and snapping. ecctrl and three-vrm informed the approach, but no code from them is used.

Considered and not used: Gobkit (CC0, blocky, 7 clips), the Quaternius platformer character (a mascot), Quaternius Fantasy Races (not CC0), kenney.nl (refuses scripts), Mixamo and Sketchfab (need an account).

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
| `npm test` | 125 of 125 passed |
| `npm run test:e2e` | 17 of 17 passed in 11.2 minutes, in separate browser processes: the full chapter, every partner interaction through the real menu (including accepting with a key held, a lost connection and a reload), spoken dialogue on both screens, and voice chat |
| `npm run build` | Succeeds; assets validated first |

## Performance measured

**Third pass, new characters against the previous build.** Lobby with both characters on screen, 1920 × 1080, builds taking turns while other applications were using the GPU, so compare the columns and not the absolute numbers:

| Preset | Before | Now | Draw calls | Character and game code per frame |
|---|---|---|---|---|
| High | 13.3 ms | 13.0 ms | 417 to 398 | 0.19 to 0.20 ms |
| Ultra | 24.9 ms | 25.3 ms | 441 to 422 | 0.20 to 0.24 ms |

In a live two-browser game on Ultra at 1600 × 900, on the same busy machine: 57 FPS, p95 16.8 ms. The quiet-machine figures below are from the second pass and were not repeated.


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

78 shipped files, 45 MB, all CC0 except the Apache-2.0 texture transcoder and the Carnegie Mellon motion capture. Details in `ASSET_MANIFEST.json`.

Differences from the brief:

- **Some motion is authored in code,** see the third pass. There is no pulling animation, and nothing in the chapter is pulled.
- **Kenney sounds come from his OpenGameArt uploads.** kenney.nl answers scripts with 403, including for `robots.txt`, so the pipeline does not use it.
- Puzzle mechanisms, crystals, giant mushrooms, vines and block masonry are modelled in code with downloaded textures.

## Known problems and gaps

- **No two people have played it yet.** Scripted players take about four minutes because they never explore, talk or fail. The 15 to 30 minute target is an estimate, and puzzle clarity needs real players.
- Characters have fists without fingers, and the two players can overlap when standing in the same spot; they do not push each other.
- Sound levels and mix, apart from the voices, were checked by file (all 57 decode and are audible), not by ear.
- Controller support follows the standard mapping but was not tried on a physical controller.
- Not played through in real Safari or Firefox, or between two networks.
- Running the game in two tabs of one window pauses the hidden one. This is browser behaviour.
- Rain, fog, snow, sunset and night exist in the atmosphere system but Chapter 1 uses only clear morning, afternoon and golden hour, and the others were not reviewed visually.
- Not implemented from the wish list: screen-space reflections, depth of field, volumetric fog, cascaded shadows, boats, texture-quality scaling (the preset field has no effect), streaming of distant decoration, switching chapters in one session, local split screen.
- `Dockerfile`, `deploy/docker-compose.yml` and `deploy/nginx.conf` were written but never run, because the Docker daemon was off. `scripts/convert-models.py` was never run, because Blender is not installed and no current asset needs it.
- Ambient occlusion also darkens what lies under transparent water, because it only sees solid depth.
- Facing direction uses trigonometry, so it can differ in the last digit between browser engines. Reconciliation absorbs it.
- Level edits while a room is running need a server restart; rooms do not survive one, saves do.

## Manual actions

None are required to play. Optional: install Blender for FBX conversion, start Docker to try the container.

## Next

1. Watch two people play and fix what confuses them.
2. Play once over the internet through HTTPS.
3. Make the room and `ChapterWorld` read the chapter id, then start Chapter 2.
