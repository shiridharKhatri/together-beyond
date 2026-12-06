# Chapter 2: The Frozen Peaks

From a frozen lake at the foot of a mountain, up through pine woods and ice caves, along cliffs in the wind, to ruins
floating above the clouds at sunset. About three times the length of Chapter 1, with three new kinds of play built
for two: races, catching critters, and chasing a runaway spirit. Every puzzle still needs both players.

## Route

The valley runs 1,200 m (z from +600 to -600) and climbs from about 10 m to 170 m. Fourteen stops, each a puzzle or
a game, with a checkpoint lantern between them.

| # | Zone | What happens | Kind |
|---|---|---|---|
| 1 | Trailhead | Opening scene. Snow falling, a sled and a cabin. Learn to slide on ice. | arrival |
| 2 | Frozen Lake | Luna freezes stepping floes across open water while Sol kindles buoy lanterns to show the safe line. | puzzle |
| 3 | Lake Race | Two laps of ice rings round the lake. Both must finish; the faster one gets the cheer. | **race** |
| 4 | Pine Hollow | Six glowing snow hares scatter through the trees. Catch them all together before the bell; they flee whoever is closest, so one of you herds and the other catches. | **critters** |
| 5 | Woodcutter's Mill | Sol wakes the waterwheel engine, Luna slows the saw so it can be crossed; carry the hearthstone to the stove to open the shed. | puzzle |
| 6 | Ice Caves | Dark tunnels lit only by Luna's crystals; Sol grows glowing moss to mark the way back. Icicles fall unless slowed. | puzzle |
| 7 | Echo Chamber | The rune order shows on the walls only while Stillness is held; Sol wakes the stones in that order. | puzzle |
| 8 | Wind Spirit | A runaway wind spirit steals the gondola key and flees up the slope. Chase it; it rests at stones, and only both of you together can corner it. | **chase** |
| 9 | Gondola | Ride the gondola: one powers the engine, one keeps the cable frozen still. Scenic crossing. | puzzle |
| 10 | Cliff Path | Narrow ledges and a swinging bridge Luna must slow while Sol grows anchors. | puzzle |
| 11 | Avalanche Run | Rolling snowballs down a chute; race to the top together between them. | **race** |
| 12 | Sky Stairs | Floating stones that drift; freeze the waterfall into steps, kindle the lift stones. | puzzle |
| 13 | Spirit's Last Run | The wind spirit's final dash across the sky ruins, chased by both. | **chase** |
| 14 | Sunset Bell | Ring the great bell together (hold together), ending scene. | finale |

Eight hidden memories and a few side games (a snowball target range at the trailhead, a sled run by the mill)
for those who look around.

## New mechanics

- **Race** (`race` entity): a start ring both players step into, a countdown, ordered gates, a finish. Server
  authoritative. Shows a timer and gate count; announces who won. Done when both finish within the time.
- **Critters** (`critter` entities in a `herd`): each wanders on a seeded path, flees the nearest player within a few
  metres and is caught by touching it. Positions live in the shared state, so both screens agree. Done when the herd
  is caught before the timer ends; it resets if the time runs out.
- **Spirit chase** (`spirit` entity): runs along waypoints when a player gets near, rests at each stone, and is only
  caught when both players are within reach at once. Done when caught at its last stone.

All three are added to `shared/sim` (so the server, client prediction and tests share them) with views and HUD in
the client, and a scripted route in `shared/sim/bot.js` so the whole chapter can be played end to end in tests.

## Look

Snow on the ground and on rock tops (the terrain shader blends to snow by height and slope), frosted pines, ice
in place of grass, falling snow, cold blue mornings that warm to a gold sunset at the top. Built from the assets the
project already ships; no downloads needed.

## Built so far (6 December 2026)

Stages 1 to 4 are done, and the chapter can be finished. Stage 5's scripted route and tests are done; the story scenes and voiced lines are not. Changes from the plan: the woodcutter's mill became a millrace crossing, the gondola has a brake crystal instead of a frozen cable, and the side games (snowball range, sled run) and hidden memories are not built.

## Stages

1. Rooms and saves pick a chapter; the menu offers Chapter 2.
2. Terrain, snow look and the route with all zones and checkpoints, walkable end to end.
3. The puzzles at stops 2, 5, 6, 7, 9, 10, 12 and 14.
4. Race, critters and spirit chase, then stops 3, 4, 8, 11 and 13.
5. Story scenes, about 120 new voiced lines, memories, side games, bot route, tests, and screenshots.

Each stage is tested and committed on its own.
