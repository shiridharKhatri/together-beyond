import { SAVE_VERSION } from '../constants/game.js';

const MIGRATIONS = {}; // { fromVersion: (save) => save at fromVersion + 1 }

/** Validate and upgrade a stored save. Throws with a readable reason when it cannot be used. */
export function parseSave(raw, level) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('save is missing or not an object');
  let s = structuredClone(raw);
  if (!Number.isInteger(s.version) || s.version < 1) throw new Error('save has no version');
  if (s.version > SAVE_VERSION) throw new Error('save was made by a newer version of the game');
  while (s.version < SAVE_VERSION) { const m = MIGRATIONS[s.version]; if (!m) throw new Error(`no migration from save version ${s.version}`); s = { ...m(s), version: s.version + 1 }; }
  if (s.chapter !== level.id) throw new Error(`save belongs to chapter ${s.chapter}`);
  if (!Number.isInteger(s.seed)) throw new Error('save has no seed');
  // A level edit may remove entities or checkpoints; keep what still exists rather than refusing the save.
  const solved = Array.isArray(s.solved) ? [...new Set(s.solved.filter((id) => typeof id === 'string' && level.byId.has(id)))] : [];
  const checkpoint = Number.isInteger(s.checkpoint) ? Math.max(0, Math.min(level.checkpoints.length - 1, s.checkpoint)) : 0;
  return { version: SAVE_VERSION, chapter: s.chapter, seed: s.seed, solved, checkpoint, completed: s.completed === true, players: Array.isArray(s.players) ? s.players.slice(0, 2) : [] };
}
export const createSave = ({ chapter, seed, puzzles, completed, players }) => ({ version: SAVE_VERSION, chapter, seed, ...puzzles.save(), completed, players });
