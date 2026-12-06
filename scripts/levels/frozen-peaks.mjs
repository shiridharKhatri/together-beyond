// Builds shared/level-data/frozen-peaks.v1.json, Chapter 2. Run: node scripts/levels/frozen-peaks.mjs
// The chapter is authored here rather than by hand because it is long: one valley of about 1,000 m that climbs from
// a frozen lake to ruins above the clouds, with a stop every 60 to 80 m. Positions inside a zone are relative to the
// zone's origin; "g" heights snap to the ground ("g1.2" = 1.2 m above it), exactly as in Chapter 1.
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(import.meta.dirname, '../../shared/level-data/frozen-peaks.v1.json');

// [z, valley centre x, floor y, half width]. Walking slopes stay under about 16 degrees; the two big climbs
// (the chasm and the sky stairs) are taken by gondola and floating stones instead.
const valley = [
  [500, 0, 6, 24], [446, 0, 6, 24], [428, 0, 6, 34], [356, 0, 6, 34], [342, 0, 6.5, 22], [300, 6, 8, 22],
  [295, 6, 8.5, 8], [287, 4, 9.5, 8], [278, -2, 11, 24], [262, -6, 13, 26], [232, -6, 14, 26], [226, -2, 15, 8],
  [218, 0, 16, 8], [210, 6, 17.5, 18], [172, 6, 19, 18],
  [160, 0, 22, 12], [150, 0, 24, 10], [104, 0, 26, 10], [94, -6, 27, 18], [57, -6, 28, 18], [55.5, -6, 28.1, 3.5], [50.5, -5, 28.5, 3.5], [48, -3, 28.7, 14], [44, 0, 29, 14],
  [-26, 0, 44, 14], [-34, 4, 44, 16], [-46, 4, 44, 16], [-86, 4, 60, 16], [-98, -6, 60, 8], [-150, -6, 64, 8],
  [-160, 0, 64, 12], [-234, 0, 84, 10], [-244, 0, 84, 18], [-294.2, 0, 84, 18], [-295.4, 0, 100, 24], [-378, 0, 100, 24],
  [-383, 0, 100.5, 8], [-389, 0, 101, 8], [-396, 0, 102, 26], [-500, 0, 102, 26],
];

const zones = [
  ['trailhead', [0, 6, 452]], ['lake', [0, 6, 392]], ['meadow', [6, 8, 318]], ['hollow', [-6, 13, 250]],
  ['mill', [6, 18, 188]], ['caves', [0, 25, 128]], ['echo', [-6, 27, 74]], ['slope', [0, 36, 10]],
  ['gondola', [4, 44, -40]], ['cliff', [-6, 61, -124]], ['chute', [0, 74, -196]], ['stairs', [0, 84, -272]],
  ['ruins', [0, 100, -340]], ['summit', [0, 102, -420]],
].map(([id, origin]) => ({ id, origin }));

// The two gaps the route crosses by other means; falling in returns you to the last lantern.
const features = [
  { type: 'pit', x: 0, z: 392, hx: 40, hz: 14, y: 1.6, edge: 3, noise: 0.4 }, // the lake bed, wall to wall
  { type: 'disc', x: 0, z: 392, r: 4.5, y: 6.4, falloff: 1.6 }, // the island in the middle
  { type: 'river', x: 6, z: 182, halfWidth: 4.5, bank: 1.4, bed: 13, wobble: 1.5 }, // the millrace
  { type: 'pit', x: 4, z: -66, hx: 40, hz: 16, y: 12, edge: 2.2, rough: 0.8, noise: 2 }, // the chasm under the gondola
  { type: 'pit', x: -6, z: -124, hx: 30, hz: 5, y: 30, edge: 1.6, rough: 0.6, noise: 1.5 }, // the cliff gap
  { type: 'disc', x: 0, z: -420, r: 9, y: 102.4, falloff: 4 }, // level ground for the bell
];

const entities = [], objectives = [], statics = [], trails = [], barriers = [], blocks = [];
const add = (e) => { entities.push(e); return e; };
const both = (text) => ({ luna: text, sol: text });
const lap = (gates, n) => Array.from({ length: n }, () => gates).flat();

// ---------------------------------------------------------------- the games
// A snowdrift fills each narrow pass until the game before it is won, so nobody can walk round a game.
const drift = (id, zone, pos, half, until) => add({ id, type: 'solid', style: 'snowbank', zone, pos, half, when: `!${until}`, surface: 'snow' });

add({ id: 'meadowRace', type: 'race', zone: 'meadow', pos: [0, 'g', 16], radius: 3.2, time: 75, requires: ['cp1'], solves: 'The Lake Race',
  gates: lap([[-12, 'g', 8], [-14, 'g', -6], [-4, 'g', -14], [10, 'g', -10], [14, 'g', 4], [6, 'g', 14], [0, 'g', 16, 3.2]], 2) });
drift('meadowDrift', 'meadow', [-2, 'g1.6', -27], [11, 3, 1.4], 'meadowRace');

const hares = [[-12, 10], [10, 12], [-14, -8], [12, -6], [0, -14], [2, 4]];
add({ id: 'hollowHares', type: 'herd', zone: 'hollow', pos: [0, 'g', 0], half: [17, 15], time: 80, requires: ['cp2'], solves: 'The Snow Hares' });
hares.forEach(([x, z], i) => add({ id: `hare${i}`, type: 'critter', herd: 'hollowHares', zone: 'hollow', pos: [x, 'g', z] }));
drift('hollowDrift', 'hollow', [4, 'g1.6', -28], [11, 3, 1.4], 'hollowHares');

add({ id: 'slopeSpirit', type: 'spirit', zone: 'slope', pos: [0, 'g1.4', 30], speed: 8, startle: 6, reach: 2.6, requires: ['cp6'], solves: 'The Wind Spirit',
  points: [[0, 'g1.4', 30], [-6, 'g1.6', 20], [5, 'g1.4', 8], [-5, 'g1.8', -4], [6, 'g1.4', -16], [-2, 'g1.4', -28]], rests: [0, 2, 4, 5] });

add({ id: 'chuteRace', type: 'race', zone: 'chute', pos: [0, 'g', 32], radius: 3.2, time: 32, requires: ['cp9'], solves: 'The Avalanche Run',
  gates: [[-5, 'g', 20], [5, 'g', 6], [-5, 'g', -8], [5, 'g', -22], [0, 'g', -36, 3.4]] });
drift('chuteDrift', 'chute', [0, 'g1.6', -42], [13, 3, 1.4], 'chuteRace');

add({ id: 'ruinsSpirit', type: 'spirit', zone: 'ruins', pos: [0, 'g1.4', 30], speed: 9, startle: 7, reach: 2.6, requires: ['cp11'], solves: 'The Last Run',
  points: [[0, 'g1.4', 30], [-14, 'g1.6', 22], [-16, 'g1.4', 6], [-4, 'g2', -2], [12, 'g1.6', -6], [16, 'g1.4', -20], [4, 'g1.8', -30], [-10, 'g1.4', -36], [0, 'g1.4', -34]], rests: [0, 2, 4, 6, 8] });
drift('ruinsDrift', 'ruins', [0, 'g1.6', -45], [11, 3, 1.4], 'ruinsSpirit');

// ---------------------------------------------------------------- the puzzles
// Each stop needs both: the ground itself (cold water, a river, a wall, a chasm, a gap, a cliff) bars the way on.
const hazard = (id, zone, pos, half, mover) => add({ id, type: 'hazard', zone, pos, half, ...(mover ? { mover } : {}) });

// The Frozen Lake. Too cold to swim. Luna freezes stepping floes to the island and Sol follows on her ice; on the
// island her crystal and his engine together raise a bridge to the far shore.
add({ id: 'lakeWater', type: 'water', zone: 'lake', pos: [0, -0.4, 0], half: [40, 1, 17.2], depth: 4.5, freezable: true, hazard: true, style: 'pond' });
add({ id: 'lakeCrystal', type: 'target', verb: 'crystal', style: 'crystal', zone: 'lake', pos: [-1.6, 'g', 1.2], range: 4 });
add({ id: 'lakeEngine', type: 'target', verb: 'power', style: 'machine', zone: 'lake', pos: [1.8, 'g', -1.2] });
add({ id: 'lakeOpen', type: 'logic', op: 'all', in: ['lakeCrystal', 'lakeEngine'], latch: true, solves: 'The Frozen Lake' });
add({ id: 'lakeBridge', type: 'mover', style: 'bridge', zone: 'lake', pos: [0, 0.05, -10.5], a: [0, -4, -10.5], b: [0, 0.05, -10.5], half: [1.6, 0.2, 7.2], duration: 3, when: 'lakeOpen', surface: 'wood' });

// The Mill. Sol's waterwheel raises a bridge over the freezing millrace (it stays up while anyone is on it); a log
// swings across it too fast to dodge, until Luna slows it.
add({ id: 'millRace', type: 'water', zone: 'mill', pos: [0, -0.9, -6], half: [40, 1, 4.6], depth: 4.5, flow: [1.4, 0], hazard: true, style: 'river' });
add({ id: 'millWheel', type: 'target', verb: 'power', style: 'machine', zone: 'mill', pos: [-4.5, 'g', 3], duration: 25, requires: ['cp3'] });
add({ id: 'millBridge', type: 'mover', style: 'bridge', zone: 'mill', pos: [0, 0.85, -6], a: [0, -5, -6], b: [0, 0.85, -6], half: [1.5, 0.2, 5.8], duration: 2.5, when: 'millDown', surface: 'wood' });
add({ id: 'millOnBridge', type: 'occupancy', zone: 'mill', pos: [0, 0.85, -6], mover: 'millBridge', offset: [0, 1, 0], half: [1.8, 1.8, 6], count: 1 });
add({ id: 'millDown', type: 'logic', op: 'any', in: ['millWheel', 'millOnBridge'] });
add({ id: 'millLog', type: 'mover', style: 'log', mode: 'oscillate', zone: 'mill', a: [-7, 1.6, -6], b: [7, 1.6, -6], half: [0.45, 0.45, 1.4], period: 1.4, dwell: 0.15, slow: 'millSlow', slowFactor: 5 });
hazard('millLogHit', 'mill', [0, 1.6, -6], [0.75, 1.1, 1.6], 'millLog');
add({ id: 'millSlow', type: 'target', verb: 'slow', style: 'slow', mover: 'millLog', offset: [0, 0.8, 0], zone: 'mill', pos: [0, 1.6, -6], duration: 14, range: 10, requires: ['cp3'] });

// The Ice Caves. Moss only grows in light: Luna's crystal lets Sol grow a vine up a wall. Further on an ice door melts
// only while her crystal and his brazier burn at the same time.
blocks.push({ zone: 'caves', pos: [0, 'g2.6', 8], half: [12, 2.6, 1.6], yaw: 0, tex: 'cliff' });
add({ id: 'caveCrystalA', type: 'target', verb: 'crystal', style: 'crystal', zone: 'caves', pos: [-3.5, 'g', 12.5], duration: 16, range: 5, requires: ['cp4'] });
add({ id: 'caveMoss', type: 'target', verb: 'grow', style: 'sprout', zone: 'caves', pos: [2, 'g', 11.8], requires: ['caveCrystalA'] });
add({ id: 'caveClimb', type: 'climb', style: 'vineWall', zone: 'caves', pos: [0, 'g2.6', 10], half: [1.3, 2.9, 0.6], normal: [0, 1], when: 'caveMoss' });
add({ id: 'caveBrazier', type: 'target', verb: 'power', style: 'machine', zone: 'caves', pos: [3.5, 'g', -5], duration: 12, requires: ['cp4'] });
add({ id: 'caveCrystalB', type: 'target', verb: 'crystal', style: 'crystal', zone: 'caves', pos: [-3.5, 'g', -5], duration: 12, range: 5, requires: ['cp4'] });
add({ id: 'caveThaw', type: 'logic', op: 'all', in: ['caveBrazier', 'caveCrystalB'], solves: 'Light and Heat', requires: ['cp4'] });
add({ id: 'caveDoor', type: 'solid', style: 'iceSheet', zone: 'caves', pos: [0, 'g3.6', -10], half: [12, 3.6, 0.5], when: '!caveThaw', surface: 'ice' });

// The Echo Chamber. Luna keeps the hidden runes showing; Sol wakes the four stones in the order they show.
add({ id: 'echoWall', type: 'reveal', verb: 'reveal', style: 'runeWall', zone: 'echo', pos: [-12, 'g1.6', 2], duration: 16, retireWhen: 'echoSeq', range: 6.5, requires: ['cp5'] });
const glyphs = [['echoMoon', 'moon', [8, 'g', 10]], ['echoSun', 'sun', [10, 'g', -4]], ['echoLeaf', 'leaf', [-4, 'g', -10]], ['echoWave', 'wave', [2, 'g', 4]]];
for (const [id, glyph, pos] of glyphs) add({ id, type: 'obelisk', verb: 'power', glyph, zone: 'echo', pos, requires: ['echoWall'], retireWhen: 'echoSeq', range: 3.5 });
add({ id: 'echoSeq', type: 'sequence', zone: 'echo', pos: [-12, 'g1.6', 2], length: 4, obelisks: glyphs.map((g) => g[0]), solves: 'The Echo Chamber' });
add({ id: 'echoGate', type: 'mover', style: 'gateBig', zone: 'echo', pos: [0, 'g2.6', -21], a: [0, 'g2.6', -21], b: [0, 'g-2.7', -21], half: [4, 2.6, 0.4], duration: 2.5, when: 'echoSeq' });
barriers.push({ zone: 'echo', pos: [0, 12, -21], half: [20, 7, 0.6] });

// The Gondola. Sol wakes the engine with the spirit's key, Luna releases the brake; it crosses only with both aboard.
add({ id: 'gondola', type: 'mover', style: 'lift', zone: 'gondola', pos: [0, 0, -6], a: [0, 0, -6], b: [0, 16.05, -47], half: [2.4, 0.2, 2.4], duration: 12, when: 'gondolaGo' });
add({ id: 'gondolaAboard', type: 'occupancy', zone: 'gondola', pos: [0, 0, -6], mover: 'gondola', offset: [0, 1, 0], half: [2.6, 1.8, 2.6], count: 2 });
add({ id: 'gondolaEngine', type: 'target', verb: 'power', style: 'machine', zone: 'gondola', pos: [-4, 'g', -1.5], duration: 20, requires: ['slopeSpirit'] });
add({ id: 'gondolaBrake', type: 'target', verb: 'crystal', style: 'crystal', zone: 'gondola', pos: [4, 'g', -1.5], duration: 20, range: 4.5, requires: ['cp7'] });
add({ id: 'gondolaGo', type: 'logic', op: 'all', in: ['gondolaAboard', 'gondolaEngine', 'gondolaBrake'], latch: true, solves: 'The Gondola' });
hazard('chasmFall', 'gondola', [0, -24, -26], [60, 8, 20]);

// The Cliff Path. Sol grows a vine up the rock; Luna climbs it and freezes the anchor on top; with Sol's bridge vine
// the two hold a bridge across the gap.
blocks.push({ zone: 'cliff', pos: [-5.5, 'g3.2', 12], half: [2.2, 3.2, 2.2], yaw: 0, tex: 'cliff' });
add({ id: 'cliffClimbVine', type: 'target', verb: 'grow', style: 'sprout', zone: 'cliff', pos: [-2.4, 'g', 14.6], requires: ['cp8'] });
add({ id: 'cliffClimb', type: 'climb', style: 'vineWall', zone: 'cliff', pos: [-3.1, 'g3.2', 12], half: [0.6, 3.5, 2.0], normal: [1, 0], when: 'cliffClimbVine' });
add({ id: 'cliffAnchor', type: 'target', verb: 'freeze', style: 'iceAnchor', zone: 'cliff', pos: [-6.4, 'g6.5', 11], duration: 16, range: 3.2, requires: ['cp8'] });
add({ id: 'cliffVine', type: 'target', verb: 'grow', style: 'sprout', zone: 'cliff', pos: [2, 'g', 8.2], requires: ['cp8'] });
add({ id: 'cliffOpen', type: 'logic', op: 'all', in: ['cliffAnchor', 'cliffVine'], latch: true, solves: 'The Cliff Path' });
add({ id: 'cliffBridge', type: 'mover', style: 'bridge', zone: 'cliff', pos: [0, 1.05, 0], a: [0, -10, 0], b: [0, 1.05, 0], half: [1.6, 0.2, 6.6], duration: 3, when: 'cliffOpen', surface: 'wood' });
hazard('cliffFall', 'cliff', [0, -26, 0], [40, 6, 6]);

// The Avalanche Run: snowballs roll across the chute during the race and knock you back to the lantern.
[[14, 3.2, 0], [0, 3.6, 0.35], [-14, 2.9, 0.7], [-28, 3.4, 0.15]].forEach(([z, period, phase], i) => {
  add({ id: `ball${i}`, type: 'mover', style: 'snowball', mode: 'oscillate', zone: 'chute', a: [-8, 'g1', z], b: [8, 'g1', z], half: [1, 1, 1], period, dwell: 0.25, phase });
  hazard(`ballHit${i}`, 'chute', [0, 'g1', z], [1.15, 1.2, 1.15], `ball${i}`);
});

// The Sky Stairs. Sol wakes four floating stones; they bob too fast to step between until Luna slows them.
[[-3, -14.6, 0.3, 4.2, 0], [-0.2, -16.8, 3.6, 8, 0.5], [2.6, -19, 7.4, 11.8, 0], [0.4, -21, 11.3, 16.15, 0.5]].forEach(([x, z, lo, hi, phase], i) => {
  add({ id: `skyStone${i}`, type: 'mover', style: 'platform', mode: 'oscillate', zone: 'stairs', a: [x, lo, z], b: [x, hi, z], half: [1.4, 0.25, 1.4], period: 2.6, dwell: 0.4, phase, power: 'stairsKindle', slow: 'stairsSlow', slowFactor: 4 });
});
add({ id: 'stairsKindle', type: 'target', verb: 'power', style: 'machine', zone: 'stairs', pos: [6, 'g', -11], requires: ['cp10'] });
add({ id: 'stairsSlow', type: 'target', verb: 'slow', style: 'slow', mover: 'skyStone1', offset: [0, 1, 0], zone: 'stairs', pos: [-0.2, 3.6, -16.8], duration: 20, range: 14, requires: ['cp10'] });

// ---------------------------------------------------------------- story, memories, caves, side games
const say = (id, zone, pos, radius, lines, o = {}) => add({ id, type: 'story', zone, pos, radius, lines, ...o });
say('peakStart', 'trailhead', [0, 'g', 8], 14, [['sol', 'Snow! Real snow! Luna, it is everywhere.'], ['luna', 'It is in my hat, is where it is.']]);
say('peakLake', 'lake', [0, 'g', 19], 8, [['luna', 'The water is too cold to swim. But I can make it hold us.'], ['sol', 'Ice stepping stones? Wait for me before you jump.']]);
say('peakRematch', 'meadow', [0, 'g', -34], 8, [['sol', 'Rematch at the next flat bit. I was warming up.'], ['luna', 'You were losing. Very warmly.']], { requires: ['meadowRace'] });
say('peakHares', 'hollow', [0, 'g', 16], 10, [['luna', 'Oh! Snow hares. They are glowing.'], ['sol', 'And fast. You go left, I go right?']]);
say('peakMill', 'mill', [0, 'g', 8], 8, [['sol', 'An old waterwheel. I bet I can wake it.'], ['luna', 'And I will deal with that log. It looks like it bites.']]);
say('peakCaves', 'caves', [0, 'g', 20], 8, [['luna', 'It is so dark in here. Stay where I can see you.'], ['sol', 'I am the one who glows, remember? Mostly.']], { both: true });
say('peakEcho', 'echo', [0, 'g', 12], 9, [['luna', 'Listen. The walls repeat everything.'], ['sol', 'The walls repeat everything. Sorry. Could not help it.']]);
say('peakSpirit', 'slope', [0, 'g', 36], 10, [['sol', 'Did that cloud just steal our gondola key?'], ['luna', 'It is a wind spirit. It wants us to play chase.']], { both: true });
say('peakGondola', 'gondola', [0, 'g', 2], 8, [['luna', 'We ride that? Over that?'], ['sol', 'Hold my hand. Or my sleeve. Or the gondola.']]);
say('peakCliff', 'cliff', [0, 'g', 20], 8, [['sol', 'A gap. I will grow us a way across.'], ['luna', 'And I will freeze it in place, so it stays a way.']]);
say('peakChute', 'chute', [0, 'g', 36], 9, [['luna', 'Snowballs. Rolling, enormous snowballs.'], ['sol', 'Race you to the top. Do not get flattened.']]);
say('peakStairs', 'stairs', [0, 'g', 22], 9, [['sol', 'Stairs made of flying rocks. Of course.'], ['luna', 'Slow ones, once I am done with them.']]);
say('peakRuins', 'ruins', [0, 'g', 34], 10, [['luna', 'Ruins above the clouds. Someone lived up here.'], ['sol', 'And our little thief lives here now. Last chase!']]);
say('peakSummit', 'summit', [0, 'g', 12], 9, [['sol', 'There is the bell. Together?'], ['luna', 'Always together.']], { both: true });

// Eight memories, each a little off the path.
[['memPkLake', 'lake', [2.6, 'g1.2', 2.4], 'A pair of skates, one blue, one gold, laced together.'],
  ['memPkMeadow', 'meadow', [-17, 'g1.2', -2], 'A snowman with two scarves, one for each side of the world.'],
  ['memPkHollow', 'hollow', [15, 'g1.2', -12], 'Paw prints and boot prints, walking the same way.'],
  ['memPkMill', 'mill', [-11, 'g1.2', 8], 'A note pinned to the mill door: back soon, both of us.'],
  ['memPkCave', 'caves', [7, 'g1.2', 2], 'Two names scratched into the ice, too faint to read.'],
  ['memPkGondola', 'gondola', [9, 'g1.2', -2], 'A ticket for two, punched twice.'],
  ['memPkStairs', 'stairs', [-9, 'g1.2', -6], 'A kite string tied to a floating stone. The kite is long gone.'],
  ['memPkRuins', 'ruins', [15, 'g1.2', 20], 'A bell rope, worn smooth by many hands.'],
].forEach(([id, zone, pos, text]) => add({ id, type: 'collectible', zone, pos, text }));

// The ice caves get a roof of rock, so they are caves and not just a dark stretch of valley.
for (let z = 22; z >= -24; z -= 11.5) blocks.push({ zone: 'caves', pos: [0, 'g11.5', z], half: [17, 1.6, 6.1], yaw: 0, tex: 'cliff' });
const caveCrystals = [[-8.5, 18, 1.1], [8.6, 14, 0.9], [-8.8, 4, 1.2], [8.8, -2, 0.8], [-8.6, -14, 1.3], [8.7, -18, 1]].map(([x, z, k], i) => ['caves', [x, 'g', z], k, i * 47]);

// Two games just for fun, found off the path: neither is needed to go on.
add({ id: 'snowfieldDash', type: 'race', zone: 'trailhead', pos: [11, 'g', -2], radius: 2.8, time: 40, optional: true, solves: 'The Snowfield Dash',
  gates: [[17, 'g', -12], [9, 'g', -22], [-7, 'g', -20], [-15, 'g', -8], [-7, 'g', 4], [11, 'g', -2, 2.8]] });
add({ id: 'summitMoths', type: 'herd', zone: 'summit', pos: [0, 'g', 12], half: [16, 9], ring: 2.6, time: 60, flee: 5, speed: 5.2, optional: true, requires: ['cp12'], solves: 'The Glow Moths' });
[[-10, 16], [-6, 6], [-12, 8], [10, 16], [6, 6], [12, 10], [0, 18], [3, 3]].forEach(([x, z], i) => add({ id: `moth${i}`, type: 'critter', style: 'moth', herd: 'summitMoths', zone: 'summit', pos: [x, 'g', z] }));

// ---------------------------------------------------------------- stages: a lantern, then the task that opens the way on
// Puzzle stops not built yet ask only for the next lantern.
const stages = [
  ['trailhead', [0, 'g', 6], 'Cross the frozen lake', null, { luna: 'The water is too cold to swim. Freeze stepping floes out to the island; Sol follows on your ice. Then light the crystal there.', sol: 'Follow Luna across on her ice, then wake the old engine on the island.' }, { luna: 'lakeCrystal', sol: 'lakeEngine' }],
  ['meadow', [-4, 'g', 22], 'Race around the meadow', 'meadowRace', { luna: 'Stand in the start ring together. Pass every gate, twice round.', sol: 'Stand in the start ring together. Pass every gate, twice round.' }, 'meadowRace'],
  ['hollow', [0, 'g', 22], 'Catch the snow hares', 'hollowHares', { luna: 'They run from whoever is closest. Drive them towards Sol.', sol: 'They run from whoever is closest. Drive them towards Luna.' }, 'hare0'],
  ['mill', [0, 'g', 12], 'Cross the millrace', null, { luna: 'A log swings across the bridge. Slow it with Stillness so you can both get past.', sol: 'Kindle the waterwheel to raise the bridge over the millrace.' }, { luna: 'millSlow', sol: 'millWheel' }],
  ['caves', [0, 'g', 24], 'Find a way through the ice caves', null, { luna: 'Moss only grows in light: light the crystal so Sol can grow a vine up the wall. At the ice door, light the crystal as he lights the brazier.', sol: 'Grow the moss into a vine while Luna’s crystal is lit, and climb. At the ice door, kindle the brazier as she lights her crystal.' }, { luna: 'caveCrystalA', sol: 'caveMoss' }, { luna: [{ focus: 'caveCrystalA', text: 'Light the crystal so Sol’s moss can grow up the wall, then climb his vine.', until: { on: 'caveMoss' } }, { focus: 'caveCrystalB', text: 'Light the crystal by the ice door at the same moment Sol kindles the brazier.' }], sol: [{ focus: 'caveMoss', text: 'Grow the moss into a vine while Luna’s crystal is lit, then climb it.', until: { on: 'caveMoss' } }, { focus: 'caveBrazier', text: 'Kindle the brazier by the ice door at the same moment Luna lights her crystal.' }] }],
  ['echo', [0, 'g', 16], 'Wake the stones in the echo chamber', null, { luna: 'Reveal the hidden runes on the wall and keep them showing.', sol: 'Wake the four stones in the order the wall shows. A wrong stone starts the order again.' }, { luna: 'echoWall', sol: 'echoWall' }],
  ['slope', [0, 'g', 34], 'Catch the wind spirit', 'slopeSpirit', both('It flies from one of you. Walk up to it together, from two sides.'), 'slopeSpirit'],
  ['gondola', [0, 'g', 4], 'Ride the gondola across the chasm', null, { luna: 'Light the brake crystal, then step aboard with Sol.', sol: 'Wake the engine with the spirit’s key, then step aboard with Luna.' }, { luna: 'gondolaBrake', sol: 'gondolaEngine' }],
  ['cliff', [0, 'g', 22], 'Bridge the gap on the cliff path', null, { luna: 'Climb Sol’s vine up the rock and freeze the anchor on top.', sol: 'Grow a vine up the rock for Luna, then grow the bridge vine by the gap.' }, { luna: 'cliffAnchor', sol: 'cliffClimbVine' }, { sol: [{ focus: 'cliffClimbVine', text: 'Grow a vine up the rock so Luna can reach the anchor.', until: { on: 'cliffClimbVine' } }, { focus: 'cliffVine', text: 'Grow the bridge vine by the gap while Luna’s anchor is frozen.' }] }],
  ['chute', [0, 'g', 38], 'Run the avalanche chute', 'chuteRace', both('Stand in the start ring together, then race to the top.'), 'chuteRace'],
  ['stairs', [0, 'g', 24], 'Climb the sky stairs', null, { luna: 'Slow the floating stones with Stillness, then step from one to the next.', sol: 'Kindle the engine to wake the floating stones, then climb them with Luna.' }, { luna: 'stairsSlow', sol: 'stairsKindle' }],
  ['ruins', [0, 'g', 36], 'Catch the wind spirit in the ruins', 'ruinsSpirit', both('Its last run. Corner it together.'), 'ruinsSpirit'],
  ['summit', [0, 'g', 14], 'Ring the bell at the summit', 'complete', both('Stand by the bell and hold the cooperate button together.'), 'bell'],
];
// Entities are listed in route order (tests and saves treat everything before a lantern as behind you), so each
// game is moved to just after the lantern that starts it.
const STAGE_OF = { trailhead: 0, lake: 0, meadow: 1, hollow: 2, mill: 3, caves: 4, echo: 5, slope: 6, gondola: 7, cliff: 8, chute: 9, stairs: 10, ruins: 11, summit: 12 };
const games = entities.splice(0); let lastStage = 0; for (const g of games) g._stage = lastStage = g.zone ? STAGE_OF[g.zone] : lastStage; // pieces with no zone (logic) stay with the one before
stages.forEach(([zone, pos, text, done, hints, focus, steps], i) => {
  const prev = stages[i - 1];
  add({ id: `cp${i}`, type: 'checkpoint', order: i, zone, pos, radius: i ? 9 : 0, ...(i ? { requires: [prev[3] ?? (i === 1 ? 'lakeOpen' : `cp${i - 1}`)] } : {}), spawn: i ? [[pos[0] - 1.5, 'g0.1', pos[2] + 3], [pos[0] + 1.5, 'g0.1', pos[2] + 3]] : [[-2, 'g0.1', 10], [2, 'g0.1', 10]] });
  for (const g of games.filter((x) => x._stage === i)) { delete g._stage; add(g); }
  const target = done ?? `cp${i + 1}`;
  const f = typeof focus === 'object' ? focus : { luna: focus ?? `cp${i + 1}`, sol: focus ?? `cp${i + 1}` };
  objectives.push({ text, ...hints, done: target, focus: f, ...(steps ? { steps } : {}) });
});
objectives.push({ text: 'The mountain remembers', luna: '', sol: '', done: 'complete' });

// ---------------------------------------------------------------- the end: ring the bell together
add({ id: 'bell', type: 'coop', zone: 'summit', pos: [0, 'g', -10], radius: 4, hold: 2.5, requires: ['cp12'] });
add({ id: 'complete', type: 'logic', op: 'all', in: ['bell'], latch: true, solves: 'The Frozen Peaks' });

// ---------------------------------------------------------------- paths
trails.push({ width: 1.4, points: [[0, 'g', 470], [0, 'g', 430], [-22, 'g', 412], [-26, 'g', 392], [-22, 'g', 372], [0, 'g', 350], [6, 'g', 318], [-4, 'g', 280], [-6, 'g', 250], [2, 'g', 214], [6, 'g', 188], [4, 'g', 166], [0, 'g', 128], [-6, 'g', 74], [0, 'g', 40], [0, 'g', -20], [4, 'g', -40]] });
trails.push({ width: 1.2, points: [[-6, 'g', -96], [-6, 'g', -150], [0, 'g', -170], [0, 'g', -236], [0, 'g', -260]] });
trails.push({ width: 1.6, points: [[0, 'g', -306], [0, 'g', -360], [0, 'g', -410]] });

// ---------------------------------------------------------------- scenes
const cinematics = [
  { id: 'intro', zone: 'trailhead', pos: [0, 0, 0], shots: [
    { duration: 7, from: [0, 60, 60], to: [0, 44, 30], look: [0, 40, -400], lookTo: [0, 30, -300], caption: 'Beyond the forest, the world climbed. Snow, and stone, and somewhere very high, a bell.', voice: 'luna' },
    { duration: 6, from: [-12, 4, 18], to: [-6, 3, 14], look: [0, 1.6, 6], caption: 'The cold had a voice up here. It whistled, and it laughed, and it ran ahead of them.', voice: 'sol' },
  ] },
  { id: 'ending', zone: 'summit', pos: [0, 0, 0], shots: [
    { duration: 7, from: [0, 8, 14], to: [0, 5, 6], look: [0, 3, -10], caption: 'The bell rang once, and every frozen thing on the mountain remembered the sun.', voice: 'luna' },
    { duration: 7, from: [24, 30, 30], to: [40, 40, 50], look: [0, 0, 0], caption: 'Below them, the long way up. Ahead, the clouds, and whatever lay past them.', voice: 'sol' },
  ] },
];

const level = {
  schema: 1, id: 'frozen-peaks', version: 1, title: 'The Frozen Peaks',
  terrain: { seed: 9241, minX: -90, maxX: 90, minZ: -500, maxZ: 500, cell: 1, killY: -14, endMaxZ: 478, endMinZ: -478, valley, features },
  zones, clearings: [[0, 452, 8], [0, 318, 9], [0, -420, 12]], trails, entities, objectives, barriers, blocks, statics, cinematics,
  look: { snow: 1, trees: 'alpine', grass: 0.25, snowfall: 0.55 },
  cave: [104, 150, 36], // dark from the cave mouth to the echo chamber
  caveCrystals,
  voiceMoods: {}, waterfalls: [], mist: [], shafts: [],
  menuShot: { from: [-10, 14, 470], look: [0, 10, 400], sway: 1.2 }, lobbyShot: { pos: [0, 6, 458] },
  skies: [[0, 'alpine', 'clear'], [6, 'afternoon', 'clear'], [9, 'golden', 'clear'], [11, 'sunset', 'clear']],
};
writeFileSync(OUT, JSON.stringify(level, null, 1) + '\n');
console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${entities.length} entities, ${objectives.length} objectives`);
