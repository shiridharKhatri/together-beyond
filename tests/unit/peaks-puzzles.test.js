import { beforeEach, describe, expect, it } from 'vitest';
import { BTN } from '../../shared/constants/game.js';
import { getLevel } from '../../shared/level-data/index.js';
import { PuzzleSystem } from '../../shared/sim/puzzles.js';
import { moverPos } from '../../shared/sim/movers.js';

// The puzzles of Chapter 2's seven stops, rule by rule. Each player stands where a person would and presses the button.
const level = getLevel('frozen-peaks'); let pz, tick;
const e = (id) => level.byId.get(id), st = (id) => pz.states.get(id), on = (id) => st(id).on;
const near = (id, dx = 0, dz = 0, dy = 0) => { const p = e(id).pos; return { x: p[0] + dx, y: p[1] + dy, z: p[2] + dz, fx: 0, fz: -1, carrying: false }; };
const P = (char, sim, aim = [0, -1]) => ({ id: char, char, sim, aim, pressed: 0, held: 0, active: true });
const step = (players, n = 1) => { const ev = []; for (let i = 0; i < n; i++) { pz.update(++tick, players); for (const p of players) p.pressed = 0; ev.push(...pz.drainEvents()); } return ev; };
const press = (p, button, players = [p]) => { p.pressed = button; return step(players); };
const lit = (n) => { for (let i = 0; i <= n; i++) st(`cp${i}`).on = true; };
const at = (id, t = tick) => moverPos(e(id), st(id), t);
/** Aim straight at a target from beside it. */
const facing = (p, id) => { const q = e(id).pos, dx = q[0] - p.sim.x, dz = q[2] - p.sim.z, d = Math.hypot(dx, dz) || 1; p.aim = [dx / d, dz / d]; return p; };
beforeEach(() => { tick = 1; pz = new PuzzleSystem(level, { seed: 3 }); });

describe('Chapter 2 puzzles', () => {
  it('the lake is too cold to swim, and the island raises its bridge only with both powers', () => {
    const w = e('lakeWater'); expect(pz.hazardAt({ x: 0, y: w.pos[1] - 1.1, z: w.pos[2] + 8 }, tick), 'swimming sends you back').toBeTruthy();
    const l = facing(P('luna', near('lakeCrystal', 1.5, 0.5)), 'lakeCrystal'), s = facing(P('sol', near('lakeEngine', -1.5, 0.5)), 'lakeEngine');
    press(l, BTN.ABILITY, [l, s]); expect(on('lakeOpen')).toBe(false); step([l, s], 70); press(s, BTN.ABILITY2, [l, s]); expect(on('lakeOpen')).toBe(true);
    step([l, s], 60 * 4); expect(at('lakeBridge')[1]).toBeCloseTo(e('lakeBridge').b[1], 2);
  });
  it('the mill bridge rises with the wheel and holds while someone is on it; the log hurts and Stillness slows it', () => {
    lit(3); const s = facing(P('sol', near('millWheel', 1.5, 1)), 'millWheel'); press(s, BTN.ABILITY2); step([s], 60 * 3); const b = e('millBridge');
    expect(at('millBridge')[1]).toBeCloseTo(b.b[1], 2);
    const l = P('luna', { x: b.b[0], y: b.b[1] + 0.3, z: b.b[2] + 2, fx: 0, fz: -1 }); step([s, l], 60 * 26); expect(on('millWheel'), 'the wheel has stopped').toBe(false); expect(at('millBridge')[1], 'but the bridge waits for Luna').toBeCloseTo(b.b[1], 2);
    l.sim.z += 20; step([s, l], 60 * 4); expect(at('millBridge')[1]).toBeLessThan(b.b[1] - 1);
    const log = at('millLog'); expect(pz.hazardAt({ x: log[0], y: log[1], z: log[2] }, tick)?.id).toBe('millLogHit'); expect(pz.hazardAt({ x: log[0], y: log[1], z: log[2] + 4 }, tick)).toBeFalsy();
    const fast = st('millLog').rate; const ln = facing(P('luna', near('millWheel', 3, -2)), 'millSlow'); ln.aim = [0, -1]; Object.assign(ln.sim, { x: at('millLog')[0], z: at('millLog')[2] + 5 }); press(ln, BTN.ABILITY2); step([ln]); expect(Math.abs(st('millLog').rate)).toBeLessThan(Math.abs(fast) / 3);
  });
  it('in the caves moss grows only in light, and the ice door melts only with light and heat together', () => {
    lit(4); const s = facing(P('sol', near('caveMoss', 0, 2)), 'caveMoss'), l = facing(P('luna', near('caveCrystalA', 0, 2)), 'caveCrystalA');
    expect(press(s, BTN.ABILITY).some((x) => x.type === 'refused'), 'no light yet').toBe(true); expect(on('caveMoss')).toBe(false);
    press(l, BTN.ABILITY, [l, s]); step([l, s], 70); press(s, BTN.ABILITY, [l, s]); expect(on('caveMoss')).toBe(true); expect(on('caveClimb')).toBe(true);
    const sb = facing(P('sol', near('caveBrazier', 0, 2)), 'caveBrazier'), lb = facing(P('luna', near('caveCrystalB', 0, 2)), 'caveCrystalB');
    press(sb, BTN.ABILITY2, [sb, lb]); expect(on('caveDoor'), 'heat alone is not enough').toBe(true); press(lb, BTN.ABILITY, [sb, lb]); expect(on('caveDoor')).toBe(false); step([sb, lb], 60 * 13); expect(on('caveDoor'), 'and it freezes again').toBe(true);
  });
  it('the echo chamber opens for the stones in the order the revealed wall shows', () => {
    lit(5); const order = st('echoSeq').order; expect(order).toHaveLength(4);
    const l = facing(P('luna', near('echoWall', 3, 0)), 'echoWall'); press(l, BTN.ABILITY2);
    for (const id of order) { const s = facing(P('sol', near(id, 0, 2)), id); press(s, BTN.ABILITY2, [l, s]); step([l, s], 70); }
    expect(on('echoSeq')).toBe(true); step([l], 60 * 3); expect(at('echoGate')[1]).toBeCloseTo(e('echoGate').b[1], 2);
  });
  it('the gondola needs the spirit’s key, the engine, the brake and both aboard', () => {
    lit(7); const s = facing(P('sol', near('gondolaEngine', 1.5, 1)), 'gondolaEngine'), l = facing(P('luna', near('gondolaBrake', -1.5, 1)), 'gondolaBrake');
    expect(press(s, BTN.ABILITY2).some((x) => x.type === 'refused'), 'no key yet').toBe(true); st('slopeSpirit').on = true; step([s], 70);
    press(s, BTN.ABILITY2, [l, s]); press(l, BTN.ABILITY, [l, s]); step([l, s], 5); expect(on('gondolaGo'), 'nobody aboard yet').toBe(false);
    const g = e('gondola'); for (const p of [l, s]) Object.assign(p.sim, { x: g.a[0] + (p === l ? -1 : 1), y: g.a[1] + 0.25, z: g.a[2] }); step([l, s], 3); expect(on('gondolaGo')).toBe(true);
    step([l, s], 60 * 13); expect(at('gondola')[2]).toBeCloseTo(g.b[2], 1);
  });
  it('the cliff bridge needs the anchor, which only Sol’s climbing vine can reach, and the bridge vine', () => {
    lit(8); const s = facing(P('sol', near('cliffClimbVine', 1.2, 1)), 'cliffClimbVine'); press(s, BTN.ABILITY); expect(on('cliffClimb')).toBe(true);
    const below = facing(P('luna', near('cliffAnchor', 3.5, 1, -6.5)), 'cliffAnchor'); step([below], 70); press(below, BTN.ABILITY); expect(on('cliffAnchor'), 'out of reach from the path').toBe(false);
    const top = facing(P('luna', near('cliffAnchor', 1, 1, 0)), 'cliffAnchor'); step([top], 70); press(top, BTN.ABILITY); expect(on('cliffAnchor')).toBe(true);
    const s2 = facing(P('sol', near('cliffVine', 0, 2)), 'cliffVine'); step([s2], 70); press(s2, BTN.ABILITY, [top, s2]); expect(on('cliffOpen')).toBe(true); step([s2], 60 * 4); expect(at('cliffBridge')[1]).toBeCloseTo(e('cliffBridge').b[1], 2);
  });
  it('the sky stones sleep until kindled, and Stillness slows them', () => {
    lit(10); step([], 60); const y0 = at('skyStone1')[1]; step([], 60); expect(at('skyStone1')[1], 'asleep').toBe(y0);
    const s = facing(P('sol', near('stairsKindle', 0, 2)), 'stairsKindle'); press(s, BTN.ABILITY2); step([s], 30); expect(at('skyStone1')[1]).not.toBe(y0); const fast = Math.abs(st('skyStone1').rate);
    const l = P('luna', { x: at('skyStone1')[0], y: e('stairsKindle').pos[1], z: at('skyStone1')[2] + 6, fx: 0, fz: -1 }); press(l, BTN.ABILITY2); step([l]); expect(Math.abs(st('skyStone1').rate)).toBeLessThan(fast / 3);
    const top = e('skyStone3').b[1] + 0.25; expect(top, 'the top stone reaches the plateau').toBeGreaterThanOrEqual(level.terrain.height(0, -300) - 0.2);
  });
  it('snowballs on the avalanche run move, and knock you back wherever they are', () => {
    step([], 1); const a = at('ball0'); step([], 100); const b = at('ball0'); expect(Math.abs(b[0] - a[0])).toBeGreaterThan(1); expect(pz.hazardAt({ x: b[0], y: b[1], z: b[2] }, tick)?.id).toBe('ballHit0');
  });
});
