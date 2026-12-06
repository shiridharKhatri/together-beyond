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
  [284, 2, 10, 24], [262, -6, 13, 26], [232, -6, 14, 26], [218, 0, 16, 16], [204, 6, 18, 18], [172, 6, 19, 18],
  [160, 0, 22, 12], [150, 0, 24, 10], [104, 0, 26, 10], [94, -6, 27, 18], [56, -6, 28, 18], [44, 0, 29, 14],
  [-26, 0, 44, 14], [-34, 4, 44, 16], [-46, 4, 44, 16], [-86, 4, 60, 16], [-98, -6, 60, 8], [-150, -6, 64, 8],
  [-160, 0, 64, 12], [-234, 0, 84, 10], [-244, 0, 84, 18], [-298, 0, 84, 18], [-302, 0, 100, 24], [-380, 0, 100, 24],
  [-392, 0, 102, 26], [-500, 0, 102, 26],
];

const zones = [
  ['trailhead', [0, 6, 452]], ['lake', [0, 6, 392]], ['meadow', [6, 8, 318]], ['hollow', [-6, 13, 250]],
  ['mill', [6, 18, 188]], ['caves', [0, 25, 128]], ['echo', [-6, 27, 74]], ['slope', [0, 36, 10]],
  ['gondola', [4, 44, -40]], ['cliff', [-6, 61, -124]], ['chute', [0, 74, -196]], ['stairs', [0, 84, -272]],
  ['ruins', [0, 100, -340]], ['summit', [0, 102, -420]],
].map(([id, origin]) => ({ id, origin }));

// The two gaps the route crosses by other means; falling in returns you to the last lantern.
const features = [
  { type: 'pit', x: 0, z: 392, hx: 24, hz: 22, y: 1.6, edge: 4, noise: 0.6 }, // the lake bed
  { type: 'pit', x: 4, z: -66, hx: 40, hz: 16, y: 12, edge: 2.2, rough: 0.8, noise: 2 }, // the chasm under the gondola
  { type: 'pit', x: -6, z: -124, hx: 30, hz: 5, y: 30, edge: 1.6, rough: 0.6, noise: 1.5 }, // the cliff gap
  { type: 'disc', x: 0, z: -420, r: 9, y: 102.4, falloff: 4 }, // level ground for the bell
];

const entities = [], objectives = [], statics = [], trails = [], barriers = [], blocks = [];
const add = (e) => { entities.push(e); return e; };

// ---------------------------------------------------------------- lanterns: one per stop, reached in order
const stops = [
  ['trailhead', [0, 'g', 6], [[-2, 'g0.1', 10], [2, 'g0.1', 10]], 'Cross the frozen lake'],
  ['lake', [0, 'g', -30], null, 'Race around the lake'],
  ['meadow', [0, 'g', -8], null, 'Catch the snow hares in Pine Hollow'],
  ['hollow', [0, 'g', -22], null, 'Start the old mill'],
  ['mill', [0, 'g', -14], null, 'Find a way through the ice caves'],
  ['caves', [0, 'g', -18], null, 'Wake the stones in the echo chamber'],
  ['echo', [0, 'g', -16], null, 'Chase the wind spirit up the slope'],
  ['slope', [0, 'g', -26], null, 'Ride the gondola across the chasm'],
  ['gondola', [0, 'g', -50], null, 'Cross the cliff path'],
  ['cliff', [0, 'g', -22], null, 'Run the avalanche chute'],
  ['chute', [0, 'g', -40], null, 'Climb the sky stairs'],
  ['stairs', [0, 'g', -32], null, 'Catch the wind spirit in the ruins'],
  ['ruins', [0, 'g', -52], null, 'Ring the bell at the summit'],
  ['summit', [0, 'g', -6], null, ''],
];
stops.forEach(([zone, pos, spawn, next], i) => {
  add({ id: `cp${i}`, type: 'checkpoint', order: i, zone, pos, radius: i ? 9 : 0, ...(i ? { requires: [`cp${i - 1}`] } : {}), spawn: spawn ?? [[-1.5, 'g0.1', pos[2] + 3], [1.5, 'g0.1', pos[2] + 3]] });
});

// ---------------------------------------------------------------- the end: ring the bell together
add({ id: 'bell', type: 'coop', zone: 'summit', pos: [0, 'g', -10], radius: 4, hold: 2.5, requires: ['cp13'] });
add({ id: 'complete', type: 'logic', op: 'all', in: ['bell'], latch: true, solves: 'The Frozen Peaks' });

// Until each stop has its puzzle, its objective is reaching the next lantern.
stops.forEach(([zone, , , next], i) => {
  if (i === stops.length - 1) return;
  const last = i === stops.length - 2;
  objectives.push({ text: next, luna: last ? 'Stand by the bell and hold the cooperate button together.' : 'Follow the path up the mountain.', sol: last ? 'Stand by the bell and hold the cooperate button together.' : 'Follow the path up the mountain.', done: last ? 'complete' : `cp${i + 1}`, focus: { luna: last ? 'bell' : `cp${i + 1}`, sol: last ? 'bell' : `cp${i + 1}` } });
});
objectives.push({ text: 'The mountain remembers', luna: '', sol: '', done: 'complete' });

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
  voiceMoods: {}, waterfalls: [], mist: [], shafts: [],
  menuShot: { from: [-10, 14, 470], look: [0, 10, 400], sway: 1.2 }, lobbyShot: { pos: [0, 6, 458] },
  skies: [[0, 'alpine', 'clear'], [7, 'afternoon', 'clear'], [10, 'golden', 'clear'], [12, 'sunset', 'clear']],
};
writeFileSync(OUT, JSON.stringify(level, null, 1) + '\n');
console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${entities.length} entities, ${objectives.length} objectives`);
