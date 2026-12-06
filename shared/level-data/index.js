import forest from './forgotten-forest.v1.json' with { type: 'json' };
import peaks from './frozen-peaks.v1.json' with { type: 'json' };
import { loadLevel } from '../sim/level.js';

export const CHAPTERS = [
  { id: 'forgotten-forest', number: 1, title: 'The Forgotten Forest', blurb: 'Where the world first came apart.', data: forest },
  { id: 'frozen-peaks', number: 2, title: 'The Frozen Peaks', blurb: 'From a frozen lake to ruins above the clouds. Races, chases and a runaway spirit.', data: peaks },
  { id: 'clockwork-kingdom', number: 3, title: 'The Clockwork Kingdom', blurb: 'Not yet built.' },
  { id: 'lost-ocean', number: 4, title: 'The Lost Ocean', blurb: 'Not yet built.' },
  { id: 'beyond-the-stars', number: 5, title: 'Beyond the Stars', blurb: 'Not yet built.' },
];
export const playable = (id) => !!CHAPTERS.find((c) => c.id === id)?.data;
const cache = new Map();
export function getLevel(id) {
  const c = CHAPTERS.find((x) => x.id === id);
  if (!c?.data) throw new Error(`chapter "${id}" is not available`);
  if (!cache.has(id)) cache.set(id, loadLevel(c.data));
  return cache.get(id);
}
