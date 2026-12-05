import { PRESETS } from '../../stores/presets.js';

const DESKTOP = ['ultra', 'high', 'medium', 'low', 'very-low'], MOBILE = ['mobile-high', 'mobile-medium', 'mobile-low'];
/**
 * Steps the graphics preset down when play stays clearly below the frame-rate target, so an older PC that was given too
 * high a preset on first run settles on one it can hold. Only while the preset is still the game's own choice: once the
 * player picks one in Settings it is left alone. At most one step every 12 seconds, never during the first 6 seconds of
 * play (shaders are still compiling), and judged on the median frame so a single hitch never counts.
 */
export class AutoQuality {
  constructor() { this.reset(); }
  reset() { this.ms = []; this.since = performance.now(); }
  /** Feed one frame while playing. Returns the preset to switch to, or null. */
  frame(ms, { preset, target, auto }) {
    if (!auto) return null; const now = performance.now(); if (now - this.since < 6000) return null; this.ms.push(ms); if (now - this.since < 12000) return null;
    const sorted = this.ms.sort((a, b) => a - b), median = sorted[sorted.length >> 1]; this.reset();
    if (1000 / median >= target * 0.8) return null; const ladder = MOBILE.includes(preset) ? MOBILE : DESKTOP, i = ladder.indexOf(preset);
    const next = i >= 0 ? ladder[i + 1] : null; return next && PRESETS[next] ? next : null;
  }
}
