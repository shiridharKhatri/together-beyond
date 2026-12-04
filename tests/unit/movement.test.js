import { beforeAll, describe, expect, it } from 'vitest';
import { BTN, MODE, MOVE } from '../../shared/constants/game.js';
import { createCharacterState, stepCharacter } from '../../shared/sim/character.js';
import { RAPIER } from '../../shared/sim/physics-world.js';
import { createSession } from './helpers.js';

let sim, world, collider, level;
beforeAll(async () => { ({ sim, level } = await createSession()); world = sim.world; collider = world.createCharacter(); });
const place = (x, z, y) => { const s = createCharacterState([x, y ?? level.terrain.height(x, z) + 0.05, z]); run(s, 20); return s; };
let t = 1000; const run = (s, n, input = {}, each) => { for (let i = 0; i < n; i++) { stepCharacter(world, collider, s, { mx: 0, mz: 0, buttons: 0, ...(typeof input === 'function' ? input(i) : input) }, ++t); each?.(s, i); } return s; };

describe('movement', () => {
  it('accelerates smoothly to run speed and stops without sliding on', () => { const s = place(-14, 196); run(s, 3, { mz: -1 }); const early = Math.hypot(s.vx, s.vz); run(s, 30, { mz: -1 }); expect(early).toBeGreaterThan(0.5); expect(early).toBeLessThan(MOVE.run * 0.75); expect(Math.hypot(s.vx, s.vz)).toBeCloseTo(MOVE.run, 1); const z = s.z; run(s, 20); expect(Math.hypot(s.vx, s.vz)).toBeLessThan(0.01); expect(z - s.z).toBeLessThan(0.5); });
  it('is no faster diagonally, and sprint is faster than run', () => { const a = place(-14, 196), b = place(-14, 196), c = place(-14, 196); run(a, 40, { mz: -1 }); run(b, 40, { mx: 1, mz: -1 }); run(c, 40, { mz: -1, buttons: BTN.SPRINT }); expect(Math.hypot(b.vx, b.vz)).toBeLessThanOrEqual(MOVE.run + 0.01); expect(Math.hypot(c.vx, c.vz)).toBeCloseTo(MOVE.sprint, 1); expect(Math.hypot(a.vx, a.vz)).toBeCloseTo(MOVE.run, 1); });
  it('jumps high enough for authored ledges and returns to the same ground', () => { const s = place(-14, 196), y0 = s.y; let top = y0; run(s, 90, (i) => ({ buttons: i < 30 ? BTN.JUMP : 0 }), (q) => { top = Math.max(top, q.y); }); expect(top - y0).toBeGreaterThan(1.5); expect(top - y0).toBeLessThan(2); expect(s.y).toBeCloseTo(y0, 1); });
  it('a tapped jump is lower than a held one', () => { const apex = (hold) => { const s = place(-14, 196), y0 = s.y; let top = y0; run(s, 80, (i) => ({ buttons: i < hold ? BTN.JUMP : 0 }), (q) => { top = Math.max(top, q.y); }); return top - y0; }; expect(apex(2)).toBeLessThan(apex(30) - 0.15); });
  it('buffers a jump pressed just before landing', () => { const s = place(-14, 196); run(s, 4, { buttons: BTN.JUMP }); let landed = 0; for (let i = 0; i < 90 && !landed; i++) { run(s, 1, { buttons: s.vy < 0 && s.y - level.terrain.height(s.x, s.z) < 0.35 ? BTN.JUMP : 0 }); if (s.jumped && i > 10) landed = i; } expect(landed).toBeGreaterThan(0); });
  it('allows a late jump after walking off a ledge (coyote time), but not a very late one', async () => { const one = await createSession(), w = one.sim.world, floor = one.level.terrain.height(-14, 194); w.box([-14, floor + 4, 194], [2, 0.5, 2], 0, { surface: 'stone' }); w.dirty = true; const body = w.createCharacter(); const tryAt = (late) => { const s = createCharacterState([-14, floor + 4.6, 194.5]); let off = -1; for (let i = 0; i < 140; i++) { stepCharacter(w, body, s, { mx: 0, mz: i > 20 ? -1 : 0, buttons: off >= late ? BTN.JUMP : 0 }, ++t); if (s.jumped) return s.y > floor + 2; if (i > 20 && (off >= 0 || !s.grounded)) off++; if (s.grounded && s.y < floor + 2) return false; } return false; }; expect(tryAt(3)).toBe(true); expect(tryAt(16)).toBe(false); one.sim.dispose(); });
  it('never sinks into or tunnels through terrain anywhere along the valley, even when dropped at terminal speed', () => { for (let z = 200; z > -200; z -= 7) { const v = level.terrain.valley(z), s = createCharacterState([v.x + 2, v.y + 30, z]); s.vy = -MOVE.terminal; run(s, 150); if (s.mode === MODE.SWIM) continue; expect(s.y, `z=${z}`).toBeGreaterThan(level.terrain.height(s.x, s.z) - 0.12); } });
  it('cannot walk out of the valley', () => { for (const [x, z] of [[-14, 190], [10, 130], [14, 110], [-6, 15], [6, -30], [-10, -95], [0, -170]]) for (const d of [-1, 1]) { const s = place(x, z); run(s, 60 * 12, (i) => ({ mx: d, buttons: i % 40 < 10 ? BTN.JUMP | BTN.SPRINT : BTN.SPRINT })); const e = level.terrain.valley(s.z); expect(Math.abs(s.x - e.x), `from ${x},${z} heading ${d}`).toBeLessThan(e.w + 1.6); } });
  it('cannot squeeze past a closed gate along the valley edge', () => { for (const [z, floor] of [[148, 5.2], [98, 6.4], [-50, 20]]) for (const side of [-1, 1]) { const v = level.terrain.valley(z + 3), s = place(v.x + side * (v.w - 1), z + 3, floor + 1); run(s, 60 * 14, (i) => ({ mx: side * (i % 120 < 60 ? 0.9 : 0.1), mz: -1, buttons: i % 45 < 14 ? BTN.JUMP | BTN.SPRINT : BTN.SPRINT })); expect(s.z, `gate z=${z} side ${side}`).toBeGreaterThan(z - 0.2); } });
  it('swims in deep water, floats at the surface and can climb back out', () => { const s = place(13, 132, 5.4); run(s, 160); expect(s.mode).toBe(MODE.SWIM); expect(s.y).toBeGreaterThan(3.4); expect(s.y).toBeLessThan(4.3); run(s, 60 * 6, (i) => ({ mx: -1, buttons: i % 60 < 8 ? BTN.JUMP : 0 })); expect(s.mode).toBe(MODE.WALK); expect(s.grounded || s.y > 4.8).toBe(true); });
  it('is independent of how steps are grouped (fixed timestep)', () => { const a = place(-14, 196), b = structuredClone(a), t0 = t; run(a, 60, { mx: 0.3, mz: -1 }); t = t0; for (let i = 0; i < 12; i++) run(b, 5, { mx: 0.3, mz: -1 }); expect([b.x, b.y, b.z]).toEqual([a.x, a.y, a.z]); });
});

it('turns through a direct reversal without sticking at the old heading', () => {
  const s = place(-14, 196);
  s.fx = 0; s.fz = -1;
  run(s, 16, { mz: 1 });
  expect(s.fz).toBeGreaterThan(0.99);
});

it.each([[0.24, false, true], [2.3, true, true], [3.2, true, false]])(
  'traverses a %s metre ledge with jump held=%s only when reachable', async (height, jump, reachable) => {
    const { sim, level } = await createSession();
    try {
      const world = sim.world, z = 194, x = -14, floor = level.terrain.height(x, z);
      const capsule = world.createCharacter(), s = createCharacterState([x, floor + 0.04, z]);
      world.box([x, floor + height/2, z-2], [1.5, height/2, 1], 0, {surface:'stone'});
      world.dirty = true;
      for (let tick = 1; tick <= 130; tick++) {
        stepCharacter(world, capsule, s, {mx:0, mz:tick > 20 ? -1 : 0, buttons:jump && tick > 25 ? BTN.JUMP : 0}, tick);
      }
      expect(z - s.z > 3).toBe(reachable);
    } finally { sim.dispose(); }
  }
);

describe('solid scenery', () => {
  it('rocks stop you at their visible surface from every side, and you are never inside one', async () => {
    const { modelHulls } = await import('../../shared/sim/level.js'), { scatterRocks } = await import('../../shared/sim/scatter.js'), rocks = [...level.statics.filter((s) => /^Rock/.test(s.model)), ...scatterRocks(level).filter((r) => { const v = level.terrain.valley(r.pos[2]); return Math.abs(r.pos[0] - v.x) < v.w + 1; })]; let tested = 0; expect(rocks.length).toBeGreaterThan(30);
    for (const r of rocks) for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + 0.4, c = Math.cos(r.yaw * Math.PI / 180), s0 = Math.sin(r.yaw * Math.PI / 180), pts = []; for (const h of modelHulls(r.model)) for (let i = 0; i < h.length; i += 3) { const [x, y, z] = [h[i] * r.scale, h[i + 1] * r.scale, h[i + 2] * r.scale]; if (y > 0.35 && y < 1.2) pts.push([r.pos[0] + x * c + z * s0, r.pos[2] - x * s0 + z * c]); } if (pts.length < 4) continue;
      const cx = pts.reduce((q, p) => q + p[0], 0) / pts.length, cz = pts.reduce((q, p) => q + p[1], 0) / pts.length, sx = cx + Math.cos(a) * 4.5, sz = cz + Math.sin(a) * 4.5, v = level.terrain.valley(sz); if (Math.abs(sx - v.x) > v.w - 1 || level.terrain.normal(sx, sz)[1] < 0.8 || Math.abs(level.terrain.height(sx, sz) - level.terrain.height(cx, cz)) > 0.6) continue;
      const s = place(sx, sz); run(s, 100, { mx: -Math.cos(a), mz: -Math.sin(a) }); if (Math.hypot(s.x - sx, s.z - sz) < 1) continue; tested++; const hit = []; world.world.intersectionsWithShape({ x: s.x, y: s.y + 0.95, z: s.z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(0.45, 0.22), (q) => { if (/^Rock/.test(world.info.get(q.handle)?.model ?? '')) hit.push(world.info.get(q.handle).model); return true; }); expect(hit, `walking into ${r.model} at ${r.pos.map((v2) => v2.toFixed(1))}`).toEqual([]);
    } expect(tested).toBeGreaterThan(25);
  });
  it('engines, standing stones, crystals, levers and lanterns are solid', () => { for (const id of ['obMoon', 'gorgeMachine', 'stoneCrystal', 'gorgeLever']) { const p = level.byId.get(id).pos, s = place(p[0] + 2.4, p[2]); let near = 9; run(s, 70, { mx: -1 }, (q) => { near = Math.min(near, Math.hypot(q.x - p[0], q.z - p[2])); }); expect(near, id).toBeGreaterThan(0.65); } });
});

it('cliffs cannot be climbed by jumping, anywhere in the valley', () => {
  const T = level.terrain, high = [];
  for (let z = 202; z > -200; z -= 11) for (const side of [-1, 1]) {
    const v = T.valley(z); if (Math.abs(T.valley(z + 3).y - T.valley(z - 3).y) > 1.5) continue; // the authored cliff steps are covered by the puzzle tests
    const x = v.x + side * (v.w - 2.5), s = createCharacterState([x, T.height(x, z) + 0.1, z]); let top = -99;
    run(s, 420, (i) => ({ mx: side, mz: Math.sin(i / 60) * 0.5, buttons: (i % 34 < 20 ? BTN.JUMP : 0) | BTN.SPRINT }), (q) => { if (q.mode === MODE.WALK) top = Math.max(top, q.y - Math.max(T.valley(q.z).y, T.valley(q.z - 2).y, T.valley(q.z + 2).y)); }); if (top > 4.4) high.push([z, side, +top.toFixed(1)]);
  } expect(high).toEqual([]);
});
