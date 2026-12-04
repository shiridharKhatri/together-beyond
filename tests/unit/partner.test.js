import { beforeEach, describe, expect, it } from 'vitest';
import { BTN, MODE } from '../../shared/constants/game.js';
import { LOADS, PARTNER, PARTNER_KINDS } from '../../shared/constants/partner.js';
import { MSG, validators } from '../../shared/protocol/messages.js';
import { createCharacterState } from '../../shared/sim/character.js';
import { findLedge, mark, whyNot } from '../../shared/sim/partner.js';
import { createSession, feed } from './helpers.js';

let sim, world, a, b, host, log, top = 60, X; const Z = 0;
beforeEach(async () => { const one = await createSession(); sim = one.sim; world = sim.world; X = one.level.terrain.valley(-5).x; top = 60; world.box([X, top - 1, Z], [60, 1, 60], 0, { surface: 'stone' }); world.dirty = true; [a, b] = ['A', 'B'].map((i) => sim.players.get(i)); host = sim.partner; log = []; put(a, X, Z + 1); put(b, X, Z - 1); run(20); });
const put = (p, x, z, y = top) => Object.assign(p.sim, createCharacterState([x, y + 0.03, z]), { fx: 0, fz: 1, tick: sim.tick });
/** Run ticks with inputs for each player; records events and every position. */
function run(n, ia = {}, ib = {}, each) { for (let i = 0; i < n; i++) { feed(sim, 'A', typeof ia === 'function' ? ia(i) : ia); feed(sim, 'B', typeof ib === 'function' ? ib(i) : ib); const before = [a, b].map((p) => [p.sim.x, p.sim.y, p.sim.z]); log.push(...sim.step()); each?.(i, before); } }
const until = (f, n = 600, ia, ib, each) => { let i = 0; for (; i < n && !f(); i++) run(1, ia, ib, each); expect(f(), `gave up in phase ${host.pair?.phase}, events ${JSON.stringify(log.filter((e) => e.type === 'partner'))}`).toBeTruthy(); return i; };
const agree = (kind) => { expect(host.ask('A', kind), kind).toBe(''); run(2); expect(host.answer('B', true), kind).toBe(''); }, gap = () => Math.hypot(a.sim.x - b.sim.x, a.sim.z - b.sim.z), ops = () => log.filter((e) => e.type === 'partner').map((e) => e.op), move = (mx, mz, buttons = 0) => ({ mx, mz, buttons });
const jumpiest = () => { let worst = 0; return [(i, before) => { [a, b].forEach((p, k) => { worst = Math.max(worst, Math.hypot(p.sim.x - before[k][0], p.sim.y - before[k][1], p.sim.z - before[k][2])); }); }, () => worst]; };

describe('asking and answering', () => {
  it('nothing happens until the other player agrees, and no means no', () => {
    expect(host.ask('A', 'hug')).toBe(''); run(60, move(1, 0)); expect(host.pair.phase).toBe('ask'); expect(a.sim.x).toBeGreaterThan(X + 1); expect(host.answer('A', true)).not.toBe(''); // you cannot accept for someone else
    host.answer('B', false); expect(host.pair).toBe(null); expect(host.ask('A', 'hug')).toBe('soon'); run(200); put(a, X, Z + 1); run(5); expect(host.ask('A', 'hug')).toBe('');
  });
  it('requests expire, can be withdrawn, and end when you wander off', () => { host.ask('A', 'dance'); run(60 * 12 + 5); expect(host.pair).toBe(null); host.ask('A', 'dance'); host.stop('A'); expect(host.pair).toBe(null); host.ask('A', 'dance'); run(120, move(1, 0)); expect(host.pair).toBe(null); expect(ops()).toEqual(expect.arrayContaining(['expired', 'withdrawn', 'apart'])); });
  it('asking for the same thing at the same time is a yes', () => { host.ask('A', 'hug'); host.ask('B', 'hug'); expect(host.pair.phase).toBe('approach'); });
  it('refuses when it makes no sense', () => {
    const s = (o = {}) => ({ ...a.sim, ...o }), t = (o = {}) => ({ ...b.sim, ...o }); expect(whyNot(world, 'hug', s(), t({ x: X + 9 }))).toBe('far'); expect(whyNot(world, 'hug', s(), t({ y: top + 2 }))).toBe('level'); expect(whyNot(world, 'hug', s({ carrying: true }), t())).toBe('hands'); expect(whyNot(world, 'hands', s({ mode: MODE.SWIM }), t())).toBe('water'); expect(whyNot(world, 'hug', s({ grounded: false }), t())).toBe('ground'); expect(whyNot(world, 'sit', s({ ground: 0 }), t())).toBe('platform'); expect(whyNot(world, 'catch', s(), t())).toBe('above'); expect(whyNot(world, 'climb', s(), t())).toBe('ledge'); expect(whyNot(world, 'hug', s(), t(), { phase: 'hold' })).toBe('busy');
  });
  it('the wire only carries known requests', () => { const ok = validators[MSG.PARTNER]; expect([['ask', 'hug'], ['yes'], ['no'], ['stop']].every(ok)).toBe(true); for (const bad of [null, 'ask', ['ask'], ['ask', 'punch'], ['yes', 'hug'], ['ask', 'hug', 1], [{}], []]) expect(ok(bad)).toBeFalsy(); });
});

describe('moments on the spot', () => {
  for (const kind of PARTNER_KINDS.filter((k) => PARTNER[k].type === 'scene')) it(`${kind}: both walk to their marks, play it through and are free again`, () => {
    const [each, worst] = jumpiest(); put(b, X + 1.4, Z + 2.2); run(10); agree(kind); until(() => host.pair?.phase === 'scene', 260, {}, {}, each); expect(gap()).toBeGreaterThan(0.6); run(20, {}, {}, each);
    const m = mark(host.pair, 'A', 0); expect(Math.hypot(m.x - a.sim.x, m.z - a.sim.z)).toBeLessThan(0.2); if (PARTNER[kind].loop) { run(400, {}, {}, each); expect(host.pair.phase).toBe('scene'); for (const p of [a, b]) { const q = mark(host.pair, p.id, (sim.tick - host.pair.t0) / 60); expect(Math.hypot(q.x - p.sim.x, q.z - p.sim.z), `${p.id} keeps up`).toBeLessThan(0.22); } run(14, {}, move(1, 0), each); } else until(() => !host.pair, 300, {}, {}, each); expect(host.pair).toBe(null); expect(worst(), 'no teleports').toBeLessThan(0.1); const x = a.sim.x; run(20, move(1, 0)); expect(a.sim.x - x).toBeGreaterThan(0.8);
  });
  it('either player can break off a moment by moving or jumping', () => { for (const [i, j] of [[move(0, 0, BTN.JUMP), {}], [{}, move(1, 0)]]) { put(a, X, Z + 1); put(b, X, Z - 1); run(5); agree('hug'); until(() => host.pair?.phase === 'scene'); run(60); run(14, i, j); expect(host.pair).toBe(null); run(30); } });
  it('needs room: not on a narrow post', () => { world.box([X, top + 20, Z], [0.6, 1, 0.6], 0, { surface: 'stone' }); world.dirty = true; put(a, X - 0.2, Z, top + 21); put(b, X + 0.2, Z, top + 21); run(10); expect(whyNot(world, 'dance', a.sim, b.sim)).toBe('room'); expect(host.ask('A', 'dance')).toBe('room'); });
});

describe('walking hand in hand', () => {
  it('the partner keeps to one side through walking, running, turning and jumping', () => {
    put(a, X - 9, Z + 1); put(b, X - 9, Z - 1); run(5); agree('hands'); run(90); expect(host.pair.phase).toBe('hold'); let far = 0, near = 9; const watch = () => { far = Math.max(far, gap()); near = Math.min(near, gap()); }; run(120, move(0.45, 0), {}, watch); run(120, move(1, 0), {}, watch); run(90, move(0, 1), {}, watch); run(90, move(0.7, -0.7, BTN.SPRINT), {}, watch); expect(far).toBeLessThan(1.5); expect(near).toBeGreaterThan(0.6); expect(Math.hypot(a.sim.vx, a.sim.vz)).toBeLessThan(LOADS.hands.sprint + 0.2);
    run(60, move(1, 0)); let up = 0; run(40, (i) => move(1, 0, i < 20 ? BTN.JUMP : 0), {}, () => { up = Math.max(up, Math.min(a.sim.y, b.sim.y) - top); }); expect(up, 'both jump').toBeGreaterThan(0.8); expect(host.pair?.kind).toBe('hands');
  });
  it('follows through a gap too narrow for two, and around a pillar', () => {
    for (const s of [-1, 1]) world.box([X - 3, top + 1, Z + 1 + s * 2.6], [1.5, 1, 2], 0, { surface: 'stone' }); world.box([X + 2, top + 1, Z + 2.2], [0.4, 1, 0.4], 0, { surface: 'stone' }); world.dirty = true; put(a, X - 8, Z + 1); put(b, X - 8, Z - 1); run(5); agree('hands'); run(90, move(0.3, 0)); for (let i = 0; i < 260; i++) run(1, move(1, Math.max(-0.5, Math.min(0.5, Z + 1 - a.sim.z)))); expect(a.sim.x).toBeGreaterThan(X + 3); expect(host.pair?.kind, 'still together').toBe('hands'); expect(gap()).toBeLessThan(1.6);
  });
  it('whoever wants to walk takes the lead', () => { agree('hands'); run(60); const x = b.sim.x; run(90, {}, move(1, 0)); expect(host.pair.lead).toBe('B'); expect(b.sim.x - x).toBeGreaterThan(2); expect(gap()).toBeLessThan(1.5); });
  it('lets go when pulled apart, on request, when picking something up, or at the water', () => {
    agree('hands'); run(60); world.box([X + 3, top + 2, Z], [0.4, 2, 60], 0, { surface: 'stone' }); world.dirty = true; b.sim.x = X + 4.4; run(20); expect(host.pair).toBe(null);
    put(a, X - 5, Z + 1); put(b, X - 5, Z - 1); run(5); agree('hands'); run(40); host.stop('B'); expect(host.pair).toBe(null); run(5); agree('hands'); run(40); a.sim.mode = MODE.SWIM; host.update(sim.tick); expect(host.pair).toBe(null);
  });
});

describe('carrying', () => {
  for (const kind of ['piggyback', 'carry']) it(`${kind}: up, along at a believable pace, and gently down again`, () => {
    const [each, worst] = jumpiest(); agree(kind); until(() => host.pair?.phase === 'hold', 400, {}, {}, each); expect(gap()).toBeLessThan(0.01); const x = a.sim.x; run(180, move(1, 0), move(0, 1), each); const v = Math.hypot(a.sim.vx, a.sim.vz); expect(v).toBeCloseTo(LOADS[kind].run, 1); expect(a.sim.x - x).toBeGreaterThan(8); expect(gap()).toBeLessThan(0.01); run(120, move(1, 0, BTN.SPRINT), {}, each); expect(Math.hypot(a.sim.vx, a.sim.vz)).toBeLessThan(LOADS[kind].sprint + 0.1);
    host.stop('A'); until(() => !host.pair, 120, {}, {}, each); expect(gap()).toBeGreaterThan(0.7); expect(b.sim.grounded).toBe(true); expect(worst(), 'no teleports').toBeLessThan(0.12); run(10); run(20, {}, move(0, 1)); expect(b.sim.z).toBeGreaterThan(Z + 0.5);
  });
  it('the rider can hop off, and hands are full meanwhile', () => { agree('piggyback'); until(() => host.pair?.phase === 'hold'); run(5, move(0, 0, BTN.INTERACT | BTN.ABILITY)); expect(a.pressed | a.held).toBe(0); run(3, {}, move(0, 0, BTN.JUMP)); expect(host.pair.phase).toBe('exit'); until(() => !host.pair); });
  it('a low ceiling stops someone with a rider, but not someone alone', () => { world.box([X + 8, top + 2.6, Z], [2, 0.5, 8], 0, { surface: 'stone' }); world.dirty = true; agree('piggyback'); until(() => host.pair?.phase === 'hold'); run(240, move(1, 0)); expect(a.sim.x).toBeLessThan(X + 6); host.stop('A'); until(() => !host.pair); run(240, move(1, 0)); expect(a.sim.x).toBeGreaterThan(X + 9); });
  it('never carries anyone over a wall or into one when set down', () => { world.box([X + 2, top + 2, Z], [0.5, 2, 20], 0, { surface: 'stone' }); world.dirty = true; agree('carry'); until(() => host.pair?.phase === 'hold'); run(120, move(1, 0)); host.stop('A'); until(() => !host.pair); run(5); for (const p of [a, b]) { expect(p.sim.x).toBeLessThan(X + 1.3); expect(world.headroom(p.sim.x, p.sim.y + 0.02, p.sim.z, 1.74, 0.28)).toBe(true); } });
  it('is dropped safely by a respawn, a cut scene or a lost connection', () => {
    for (const stop of [() => sim.respawn(a, 'test'), () => sim.startCinematic('intro'), () => sim.setActive('B', false)]) { sim.setActive('B', true); sim.cinematic = null; for (const p of [a, b]) p.sim.frozen = false; put(a, X, Z + 1); put(b, X, Z - 1); run(10); agree('carry'); until(() => host.pair?.phase === 'hold'); stop(); expect(host.pair).toBe(null); run(3); for (const p of [a, b]) expect(Number.isFinite(p.sim.x + p.sim.y + p.sim.z)).toBe(true); }
    sim.setActive('B', true); expect(host.ask('A', 'nonsense')).toBe('busy');
  });
});

describe('helping each other up and down', () => {
  const ledge = (h) => { world.box([X, top + h / 2, Z - 6], [6, h / 2, 3], 0, { surface: 'stone' }); world.dirty = true; };
  it('a boost gets the partner onto a ledge, then a hand from above brings the helper up', () => {
    ledge(2.3); put(a, X - 0.7, Z - 2); put(b, X + 0.4, Z - 1.6); a.sim.fz = -1; run(10); const [each, worst] = jumpiest(); agree('climb'); until(() => !host.pair, 600, {}, {}, each); expect(b.sim.y - top).toBeCloseTo(2.3, 1); expect(a.sim.y - top).toBeLessThan(0.1); run(30); expect(b.sim.grounded).toBe(true); b.sim.z = Z - 3.6; run(5);
    expect(host.ask('B', 'climb')).toBe(''); host.answer('A', true); until(() => !host.pair, 600, {}, {}, each); expect(a.sim.y - top).toBeCloseTo(2.3, 1); expect(worst(), 'no teleports').toBeLessThan(0.16);
  });
  it('does not reach higher than a jump with a ledge grab already can, nor past an obstacle', () => { ledge(2.9); put(a, X - 0.7, Z - 2); put(b, X + 0.4, Z - 1.6); a.sim.fz = -1; run(5); expect(findLedge(world, a.sim, b.sim)).toBe(null); });
  it('catches a partner who jumps down, and carries on from there', () => {
    world.box([X, top + 1.5, Z - 5], [3, 1.5, 2], 0, { surface: 'stone' }); world.dirty = true; put(a, X + 0.3, Z - 0.8); put(b, X, Z - 3.6, top + 3); run(10); agree('catch'); expect(host.pair.phase).toBe('ready'); run(40); expect(b.sim.y - top).toBeCloseTo(3, 1); until(() => ops().includes('caught'), 200, {}, (i) => move(0, 1, BTN.JUMP)); until(() => host.pair?.phase === 'hold', 60); run(2); expect(host.pair.kind).toBe('carry'); expect(gap()).toBeLessThan(0.05); run(60, move(1, 0)); host.stop('B'); until(() => !host.pair);
  });
});
