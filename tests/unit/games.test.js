import { beforeEach, describe, expect, it } from 'vitest';
import { getLevel } from '../../shared/level-data/index.js';
import { PuzzleSystem } from '../../shared/sim/puzzles.js';

const level = getLevel('frozen-peaks'); let pz, tick;
const P = (char, x, z) => ({ id: char, char, sim: { x, y: level.terrain.height(x, z), z, fx: 0, fz: -1, carrying: false }, aim: [0, -1], pressed: 0, held: 0, active: true });
const put = (p, x, z) => Object.assign(p.sim, { x, z, y: level.terrain.height(x, z) });
const step = (players, n = 1) => { const ev = []; for (let i = 0; i < n; i++) { pz.update(++tick, players); ev.push(...pz.drainEvents()); } return ev; };
const st = (id) => pz.states.get(id), e = (id) => level.byId.get(id);
// Start each game with its lantern lit, as when the players have walked there.
const ready = (cp) => { for (let i = 0; i <= cp; i++) st(`cp${i}`).on = true; for (const id of ['meadowRace', 'hollowHares', 'slopeSpirit', 'chuteRace']) if (e(id).requires[0] !== `cp${cp}`) st(id).on = true; };
beforeEach(() => { tick = 1; pz = new PuzzleSystem(level, { seed: 5 }); });

describe('Chapter 2 games', () => {
  it('a race starts from the ring together, counts gates in order and finishes when both are home', () => {
    ready(1); const r = e('meadowRace'), l = P('luna', r.pos[0], r.pos[2]), s = P('sol', r.pos[0] + 1, r.pos[2]);
    expect(st('meadowDrift').on, 'the snowdrift blocks the pass').toBe(true);
    let ev = step([l, s]); expect(ev.some((x) => x.type === 'raceCountdown')).toBe(true);
    ev = step([l, s], 200); expect(ev.some((x) => x.type === 'raceGo')).toBe(true); expect(st(r.id).n).toBe(2);
    put(l, r.gates[2][0], r.gates[2][2]); step([l, s]); expect(st(r.id).order[0], 'a gate out of order does not count').toBe(0);
    for (const g of r.gates) { put(l, g[0], g[2]); step([l, s]); } expect(st(r.id).order[2], 'Luna finished').toBeGreaterThan(0);
    step([l, s], 30); for (const g of r.gates) { put(s, g[0], g[2]); ev = step([l, s]); }
    expect(ev.find((x) => x.type === 'raceDone')?.winner).toBe('luna'); expect(st(r.id).on).toBe(true); step([l, s]); expect(st('meadowDrift').on, 'and the snowdrift melts').toBe(false);
  });
  it('a race that runs out of time goes back to the start, and leaving the ring cancels the countdown', () => {
    ready(9); const r = e('chuteRace'), l = P('luna', r.pos[0], r.pos[2]), s = P('sol', r.pos[0] + 1, r.pos[2]);
    step([l, s], 30); put(s, r.pos[0] + 8, r.pos[2]); expect(step([l, s]).some((x) => x.type === 'raceCancel')).toBe(true);
    put(s, r.pos[0] + 1, r.pos[2]); step([l, s], 200); expect(st(r.id).n).toBe(2);
    put(l, r.pos[0], r.pos[2] - 30); expect(step([l, s], 60 * (r.time + 1)).some((x) => x.type === 'raceFail')).toBe(true); expect(st(r.id).n, 'back to waiting at the ring').toBe(0); expect(st(r.id).on).toBe(false);
  });
  it('hares run from whoever is closest, are caught by touch, and must all be caught in time', () => {
    ready(2); const h = e('hollowHares'), hare = e('hare0'), l = P('luna', h.pos[0], h.pos[2]), s = P('sol', h.pos[0] + 30, h.pos[2] + 30);
    expect(step([l, s]).some((x) => x.type === 'herdStart')).toBe(true);
    const c = st('hare0'); put(l, c.x + 3, c.z); const d0 = Math.hypot(c.x - l.sim.x, c.z - l.sim.z); step([l, s], 20); expect(Math.hypot(c.x - l.sim.x, c.z - l.sim.z), 'it ran away').toBeGreaterThan(d0 + 1);
    for (let i = 0; i < 6; i++) { const q = st(`hare${i}`); put(i % 2 ? s : l, q.x, q.z); step([l, s]); } expect(st(h.id).on).toBe(true);
    pz = new PuzzleSystem(level, { seed: 5 }); ready(2); put(l, h.pos[0], h.pos[2]); step([l, s]); put(s, h.pos[0] + 40, h.pos[2] + 40); put(l, st('hare1').x, st('hare1').z); step([l, s]); put(l, h.pos[0] + 40, h.pos[2] + 40);
    expect(step([l, s], 60 * (h.time + 1)).some((x) => x.type === 'herdFail')).toBe(true); expect(st('hare1').on, 'caught hares come back too').toBe(false); expect(st('hare0').x).toBeCloseTo(hare.pos[0]);
  });
  it('the wind spirit flies from one of you, and is caught only by both together', () => {
    ready(6); const w = e('slopeSpirit'), sp = st(w.id), l = P('luna', sp.x, sp.z + 4), s = P('sol', sp.x + 40, sp.z);
    expect(step([l, s]).some((x) => x.type === 'spiritFlee')).toBe(true); step([l, s], 60 * 6); expect(sp.rate, 'it settles at the next stone').toBe(0); expect(sp.n).toBe(w.rests[1]);
    put(l, sp.x - 5, sp.z); put(s, sp.x + 5, sp.z); expect(step([l, s]).some((x) => x.type === 'spiritFlee'), 'not while both are close').toBe(false);
    put(l, sp.x - 1.5, sp.z); put(s, sp.x + 1.5, sp.z); expect(step([l, s]).some((x) => x.type === 'spiritCaught')).toBe(true); expect(sp.on).toBe(true);
  });
  it('the chapter can only be walked in order: each lantern waits for the game before it', () => {
    for (const [cp, game] of [['cp2', 'meadowRace'], ['cp3', 'hollowHares'], ['cp7', 'slopeSpirit'], ['cp10', 'chuteRace'], ['cp12', 'ruinsSpirit']]) expect(e(cp).requires).toContain(game);
  });
});
