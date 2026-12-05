import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutoQuality } from '../../client/src/engine/optimization/AutoQuality.js';

let now = 0;
vi.stubGlobal('performance', { now: () => now });
afterEach(() => { now = 0; });
/** Feeds frames of `ms` for `secs` seconds and returns every preset it asked for. */
const run = (q, ms, secs, opts) => { const asked = []; for (let t = 0; t < secs * 1000; t += ms) { now += ms; const r = q.frame(ms, opts); if (r) asked.push(r); } return asked; };

describe('automatic graphics step-down', () => {
  it('drops one preset at a time when play stays slow', () => { expect(run(new AutoQuality(), 33, 13, { preset: 'high', target: 60, auto: true })).toEqual(['medium']); });
  it('leaves a preset alone when it holds the target, or the player chose it', () => {
    expect(run(new AutoQuality(), 16.7, 30, { preset: 'high', target: 60, auto: true })).toEqual([]);
    expect(run(new AutoQuality(), 40, 30, { preset: 'high', target: 60, auto: false })).toEqual([]);
  });
  it('ignores single hitches and the first seconds of play', () => {
    const q = new AutoQuality(); let asked = []; for (let t = 0; t < 13000; t += 16) { now += 16; const r = q.frame(t % 1000 < 32 ? 250 : 16, { preset: 'ultra', target: 60, auto: true }); if (r) asked.push(r); } expect(asked).toEqual([]);
    const q2 = new AutoQuality(); expect(run(q2, 50, 5.5, { preset: 'ultra', target: 60, auto: true })).toEqual([]);
  });
  it('stops at the bottom of its ladder', () => { expect(run(new AutoQuality(), 50, 13, { preset: 'very-low', target: 60, auto: true })).toEqual([]); expect(run(new AutoQuality(), 50, 13, { preset: 'mobile-low', target: 30, auto: true })).toEqual([]); });
});
