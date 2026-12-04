import { beforeEach, describe, expect, it } from 'vitest';
import { BTN, FLOE } from '../../shared/constants/game.js';
import { getLevel } from '../../shared/level-data/index.js';
import { PuzzleSystem } from '../../shared/sim/puzzles.js';
import { moverS, rawPhase, setRate } from '../../shared/sim/movers.js';
import { createSession, playChapter } from './helpers.js';

const level = getLevel('forgotten-forest'); let pz, tick;
const at = (id, dx = 0, dz = 0) => { const p = level.byId.get(id).pos; return { x: p[0] + dx, y: p[1], z: p[2] + dz, fx: 0, fz: -1, carrying: false }; };
const P = (char, sim, o = {}) => ({ id: char, char, sim, aim: [0, -1], pressed: 0, held: 0, active: true, ...o });
const step = (players, n = 1) => { for (let i = 0; i < n; i++) { pz.update(++tick, players); for (const p of players) p.pressed = 0; } return pz.drainEvents(); }, on = (id) => pz.states.get(id).on;
beforeEach(() => { tick = 1; pz = new PuzzleSystem(level, { seed: 7 }); });

describe('puzzle system', () => {
  it('plates follow weight, and stones count as weight', () => { const l = P('luna', at('plateA')); step([l]); expect(on('plateA')).toBe(true); l.sim.x += 5; step([l]); expect(on('plateA')).toBe(false); const p = level.byId.get('plateC').pos; Object.assign(pz.states.get('hearthstone'), { x: p[0], y: p[1], z: p[2] }); step([l]); expect(on('plateC')).toBe(true); });
  it('the threefold gate needs all three and then stays open', () => { const l = P('luna', at('plateA')), s = P('sol', at('plateB')); step([l, s], 5); expect(on('threeSolved')).toBe(false); const p = level.byId.get('plateC').pos; Object.assign(pz.states.get('hearthstone'), { x: p[0], y: p[1], z: p[2] }); step([l, s], 3); expect(on('threeSolved')).toBe(true); l.sim.x += 9; s.sim.x += 9; step([l, s], 300); expect(on('threeSolved')).toBe(true); expect(moverS(level.byId.get('threeGate'), pz.states.get('threeGate'), tick)).toBe(1); });
  it('abilities only work for their owner', () => { const s = P('sol', at('riverIce', 0, 9), { pressed: BTN.ABILITY }); step([s]); expect(on('riverIce')).toBe(false); const l = P('luna', at('riverVine', 0, 1), { pressed: BTN.ABILITY }); step([l]); expect(on('riverVine')).toBe(false); });
  it('the river bridge exists only while both halves hold', () => { const l = P('luna', at('riverIce', 0, 10), { pressed: BTN.ABILITY }), s = P('sol', at('riverVine', 0, 1), { pressed: BTN.ABILITY }); step([l], 2); expect(on('riverBridge')).toBe(false); step([l, s], 2); expect(on('riverBridge')).toBe(true); step([l, s], 60 * 17); expect(on('riverBridge')).toBe(false); });
  it('respects ability cooldown, range and facing', () => { const l = P('luna', at('stoneCrystal', 0, 3), { pressed: BTN.ABILITY, aim: [0, 1] }); step([l]); expect(on('stoneCrystal')).toBe(false); l.pressed = BTN.ABILITY; l.aim = [0, -1]; step([l]); expect(on('stoneCrystal'), 'still cooling down').toBe(false); step([l], 60); l.pressed = BTN.ABILITY; step([l]); expect(on('stoneCrystal')).toBe(true); const far = P('luna', at('stoneCrystal', 0, 30), { pressed: BTN.ABILITY }); pz.reset(tick); step([far]); expect(on('stoneCrystal')).toBe(false); });
  it('runes must be revealed, and a wrong stone restarts the order', () => { const order = pz.states.get('runeSeq').order, tap = (id) => { const s = P('sol', at(id, 0, 2), { pressed: BTN.ABILITY2 }); step([s]); return step([s], 70); }; tap(order[0]); expect(pz.states.get('runeSeq').n).toBe(0); const l = P('luna', at('runeWall', 3, 0), { pressed: BTN.ABILITY2, aim: [-1, 0] }); step([l]); expect(on('runeWall')).toBe(true); tap(order[0]); expect(pz.states.get('runeSeq').n).toBe(1); tap(order[2]); expect(pz.states.get('runeSeq').n).toBe(0); expect(on(order[0])).toBe(false); tap(order[0]); tap(order[1]); tap(order[2]); expect(on('runeSeq')).toBe(true); });
  it('rune order differs between adventures', () => { const s = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => new PuzzleSystem(level, { seed }).states.get('runeSeq').order.join())); expect(s.size).toBeGreaterThan(3); });
  it('the last seal needs two different travellers holding together', () => { for (const id of ['heart1', 'heart2']) pz.states.get(id).on = true; const l = P('luna', at('heart3', -1), { held: BTN.COOP }), s = P('sol', at('heart3', 1)); step([l, s], 400); expect(on('complete')).toBe(false); s.held = BTN.COOP; step([l, s], 200); expect(on('complete')).toBe(true); });
  it('keeps at most three ice floes and melts them', () => { const l = P('luna', { x: 4.4, y: 5.2, z: 130, fx: 1, fz: 0, carrying: false }, { aim: [1, 0] }); for (let i = 0; i < 5; i++) { l.pressed = BTN.ABILITY; step([l], 60); } const n = pz.floes.filter(Boolean).length; expect(n).toBeGreaterThan(0); expect(n).toBeLessThanOrEqual(FLOE.max); step([l], FLOE.life * 60 + 5); expect(pz.floes.every((f) => !f)).toBe(true); });
  it('a dropped or lost stone always comes back', () => { const st = pz.states.get('hearthstone'); Object.assign(st, { x: 500, z: 500 }); step([P('luna', at('plateA'))]); expect(st.x).toBeCloseTo(level.byId.get('hearthstone').pos[0]); st.holder = 'gone'; step([P('luna', at('plateA'))]); expect(st.holder).toBe(''); });
  it('reset clears unfinished work but keeps what is solved', () => { pz.states.get('riverLever').on = true; pz.states.get('gorgeMachine').on = true; pz.reset(tick); expect(on('riverLever')).toBe(true); expect(on('gorgeMachine')).toBe(false); });
  it('checkpoints need both travellers', () => { pz.states.get('twinSolved').on = true; const l = P('luna', at('cp1')), s = P('sol', at('cp1', 60)); step([l, s]); expect(pz.checkpoint).toBe(0); s.sim = at('cp1', 2); step([l, s]); expect(pz.checkpoint).toBe(1); });
  it('movers re-anchor without jumping when their speed changes', () => { const e = level.byId.get('swift'), st = { phase0: 0.2, rate: 1, tick0: 100 }, p = rawPhase(st, 130); setRate(e, st, 130, 0.1); expect(rawPhase(st, 130)).toBeCloseTo(p, 9); expect(rawPhase(st, 190)).toBeCloseTo(p + 0.1, 9); });
});

describe('Chapter 1', () => {
  it('can be completed by two players using inputs alone', async () => { const { sim } = await createSession(); const { steps, events } = playChapter(level, sim); expect(sim.finished).toBe(true); expect(events.filter((e) => e.type === 'solved').length).toBeGreaterThanOrEqual(11); expect(events.filter((e) => e.type === 'checkpoint').map((e) => e.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]); expect(steps.length).toBe(20); });
  for (const [who, idle] of [['Luna', 'sol'], ['Sol', 'luna']]) it(`cannot be started by ${who} alone`, async () => { const { SCRIPT } = await import('../../shared/sim/bot.js'), { sim } = await createSession(), script = SCRIPT.map((s) => ({ ...s, [idle]: { do: 'wait', until: () => false } })); expect(() => playChapter(level, sim, { script, maxTicksPerStep: 60 * 40 })).toThrow(/stuck in "twin gates"/); });
  it('each major puzzle stalls if one partner does nothing', async () => {
    const { SCRIPT } = await import('../../shared/sim/bot.js'), first = { 'threefold gate': 1, river: 2, gorge: 4, 'mushroom grove': 4, 'rune wall': 5, lift: 5, basin: 6, 'first seal': 8 }; const stalls = [];
    for (const [name, cp] of Object.entries(first)) for (const idle of ['luna', 'sol']) { const i = SCRIPT.findIndex((s) => s.name === name), mark = level.checkpoints[cp].index, order = cp === 4 && name === 'gorge' ? 3 : cp, solved = level.entities.filter((e) => e.index < level.checkpoints[order].index && new PuzzleSystem(level).persistent(e) && e.type !== 'collectible').map((e) => e.id); void mark; const { sim } = await createSession({ saved: { checkpoint: order, solved } }); const script = SCRIPT.slice(i, i + (name === 'mushroom grove' ? 3 : 1)).map((s) => ({ ...s, [idle]: { do: 'wait', until: () => true } })); let ok = false; try { playChapter(level, sim, { script, maxTicksPerStep: 60 * 45 }); ok = true; } catch { /* stalled, as intended */ } const goal = { 'threefold gate': 'threeSolved', river: 'riverSolved', gorge: 'gorgeSolved', 'mushroom grove': 'groveSolved', 'rune wall': 'runeSeq', lift: 'liftSolved', basin: 'basinSolved', 'first seal': 'heart1' }[name]; if (ok && sim.puzzles.states.get(goal).on) stalls.push(`${name} solved without ${idle}`); }
    expect(stalls).toEqual([]);
  });
});

it('keeps an occupied plate down across small edge oscillations', () => {
  const plate = level.byId.get('plateA'), p = P('sol', at('plateA', plate.radius - 0.01));
  step([p]);
  p.sim.x += 0.14;
  step([p]);
  expect(on('plateA')).toBe(true);
  p.sim.x += 0.12;
  step([p]);
  expect(on('plateA')).toBe(false);
});

describe('powers need you to be there', () => {
  it('nothing on land answers from more than seven metres, and nothing at all from twelve', () => {
    const over = { riverIce: 1, swiftSlow: 1, basinIce: 1, ringSlow: 1 };
    for (const e of level.entities.filter((x) => ['target', 'obelisk', 'reveal'].includes(x.type))) { const p = pz.posOf(e, tick), char = ['freeze', 'crystal', 'reveal', 'slow'].includes(e.verb) ? 'luna' : 'sol', slot = ['freeze', 'crystal', 'grow'].includes(e.verb) ? 'primary' : 'secondary', from = over[e.id] ? 12 : 7.2; for (let a = 0; a < 6.2; a += 0.8) { const dir = [Math.cos(a), Math.sin(a)], s = { x: p[0] - dir[0] * from, y: p[1], z: p[2] - dir[1] * from }; pz.canSee = null; expect(pz.findTarget(char, slot, s, dir)?.id, e.id).not.toBe(e.id); } }
  });
  it('says so when the target is too far, and does nothing', () => { const s = P('sol', at('gorgeMachine', 0, 9), { pressed: BTN.ABILITY2 }), e = step([s]); expect(on('gorgeMachine')).toBe(false); expect(e.find((x) => x.type === 'cast')).toMatchObject({ ok: false, far: 'gorgeMachine' }); });
  it('cannot be used through a wall', async () => { const { sim } = await createSession(), p = level.byId.get('gateRoot').pos, wall = level.byId.get('solGate').pos[2]; expect(sim.world.canSee({ x: p[0], y: p[1], z: p[2] + 3 }, p)).toBe(true); expect(sim.world.canSee({ x: p[0], y: p[1], z: wall + 1.5 }, p), 'from the far side of the twin wall').toBe(false); });
});
