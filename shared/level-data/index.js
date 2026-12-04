import forest from './forgotten-forest.v1.json' with { type: 'json' };
import { loadLevel } from '../sim/level.js';

export const CHAPTERS = [
  { id: 'forgotten-forest', number: 1, title: 'The Forgotten Forest', blurb: 'Where the world first came apart.', data: forest },
  { id: 'clockwork-kingdom', number: 2, title: 'The Clockwork Kingdom', blurb: 'Not yet built.' },
  { id: 'lost-ocean', number: 3, title: 'The Lost Ocean', blurb: 'Not yet built.' },
  { id: 'frozen-memories', number: 4, title: 'Frozen Memories', blurb: 'Not yet built.' },
  { id: 'beyond-the-stars', number: 5, title: 'Beyond the Stars', blurb: 'Not yet built.' },
];
const cache = new Map();
export function getLevel(id) {
  const c = CHAPTERS.find((x) => x.id === id);
  if (!c?.data) throw new Error(`chapter "${id}" is not available`);
  if (!cache.has(id)) cache.set(id, loadLevel(c.data));
  return cache.get(id);
}
