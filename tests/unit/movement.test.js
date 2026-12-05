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
  it('is no faster diagonally, and sprint is faster than run', () => { const a = place(-14, 196), b = place(-14, 196), c = place(-14, 196); run(a, 40, { mz: -1 }); run(b, 40, { mx: 1, mz: -1 }); run(c, 40, { mz: -1, buttons: BTN.SPRINT }); expect(Math.hypot(b.vx, b.vz)).toBeLessThanOrEqual(MOVE.run + 0.01); expect(Math.hypot(c.vx, c.vz)).toBeGreaterThan(MOVE.sprint * 0.95); expect(Math.hypot(c.vx, c.vz)).toBeLessThan(MOVE.sprint * 1.06); expect(Math.hypot(a.vx, a.vz)).toBeCloseTo(MOVE.run, 1); });
  it('jumps high enough for authored ledges and returns to the same ground', () => { const s = place(-14, 196), y0 = s.y; let top = y0; run(s, 90, (i) => ({ buttons: i < 30 ? BTN.JUMP : 0 }), (q) => { top = Math.max(top, q.y); }); expect(top - y0).toBeGreaterThan(1.5); expect(top - y0).toBeLessThan(2); expect(s.y).toBeCloseTo(y0, 1); });
  it('a tapped jump is lower than a held one', () => { const apex = (hold) => { const s = place(-14, 196), y0 = s.y; let top = y0; run(s, 80, (i) => ({ buttons: i < hold ? BTN.JUMP : 0 }), (q) => { top = Math.max(top, q.y); }); return top - y0; }; expect(apex(2)).toBeLessThan(apex(30) - 0.15); });
  it('buffers a jump pressed just before landing', () => { const s = place(-14, 196); run(s, 4, { buttons: BTN.JUMP }); let landed = 0; for (let i = 0; i < 90 && !landed; i++) { run(s, 1, { buttons: s.vy < 0 && s.y - level.terrain.height(s.x, s.z) < 0.35 ? BTN.JUMP : 0 }); if (s.jumped && i > 10) landed = i; } expect(landed).toBeGreaterThan(0); });
  it('allows a late jump after walking off a ledge (coyote time), but not a very late one', async () => { const one = await createSession(), w = one.sim.world, floor = one.level.terrain.height(-14, 194); w.box([-14, floor + 4, 194], [2, 0.5, 2], 0, { surface: 'stone' }); w.dirty = true; const body = w.createCharacter(); const tryAt = (late) => { const s = createCharacterState([-14, floor + 4.6, 194.5]); let off = -1; for (let i = 0; i < 140; i++) { stepCharacter(w, body, s, { mx: 0, mz: i > 20 ? -1 : 0, buttons: off >= late ? BTN.JUMP : 0 }, ++t); if (s.jumped) return s.y > floor + 2; if (i > 20 && (off >= 0 || !s.grounded)) off++; if (s.grounded && s.y < floor + 2) return false; } return false; }; expect(tryAt(3)).toBe(true); expect(tryAt(16)).toBe(false); one.sim.dispose(); });
  it('never sinks into or tunnels through terrain anywhere along the valley, even when dropped at terminal speed', () => { for (let z = 200; z > -200; z -= 7) { const v = level.terrain.valley(z), s = createCharacterState([v.x + 2, v.y + 30, z]); s.vy = -MOVE.terminal; run(s, 150); if (s.mode === MODE.SWIM) continue; expect(s.y, `z=${z}`).toBeGreaterThan(level.terrain.height(s.x, s.z) - 0.12); } });
  it('cannot walk out of the valley', () => { for (const [x, z] of [[-14, 190], [10, 130], [14, 110], [-6, 15], [6, -30], [-10, -95], [0, -170]]) for (const d of [-1, 1]) { const s = place(x, z); run(s, 60 * 12, (i) => ({ mx: d, buttons: i % 40 < 10 ? BTN.JUMP | BTN.SPRINT : BTN.SPRINT })); const e = level.terrain.valley(s.z); expect(Math.abs(s.x - e.x), `from ${x},${z} heading ${d}`).toBeLessThan(e.w + 1.6); } });
  it('cannot squeeze past a closed gate along the valley edge', () => { for (const [z, floor] of [[148, 5.2], [98, 6.4], [-50, 20]]) for (const side of [-1, 1]) { const v = level.terrain.valley(z + 3), s = place(v.x + side * (v.w - 1), z + 3, floor + 1); run(s, 60 * 14, (i) => ({ mx: side * (i % 120 < 60 ? 0.9 : 0.1), mz: -1, buttons: i % 45 < 14 ? BTN.JUMP | BTN.SPRINT : BTN.SPRINT })); expect(s.z, `gate z=${z} side ${side}`).toBeGreaterThan(z - 0.2); } });
  it('swims in deep water, floats at the surface and can climb back out', () => { const s = place(13, 132, 5.4); run(s, 160); expect(s.mode).toBe(MODE.SWIM); expect(s.y).toBeGreaterThan(3.4); expect(s.y).toBeLessThan(4.3); run(s, 60 * 6, (i) => ({ mx: -1, buttons: i % 60 < 8 ? BTN.JUMP : 0 })); expect(s.mode).toBe(MODE.WALK); expect(s.grounded || s.y > 4.8).toBe(true); });
  it('swimming against an ordinary bank hauls you out without pressing jump', () => { let out = 0; for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, s = createCharacterState([13, 4, 130]); for (let i = 0; i < 600; i++) { run(s, 1, { mx: Math.cos(a), mz: Math.sin(a) }); if (s.grounded && s.y > 4.95 && s.mode === MODE.WALK) { out++; break; } } } expect(out).toBeGreaterThanOrEqual(18); }); // the rest face a cliff or a boulder
  it('is pushed out, never trapped, when a mushroom cap grows or a geyser freezes where it stands', () => {
    for (const id of ['capLowSolid', 'geyserSolid']) {
      const solid = world.solids.find((x) => x.def.id === id), st = world.states.get(id), was = st.on, [cx, , cz] = solid.def.pos, r = solid.def.half[0];
      st.on = false; const s = place(cx + 0.2, cz + 0.1); st.on = true; run(s, 3);
      const out = Math.hypot(s.x - cx, s.z - cz) > r + MOVE.radius - 0.05 || s.y > solid.def.pos[1] + solid.def.half[1] - 0.05; expect(out, `${id}: moved clear (${s.x.toFixed(2)}, ${s.y.toFixed(2)}, ${s.z.toFixed(2)})`).toBe(true);
      const x = s.x, z = s.z; run(s, 60, { mx: 1 }); expect(Math.hypot(s.x - x, s.z - z), `${id}: can walk away afterwards`).toBeGreaterThan(1); st.on = was;
    }
  });
  it('a swimmer is lifted onto ice that freezes around them', () => { const s = place(13, 132, 5.4); run(s, 160); expect(s.mode).toBe(MODE.SWIM); const f = { x: s.x + 0.3, y: s.y + 0.9, z: s.z }; world.setFloe(0, f); run(s, 3); const clear = s.y >= f.y + 0.16 - 0.05 || Math.abs(s.x - f.x) > 1.3 + MOVE.radius - 0.05 || Math.abs(s.z - f.z) > 1.3 + MOVE.radius - 0.05; world.setFloe(0, null); run(s, 2); expect(clear, `at ${s.y.toFixed(2)}, ice top ${(f.y + 0.16).toFixed(2)}`).toBe(true); });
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

describe('steps and slopes', () => {
  let one, body, cx, top = 60; const floor = () => { top += 40; one.sim.world.box([cx, top - 1, 0], [60, 1, 60], 0, { surface: 'stone' }); return top; };
  const stairs = (h, d, n) => { const y = floor(); for (let i = 0; i < n; i++) one.sim.world.box([cx, y + h * (i + 1) / 2, -(3 + d * i + d / 2)], [4, h * (i + 1) / 2, d / 2], 0, { surface: 'stone' }); one.sim.world.box([cx, y + h * n / 2, -(3 + d * n + 6)], [4, h * n / 2, 6], 0, { surface: 'stone' }); return y; };
  const ramp = (deg) => { const y = floor(), a = deg * Math.PI / 180, L = 10; one.sim.world.box([cx, y + Math.sin(a) * L / 2 - Math.cos(a) * 0.5, -3 - Math.cos(a) * L / 2 - Math.sin(a) * 0.5], [4, 0.5, L / 2], 0, { surface: 'stone' }).setRotation({ x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) }); return y; };
  const walk = (y, buttons = 0, n = 100) => { one.sim.world.dirty = true; const s = createCharacterState([cx, y + 0.05, 0]), log = []; for (let i = 0; i < n; i++) { stepCharacter(one.sim.world, body, s, { mx: 0, mz: -1, buttons }, ++t); log.push({ ...s }); } return log; };
  beforeAll(async () => { one = await createSession(); body = one.sim.world.createCharacter(); cx = one.level.terrain.valley(-5).x; });

  it('stairs are climbed at walking pace: no speed boost, no stall, no jump in height', () => {
    for (const [h, d, n] of [[0.15, 0.35, 10], [0.25, 0.4, 8], [0.35, 0.5, 6]]) for (const [buttons, speed] of [[0, MOVE.run], [BTN.SPRINT, MOVE.sprint]]) {
      const y = stairs(h, d, n), log = walk(y, buttons), on = log.filter((s) => s.z < -2.8 && s.z > -3 - d * n), name = `${h} m steps at ${speed}`; expect(log.at(-1).y - y, name).toBeCloseTo(h * n, 1);
      on.forEach((s, i) => { if (!i) return; const v = (on[i - 1].z - s.z) * 60; expect(v, name).toBeLessThan(speed * 1.08); expect(v, name).toBeGreaterThan(speed * 0.7); expect(s.y - on[i - 1].y, name).toBeLessThan(h * 0.8); expect(s.grounded, name).toBe(true); });
    }
  });
  it('anything up to the slope limit can be walked onto from flat ground, and anything steeper cannot', () => {
    for (const deg of [10, 20, 30, 41]) { const log = walk(ramp(deg)), end = log[70]; expect(end.z, `${deg} degrees`).toBeLessThan(-3.9); expect(log.slice(20, 80).every((s) => s.grounded), `${deg} degrees`).toBe(true); }
    for (const deg of [54, 65]) { const y = ramp(deg); expect(walk(y).at(-1).y - y, `${deg} degrees`).toBeLessThan(0.3); }
  });
  it('a ledge too high to step on stops you, but a held jump gets you over its lip without a teleport', () => {
    const y = floor(), h = 2; one.sim.world.box([cx, y + h / 2, -8], [4, h / 2, 5], 0, { surface: 'stone' }); expect(walk(y).at(-1).y - y).toBeLessThan(0.1);
    one.sim.world.dirty = true; const s = createCharacterState([cx, y + 0.05, 0]); let last = s.y, worst = 0; for (let i = 0; i < 120; i++) { stepCharacter(one.sim.world, body, s, { mx: 0, mz: -1, buttons: i > 12 && i < 60 ? BTN.JUMP : 0 }, ++t); worst = Math.max(worst, s.y - last); last = s.y; } expect(s.y - y).toBeCloseTo(h, 1); expect(worst).toBeLessThan(0.3);
  });
});
