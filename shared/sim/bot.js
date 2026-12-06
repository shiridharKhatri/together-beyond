import { BTN } from '../constants/game.js';

/**
 * Scripted co-op playthrough of Chapter 1 expressed as player inputs only. Used by unit tests (headless, fast)
 * and by the browser end-to-end test (two real clients), so "the chapter can be finished" is checked, not assumed.
 *
 * Each step: { luna: action, sol: action } – both run in parallel and the step ends when both report done.
 */
const Z = { arrival: [0, 176], meet: [0, 132], gate: [14, 104], river: [14, 81], gorge: [-6, 42], grove: [-6, 14], ruins: [6, -26], lift: [6, -60], falls: [-10, -86], basin: [-10, -108], glade: [0, -176] };
const at = (zone, ...pts) => pts.map(([x, z]) => [Z[zone][0] + x, Z[zone][1] + z]);

export const go = (zone, ...pts) => ({ do: 'go', path: at(zone, ...pts) });
const run = (zone, ...pts) => ({ do: 'go', path: at(zone, ...pts), sprint: true });
const use = (btn, zone, target, until) => ({ do: 'press', btn, face: at(zone, target)[0], until });
const wait = (until) => ({ do: 'wait', until });
const jumpTo = (zone, target, o = {}) => ({ do: 'jump', target: at(zone, target)[0], ...o });
const seq = (...steps) => ({ do: 'seq', steps });
const on = (id) => (v) => v.on(id), off = (id) => (v) => !v.on(id);
const Q = BTN.ABILITY, R = BTN.ABILITY2, E = BTN.INTERACT, F = BTN.COOP;

const hopStones = (side) => go('arrival', [side * 14, 10], [side * 15, 4]);
/** Solve the rune order the way players do: read what Luna's reveal shows. */
const runeStone = (n) => ({ do: 'rune', n });
const RUNE_POS = { obMoon: [9, 9], obSun: [13, -7], obLeaf: [-5, -15], obWave: [-6, 10] };

export const SCRIPT = [
  { name: 'twin gates', luna: seq(hopStones(-1), go('arrival', [-13, -8]), go('arrival', [-14, -14], [-8, -19]), wait(on('gateRoot'))), sol: seq(hopStones(1), go('arrival', [13, -8]), go('arrival', [14, -20]), wait((v) => v.moverAt('solGate', 1)), go('arrival', [14, -32], [10, -33]), use(Q, 'arrival', [8, -34], on('gateRoot'))) },
  { name: 'meeting', luna: seq(go('arrival', [-14, -18]), wait((v) => v.moverAt('lunaGate', 1)), go('arrival', [-14, -32]), go('meet', [-3, 3])), sol: go('meet', [3, 3]) },
  { name: 'threefold gate', luna: seq(go('meet', [5, -10]), go('gate', [-4, 14]), { do: 'refresh', btn: Q, face: at('gate', [-5, 17])[0], until: (v) => v.held('hearthstone') }, go('gate', [-7, 2])), sol: seq(go('meet', [5, -8]), go('gate', [-6, 14], [-9, 10.5]), wait((v) => v.moverAt('alcoveDoor', 1)), go('gate', [-10, 13.6]), use(E, 'gate', [-10, 15], (v) => v.carrying('sol')), go('gate', [-10, 11], [-1, 8.6]), use(E, 'gate', [0, 8], (v) => !v.carrying('sol')), go('gate', [7, 2])) },
  { name: 'gate opens', luna: seq(wait((v) => v.moverAt('threeGate', 1)), go('gate', [-1, -1], [0, -9]), go('river', [-2, 12])), sol: seq(wait((v) => v.moverAt('threeGate', 1)), go('gate', [1, -1], [0, -8]), go('river', [2, 12])) },
  { name: 'river', luna: seq(go('river', [-0.8, 10.4]), wait(on('riverVine')), use(Q, 'river', [0, 0], on('riverIce')), run('river', [0, 8], [0, -10.4], [-3, -11]), use(E, 'river', [-3.6, -11], on('riverLever'))), sol: seq(go('river', [2, 11.5]), use(Q, 'river', [3.6, 10.6], on('riverVine')), wait(on('riverBridge')), run('river', [0, 9], [0, -10.5])) },
  { name: 'gorge approach', luna: go('gorge', [5, 22], [0, 18.5]), sol: go('gorge', [6, 22], [2, 19]) },
  { name: 'gorge', luna: seq(go('gorge', [0, 16.4]), wait((v) => v.on('gorgeMachine') && v.moverAt('ferry', 0)), jumpTo('gorge', [0, 12.4]), wait((v) => v.moverAt('ferry', 1)), go('gorge', [0, -1.4]), use(R, 'gorge', [0, -6.5], on('swiftSlow')), wait((v) => v.near('swift', 0, 1.2)), jumpTo('gorge', [0, -6]), jumpTo('gorge', [0, -12.6], { edge: 42 - 7.6 }), go('gorge', [0, -18], [4, -18.4]), use(E, 'gorge', [4.5, -19], on('gorgeLever'))), sol: seq(go('gorge', [4, 19]), use(R, 'gorge', [5.5, 19.5], on('gorgeMachine')), wait((v) => v.moverAt('gorgeBridge', 1)), go('gorge', [8, 18], [8, -18], [1, -20])) },
  { name: 'mushroom grove', luna: seq(go('grove', [4, 4], [5, 0.6]), use(Q, 'grove', [5.9, -2.6], on('geyser'))), sol: seq(go('grove', [-2, 8.2]), use(Q, 'grove', [-2, 5], on('capLow'))) },
  { name: 'grove climb (Sol)', luna: { do: 'refresh', btn: Q, zone: 'grove', face: at('grove', [5.9, -2.6])[0], id: 'geyser', until: on('cliffVine') }, sol: seq(climbGrove(), go('grove', [4, -14.5]), use(Q, 'grove', [5, -13], on('cliffVine'))) },
  { name: 'vine climb (Luna)', luna: seq(go('grove', [5, -5.5]), { do: 'climb', dir: [0, -1], past: 14 - 12 }, go('ruins', [-6, 20])), sol: go('ruins', [-4, 20]) },
  { name: 'rune wall', luna: seq(go('ruins', [-6, 5], [-9, -3]), { do: 'refresh', btn: R, face: at('ruins', [-13, -4])[0], id: 'runeWall', until: on('runeSeq') }), sol: seq(go('ruins', [2, 5]), wait(on('runeWall')), runeStone(0), runeStone(1), runeStone(2)) },
  { name: 'ruins gate', luna: seq(wait((v) => v.moverAt('ruinsGate', 1)), go('ruins', [-2, -12], [0, -22], [0, -27]), go('lift', [-1.5, -0.5])), sol: seq(wait((v) => v.moverAt('ruinsGate', 1)), go('ruins', [2, -12], [0, -21], [0, -26]), go('lift', [1.5, -0.5])) },
  { name: 'lift', luna: seq(use(Q, 'lift', [-4.4, 1.5], on('liftCrystal')), wait((v) => v.moverAt('lift', 1)), go('lift', [-0.8, -4], [0, -8]), go('falls', [11, 13])), sol: seq(use(R, 'lift', [4.4, 1.5], on('liftMachine')), wait((v) => v.moverAt('lift', 1)), go('lift', [0.8, -4], [0, -8.5]), go('falls', [13, 14])) },
  { name: 'waterfall', luna: seq(go('falls', [4, 8], [0, 4]), use(Q, 'falls', [0, 0], on('curtainIce')), run('falls', [0, -5]), go('basin', [-1, 11])), sol: seq(go('falls', [5, 9], [1, 5]), wait(on('curtainIce')), run('falls', [0, -5]), go('basin', [1.5, 11.5])) },
  { name: 'basin', luna: seq(go('basin', [-1, 9.4]), wait(on('basinFull')), use(Q, 'basin', [0, -0.5], on('basinIce')), run('basin', [-1, 6], [-2, -7.6]), jumpTo('basin', [-2, -11.2]), go('basin', [-3.6, -12]), use(E, 'basin', [-4, -12.5], on('basinLever'))), sol: seq(go('basin', [4, 10.6]), use(R, 'basin', [6, 11], on('basinMachine')), wait((v) => v.on('basinLever') && v.moverAt('basinBridge', 1)), go('basin', [5, 9], [5, -7.6]), jumpTo('basin', [5, -11.2]), go('basin', [1, -14])) },
  { name: 'to the glade', luna: go('basin', [-1, -18], [0, -24], [6, -36], [10, -48]), sol: go('basin', [1, -18], [0, -23], [6, -35], [10, -47]) },
  { name: 'glade', luna: go('glade', [-2, 16]), sol: go('glade', [2, 16]) },
  { name: 'first seal', luna: seq(go('glade', [-13, 4], [-14, -1]), wait((v) => v.partner.z < -176), use(Q, 'glade', [-16, -2], on('heartCrystal')), wait(on('heart1'))), sol: seq(go('glade', [13, 4], [14, -1]), wait(on('heartCrystal')), use(Q, 'glade', [16, -2], on('heart1'))) },
  { name: 'second seal', luna: seq(go('glade', [-5, 0], [-1, -1]), wait((v) => v.partner.z < -186), use(R, 'glade', [0, -5], on('ringSlow')), wait(on('heart2'))), sol: seq(go('glade', [10, -10.6]), wait(on('ringSlow')), use(R, 'glade', [12, -12], on('heart2'))) },
  { name: 'third seal', luna: seq(go('glade', [-1.2, -6]), { do: 'hold', btn: F, until: on('complete') }), sol: seq(go('glade', [1.2, -6]), { do: 'hold', btn: F, until: on('complete') }) },
];
function climbGrove() {
  return seq(go('grove', [-2, 8.2]), use(Q, 'grove', [-2, 5], on('capLow')), { do: 'bounce', via: at('grove', [-2, 5])[0], to: at('grove', [1.6, 0.6])[0], minY: 12.8 }, go('grove', [2.8, -0.3]), wait(on('geyserSolid')), jumpTo('grove', [5.6, -2.4], { minY: 13.8, sprint: true }), go('grove', [5.2, -3.1]), jumpTo('grove', [2.4, -5.8], { minY: 15 }), go('grove', [1, -5.9]),
    use(Q, 'grove', [-2.6, -6.2], on('capHigh')), { do: 'bounce', via: at('grove', [-2.6, -6.2])[0], to: at('grove', [-2.4, -12.5])[0], minY: 19.6 });
}

/** Executes SCRIPT for one character. `view` supplies world knowledge; returns an input frame each tick. */
export class Bot {
  constructor(char, script = SCRIPT) { Object.assign(this, { char, script, index: 0, done: false, mem: new Map(), tick: 0 }); }
  get step() { return this.script[this.index]; }
  advance() { this.goal = null; this.index++; this.done = false; this.mem = new Map(); }
  think(v) {
    this.tick++; this.out = { mx: 0, mz: 0, buttons: 0, ax: v.me.fx, az: v.me.fz };
    if (this.index >= this.script.length || v.me.frozen) return this.out;
    if (this.last && Math.hypot(v.me.x - this.last[0], v.me.z - this.last[1]) > 6) this.mem = new Map(); // we fell and were put back: start this step again
    this.last = [v.me.x, v.me.z];
    if (!this.done) this.done = this.run(this.step[this.char], v);
    else if (this.goal && Math.hypot(this.goal[0] - v.me.x, this.goal[1] - v.me.z) > 0.45) this.steer(v, this.goal, 0.5); // a late correction can nudge us off a plate; step back on
    return this.out;
  }
  m(a) { if (!this.mem.has(a)) this.mem.set(a, { i: 0, t: 0 }); return this.mem.get(a); }
  steer(v, [x, z], k = 1) { const dx = x - v.me.x, dz = z - v.me.z, d = Math.hypot(dx, dz) || 1; this.out.mx = dx / d * k; this.out.mz = dz / d * k; this.out.ax = dx / d; this.out.az = dz / d; return d; }
  tap(btn, t, period = 24) { if (t % period < 4) this.out.buttons |= btn; }
  run(a, v) {
    const m = this.m(a); m.t++;
    switch (a.do) {
      case 'seq': { if (m.i < a.steps.length && this.run(a.steps[m.i], v)) m.i++; return m.i >= a.steps.length; }
      case 'go': {
        const p = a.path.filter((q) => Number.isFinite(q[0])), t = p[m.i]; if (!t) return true;
        this.goal = p.at(-1); const last = m.i === p.length - 1, d = this.steer(v, t); if (last && d < 1) this.steer(v, t, 0.5);
        if (a.sprint) this.out.buttons |= BTN.SPRINT;
        // hop over anything that stops us
        if (m.px !== undefined && Math.hypot(v.me.x - m.px, v.me.z - m.pz) < 0.02) m.stuck = (m.stuck ?? 0) + 1; else m.stuck = Math.max(0, (m.stuck ?? 0) - 1);
        m.px = v.me.x; m.pz = v.me.z; if (m.stuck > 8) { m.hop = 24; m.stuck = 0; } if (m.hop > 0) { m.hop--; this.out.buttons |= BTN.JUMP; }
        if (d < (last ? 0.4 : 0.9)) m.i++; return m.i >= p.length;
      }
      case 'wait': return a.until(v);
      case 'press': { if (a.until(v)) return true; const dx = a.face[0] - v.me.x, dz = a.face[1] - v.me.z, d = Math.hypot(dx, dz) || 1; this.out.ax = dx / d; this.out.az = dz / d; if (m.t < 10) { this.out.mx = dx / d * 0.15; this.out.mz = dz / d * 0.15; } else this.tap(a.btn, m.t, 70); return false; }
      case 'hold': if (a.until(v)) return true; this.out.buttons |= a.btn; return false;
      case 'refresh': { if (a.until(v)) return true; const dx = a.face[0] - v.me.x, dz = a.face[1] - v.me.z, d = Math.hypot(dx, dz) || 1; this.out.ax = dx / d; this.out.az = dz / d; this.tap(a.btn, m.t, 260); return false; }
      case 'jump': {
        this.goal = null;
        const d = this.steer(v, a.target); if (!a.edge || v.me.z < a.edge) this.out.buttons |= BTN.JUMP; if (a.sprint) this.out.buttons |= BTN.SPRINT;
        if (m.t > 1 && m.t % 50 === 49) this.out.buttons &= ~BTN.JUMP;
        if (d < 0.5) this.out.mx = this.out.mz = 0;
        if (a.minY && v.me.grounded && v.me.y < a.minY - 3) { this.mem = new Map(); return false; }
        return m.t > 12 && v.me.grounded && d < 1.3 && (!a.minY || v.me.y > a.minY);
      }
      case 'bounce': {
        this.goal = null;
        if (v.me.vy > 9.5 || m.up) { m.up = true; const d = v.me.y > a.minY - 1.2 || v.me.vy < 8 ? this.steer(v, a.to) : 9; if (d < 0.5) this.out.mx = this.out.mz = 0; if (v.me.grounded) { if (v.me.y > a.minY && d < 2) return true; m.up = false; if (v.me.y < a.minY - 8) this.mem = new Map(); } return false; }
        if (v.me.grounded && v.me.y < a.minY - 8) { this.mem = new Map(); return false; }
        const d = this.steer(v, a.via); if (d < 3.2) this.out.buttons |= m.t % 40 < 26 ? BTN.JUMP : 0; if (d < 0.4) this.out.mx = this.out.mz = 0; return false;
      }
      case 'climb': this.goal = null; this.out.mx = a.dir[0]; this.out.mz = a.dir[1]; this.out.ax = a.dir[0]; this.out.az = a.dir[1]; return a.until ? a.until(v) : v.me.grounded && v.me.z < a.past;
      case 'rune': if (a.at) { const id = v.order(a.seq)[a.n]; if (v.on(id)) return true; const p = a.at[id]; m.g ??= { go: { do: 'go', path: [(() => { const dx = a.from[0] - p[0], dz = a.from[1] - p[1], d = Math.hypot(dx, dz) || 1; return [p[0] + dx / d * 2.2, p[1] + dz / d * 2.2]; })()] }, press: { do: 'press', btn: R, face: p, until: on(id) } }; if (!m.at) { m.at = this.run(m.g.go, v); return false; } return this.run(m.g.press, v); } else { const id = v.order()[a.n]; if (v.on(id)) return true; m.g ??= { go: go('ruins', [RUNE_POS[id][0] * 0.84, RUNE_POS[id][1] * 0.84]), press: use(R, 'ruins', RUNE_POS[id], on(id)) }; if (!m.at) { m.at = this.run(m.g.go, v); return false; } return this.run(m.g.press, v); }
      default: { const f = EXTRA[a.do]; if (!f) throw new Error(`bot cannot ${a.do}`); return f.call(this, a, v, m); }
    }
  }
}
/** Moves added for Chapter 2 (shared/sim/bot-peaks.js); each is (action, view, memory) => done. */
export const EXTRA = {};
export function makeView(level, me, partner, getState, moverPhase, extra = {}) {
  return { ...extra, me, partner, st: getState, on: (id) => getState(id).on, carrying: () => me.carrying, held: (id) => !!getState(id).holder, order: (seq = 'runeSeq') => getState(seq).order,
    moverAt: (id, end) => Math.abs(moverPhase(id) - end) < 0.04, near: (id, offset, tol) => { const m = level.byId.get(id); return Math.abs(m.a[0] + (m.b[0] - m.a[0]) * moverPhase(id) - (m.a[0] + m.b[0]) / 2 - offset) < tol; } };
}
