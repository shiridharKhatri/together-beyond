# Architecture

## One simulation, run twice

`shared/sim/adventure.js` advances the whole game one 60 Hz tick at a time. The server owns the real one. Each client runs `stepCharacter` on its own character immediately and reconciles.

Prediction is exact because nothing depends on arrival time:

- Every input carries a sequence number and the tick it was simulated at. The server steps that player *at that tick* (within ±20), so moving platforms are in the same place for both.
- Movers, doors and water levels are closed-form: `phase = phase0 + rate × (tick − tick0)`. Only a change of direction or speed is sent over the network.
- Inputs are quantised before the client uses them (`quantize`), so both sides see identical numbers.
- Terrain uses integer-hash noise and plain arithmetic, so Node, Chrome and Safari build the same ground.

A player may burst a few queued inputs but averages one step per tick, so sending faster does not move faster. The partner is drawn about 110 ms in the past, and relative to the platform they stand on.

## Characters

`CharacterView` takes a simulated state and never changes it. `CharacterAnimator` turns it into a pose, in this order: base pose (gait blend, air, water or climbing), masked gesture, inertial transition, balance and gaze, planted feet, hands, then cape and hair. `PoseLibrary` holds every clip as evenly spaced poses. `LimbIK` and `SpringBones` know nothing about the game. `FaceRig` owns the face shader and moods.

To add a motion, add a pose function to `scripts/lib/author-clips.mjs` (or a clip name to `CLIPS` in `travellers.mjs`), run `npm run assets`, and list it under `ACTIONS` in `CharacterAnimator.js`.

## Two people at once

A `pair` is plain data: kind, phase, who asked, who leads, when it started, and one or two points in the world. `shared/sim/partner.js` turns it into movement and is pure, so the server and both clients agree. `partner-host.js` decides when it begins and ends. `PairDirector` picks which half of which clip each body shows, seats passengers, and joins hands after both skeletons are posed. To add a moment: an entry in `shared/constants/partner.js`, its marks in `mark()`, two clips in `scripts/lib/pair-clips.mjs`, and an icon in `PartnerMenu.jsx`.

## Dialogue

`shared/dialogue/lines.js` is the script: lines per trigger and character, chats, and the rules for priority and rest. `scripts/generate-voices.mjs` records it into `client/public/assets/audio/voice/*.pack` with an index (offset, length, mouth movement), and writes `shared/dialogue/timing.js` so the server can take turns. `DialogueHost` listens to the simulation's own events and emits `voice` events; `Dialogue` (client) gives each one a mouth, a mood, a place and a subtitle; `VoicePlayer` does the sound. To react to something new: add a trigger to `LINES` and `RULES`, call `say()` from `hear()` or `watch()` in the host, and run `npm run voices`.

`VoiceChat` is separate from all of this. The room only relays `MSG.RTC` messages that pass validation.

## Puzzles are data

A level is one versioned JSON file. Entities (`plate`, `lever`, `target`, `mover`, `solid`, `water`, `carryable`, `sequence`, `coop`, …) read each other through conditions such as `"when": "riverOpen"` or `"!curtainIce"`, joined by `logic` nodes. `shared/sim/puzzles.js` evaluates them and has no physics or network dependency. `client/src/gameplay/puzzles/EntityViews.js` draws them and never changes them.

Nothing can be permanently broken: timed abilities can be cast again, carryables return home, levers on the far side leave a permanent route, and "Restart from lantern" resets only what is unsolved.

Coordinates are relative to a zone. `"g0.3"` as a height means 0.3 m above the ground.

## Adding a chapter

1. Add `shared/level-data/<id>.v1.json` and give its entry in `level-data/index.js` a `data` field.
2. List its assets in `CHAPTER_ASSETS` in `ChapterWorld.js`.
3. Add view styles to `EntityViews` for any new look. Add an entity type to `PuzzleSystem` only for a new *rule*.
4. Write its steps in a bot script like `shared/sim/bot.js`, so tests prove it can be finished.

The room and the `ChapterWorld` build are currently hard-wired to `forgotten-forest`; step 2 is where that choice should become the room's `chapter`.

## Assets

`scripts/asset-sources.mjs` lists every remote source. `download` resolves it through the site's own public flow, checks the licence text, size, file signature and checksum where offered, and caches. `prepare` assembles kits and the two characters and makes LODs. `optimize` writes Meshopt geometry and KTX2 textures. `manifest` records provenance. `validate` runs before every build.

## Testing hooks

With `TB_TEST_HOOKS=1`, and never when `NODE_ENV=production`, a client can ask its room to start at a given lantern.
