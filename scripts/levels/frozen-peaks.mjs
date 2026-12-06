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
  [160, 0, 22, 12], [150, 0, 24, 10], [104, 0, 26, 10], [94, -6, 27, 18], [56, -6, 28, 18], [44, 0, 29, 14],
  [-26, 0, 44, 14], [-34, 4, 44, 16], [-46, 4, 44, 16], [-86, 4, 60, 16], [-98, -6, 60, 8], [-150, -6, 64, 8],
  [-160, 0, 64, 12], [-234, 0, 84, 10], [-244, 0, 84, 18], [-298, 0, 84, 18], [-302, 0, 100, 24], [-378, 0, 100, 24],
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
  { type: 'pit', x: 0, z: 392, hx: 24, hz: 22, y: 1.6, edge: 4, noise: 0.6 }, // the lake bed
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

// ---------------------------------------------------------------- stages: a lantern, then the task that opens the way on
// Puzzle stops not built yet ask only for the next lantern.
const stages = [
  ['trailhead', [0, 'g', 6], 'Cross the frozen lake', null, both('Follow the path round the lake.')],
  ['meadow', [-4, 'g', 22], 'Race around the meadow', 'meadowRace', { luna: 'Stand in the start ring together. Pass every gate, twice round.', sol: 'Stand in the start ring together. Pass every gate, twice round.' }, 'meadowRace'],
  ['hollow', [0, 'g', 22], 'Catch the snow hares', 'hollowHares', { luna: 'They run from whoever is closest. Drive them towards Sol.', sol: 'They run from whoever is closest. Drive them towards Luna.' }, 'hare0'],
  ['mill', [0, 'g', 12], 'Start the old mill', null, both('Follow the path to the mill.')],
  ['caves', [0, 'g', 24], 'Find a way through the ice caves', null, both('Follow the tunnel.')],
  ['echo', [0, 'g', 16], 'Wake the stones in the echo chamber', null, both('Cross the chamber.')],
  ['slope', [0, 'g', 34], 'Catch the wind spirit', 'slopeSpirit', both('It flies from one of you. Walk up to it together, from two sides.'), 'slopeSpirit'],
  ['gondola', [0, 'g', 4], 'Ride the gondola across the chasm', null, both('Find the way across.')],
  ['cliff', [0, 'g', 22], 'Cross the cliff path', null, both('Follow the ledge.')],
  ['chute', [0, 'g', 38], 'Run the avalanche chute', 'chuteRace', both('Stand in the start ring together, then race to the top.'), 'chuteRace'],
  ['stairs', [0, 'g', 24], 'Climb the sky stairs', null, both('Find the way up.')],
  ['ruins', [0, 'g', 36], 'Catch the wind spirit in the ruins', 'ruinsSpirit', both('Its last run. Corner it together.'), 'ruinsSpirit'],
  ['summit', [0, 'g', 14], 'Ring the bell at the summit', 'complete', both('Stand by the bell and hold the cooperate button together.'), 'bell'],
];
// Entities are listed in route order (tests and saves treat everything before a lantern as behind you), so each
// game is moved to just after the lantern that starts it.
const games = entities.splice(0);
stages.forEach(([zone, pos, text, done, hints, focus], i) => {
  const prev = stages[i - 1];
  add({ id: `cp${i}`, type: 'checkpoint', order: i, zone, pos, radius: i ? 9 : 0, ...(i ? { requires: [prev[3] ?? `cp${i - 1}`] } : {}), spawn: i ? [[pos[0] - 1.5, 'g0.1', pos[2] + 3], [pos[0] + 1.5, 'g0.1', pos[2] + 3]] : [[-2, 'g0.1', 10], [2, 'g0.1', 10]] });
  for (const g of games.filter((x) => x.requires?.[0] === `cp${i}`)) { add(g); for (const c of games.filter((y) => y.herd === g.id || y.when === `!${g.id}`)) add(c); }
  const target = done ?? `cp${i + 1}`;
  objectives.push({ text, ...hints, done: target, focus: { luna: focus ?? `cp${i + 1}`, sol: focus ?? `cp${i + 1}` } });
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
  voiceMoods: {}, waterfalls: [], mist: [], shafts: [],
  menuShot: { from: [-10, 14, 470], look: [0, 10, 400], sway: 1.2 }, lobbyShot: { pos: [0, 6, 458] },
  skies: [[0, 'alpine', 'clear'], [6, 'afternoon', 'clear'], [9, 'golden', 'clear'], [11, 'sunset', 'clear']],
};
writeFileSync(OUT, JSON.stringify(level, null, 1) + '\n');
console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${entities.length} entities, ${objectives.length} objectives`);
