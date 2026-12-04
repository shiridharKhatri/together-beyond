import { DT } from '../constants/game.js';
import { clamp, smooth } from './noise.js';

// Every moving thing is a pure function of (synced state, tick): phase(t) = phase0 + rate * (t - tick0).
export const rawPhase = (st, tick) => st.phase0 + st.rate * Math.max(0, tick - st.tick0) * DT;
const ping = (p) => { const m = p - Math.floor(p / 2) * 2; return m > 1 ? 2 - m : m; };

/** 0..1 position of a mover along its a->b track. */
export function moverS(def, st, tick) {
  const p = rawPhase(st, tick);
  if (def.mode !== 'oscillate') return smooth(clamp(p, 0, 1));
  const d = def.dwell ?? 0; // fraction of each leg spent resting at the ends
  return smooth(clamp(ping(p) * (1 + 2 * d) - d, 0, 1));
}
export function moverPos(def, st, tick, out = [0, 0, 0]) {
  const s = moverS(def, st, tick);
  for (let i = 0; i < 3; i++) out[i] = def.a[i] + (def.b[i] - def.a[i]) * s;
  return out;
}
export const waterLevel = (def, st, tick) => (def.levels ? def.levels[0] + (def.levels[1] - def.levels[0]) * smooth(clamp(rawPhase(st, tick), 0, 1)) : def.pos[1]);

/** Re-anchor the phase at `tick` with a new rate (seconds^-1). Returns true if something changed. */
export function setRate(def, st, tick, rate) {
  if (Math.abs(rate - st.rate) < 1e-9) return false;
  let p = rawPhase(st, tick);
  p = def.mode === 'oscillate' ? p - Math.floor(p / 2) * 2 : clamp(p, 0, 1);
  st.phase0 = p; st.tick0 = tick; st.rate = rate;
  return true;
}
