import { BTN } from '../constants/game.js';
import { EXTRA } from './bot.js';

/**
 * Scripted co-op playthrough of Chapter 2, The Frozen Peaks, as player inputs only. Every position is read from the
 * level itself, so the script follows the level as it is tuned. Used to check that every stop can really be solved
 * with the physics as it is: floes far enough apart to need a jump but close enough to make it, vines that reach,
 * stones that line up.
 */
const Q = BTN.ABILITY, R = BTN.ABILITY2, F = BTN.COOP;
const slot = (c) => (c === 'luna' ? 0 : 1), xz = (p) => [p[0], p[2]], d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const order = (st) => (typeof st.order === 'string' ? st.order.split(',').map(Number) : st.order);

// ---------------------------------------------------------------- moves Chapter 2 adds
Object.assign(EXTRA, {
  /** Freeze a floe ahead, step onto it, repeat, until standing on the far side. Never leaves the partner behind. */
  floes(a, v, m) {
    if (d2([v.me.x, v.me.z], a.to) < a.done) return true;
    const dx = a.to[0] - v.me.x, dz = a.to[1] - v.me.z, d = Math.hypot(dx, dz), onIce = v.me.y < a.waterY + 0.45;
    const together = Math.hypot(v.partner.x - v.me.x, v.partner.z - v.me.z) < 1.8 && v.partner.grounded && Math.abs(v.partner.y - v.me.y) < 0.4;
    m.alone ??= 0; if (!together && m.alone++ > 240 && onIce && !m.next) { this.steer(v, a.back); this.out.buttons |= BTN.JUMP; return false; } // our floe will melt: go back and fetch them
    if (together || !onIce) m.alone = 0;
    this.out.ax = dx / d; this.out.az = dz / d;
    if (!m.next && d < 3.6 + a.done && v.me.grounded && together) { const k = Math.min(d - a.done + 0.8, 3.4) / d; m.next = [v.me.x + dx * k, v.me.z + dz * k]; m.wait = 0; m.from = null; m.runup = null; } // land is within a jump
    if (!m.next) { if (v.me.grounded && together && m.t % 30 === 5) { this.out.buttons |= Q; m.next = [v.me.x + dx / d * 3.6, v.me.z + dz / d * 3.6]; m.wait = 10; m.from = null; const back = [v.me.x - dx / d * 0.9, v.me.z - dz / d * 0.9]; m.runup = back; } return false; }
    if (m.wait-- > 0) { if (m.runup) this.steer(v, m.runup, 0.6); return false; }
    m.from ??= [v.me.x, v.me.z]; const left = this.steer(v, m.next); if (d2([v.me.x, v.me.z], m.from) > 0.7 && left > 1.2) this.out.buttons |= BTN.JUMP; if (left < 0.5 && v.me.grounded) { m.next = null; m.from = null; } return false;
  },
  /** Follow the partner across their floes: once they have landed on ice ahead, take a running jump to them. */
  trail(a, v, m) {
    if (d2([v.me.x, v.me.z], a.to) < a.done) return true;
    const p = [v.partner.x, v.partner.z], onIce = v.me.y < a.waterY + 0.45, theyLanded = v.partner.grounded && v.partner.y < a.waterY + 0.45 || d2(p, a.to) < a.done;
    if (!theyLanded && v.me.grounded) { this.out.mx = this.out.mz = 0; return false; }
    const d = this.steer(v, p); if (d < 0.9) { this.out.mx = this.out.mz = 0; return false; }
    if (onIce && v.me.grounded) m.ice ??= [v.me.x, v.me.z]; const edge = onIce ? m.ice && d2([v.me.x, v.me.z], m.ice) > 0.6 : v.me.z <= a.edge + 0.15;
    if (edge && v.me.grounded && d > 1.4) { this.out.buttons |= BTN.JUMP; m.ice = null; } return false;
  },
  /** Run a race: wait in the ring, then sprint for whichever gate comes next, however often a snowball knocks us back. */
  race(a, v, m) {
    const r = a.race, s = v.st(r.id); if (s.on) return true; const o = order(s), i = slot(this.char);
    if (s.n !== 2 || o[2 + i]) { const spot = [r.pos[0] + (i ? 1.2 : -1.2), r.pos[2]]; if (this.steer(v, spot) < 0.4) this.out.mx = this.out.mz = 0; return false; }
    const g = r.gates[o[i]]; this.steer(v, [g[0], g[2]]); this.out.buttons |= BTN.SPRINT;
    if (m.px !== undefined && Math.hypot(v.me.x - m.px, v.me.z - m.pz) < 0.03) this.out.buttons |= BTN.JUMP; m.px = v.me.x; m.pz = v.me.z; return false;
  },
  /** Chase the nearest hare still loose. */
  hunt(a, v) {
    if (v.on(a.herd)) return true; let best = null, bd = 1e9;
    for (const id of a.critters) { const s = v.st(id); if (s.on) continue; const d = Math.hypot(s.x - v.me.x, s.z - v.me.z) + (this.char === 'sol' ? -a.critters.indexOf(id) : a.critters.indexOf(id)) * 0.01; if (d < bd) { bd = d; best = s; } }
    if (!best) { this.steer(v, a.home); return false; } this.steer(v, [best.x, best.z]); this.out.buttons |= BTN.SPRINT; return false;
  },
  /** Walk up to the wind spirit together: never alone, always from our own side. */
  corner(a, v, m) {
    const s = v.st(a.id); if (s.on) return true; const sp = [s.x, s.z], me = [v.me.x, v.me.z], mate = [v.partner.x, v.partner.z], side = this.char === 'luna' ? -1.3 : 1.3;
    if (s.rate > 0) { m.hold = 0; const d = this.steer(v, [sp[0] + side * 4, sp[1] + 6]); this.out.buttons |= BTN.SPRINT; if (d < 0.5) this.out.mx = this.out.mz = 0; return false; }
    const mine = d2(me, sp), theirs = d2(mate, sp);
    if (mine < 7.5 && theirs > mine + 0.8) { this.out.mx = this.out.mz = 0; return false; } // wait for the partner at the edge of its notice
    const d = this.steer(v, [sp[0] + side, sp[1]]); if (d < 0.4) this.out.mx = this.out.mz = 0; return false;
  },
  /** Climb the floating stones one by one, jumping when the next is level enough and close enough, then step off. */
  stones(a, v, m) {
    m.k ??= 0; const me = v.me;
    if (m.k >= a.ids.length && me.y < a.offY - 0.5 && me.y > a.offY - 6) { const q = v.moverPos(a.ids.at(-1)); if (Math.hypot(q[0] - me.x, q[2] - me.z) > 0.4) this.steer(v, [q[0], q[2]], 0.4); return false; } // ride the last stone up first
    if (m.k >= a.ids.length) { const d = this.steer(v, a.off), q = v.moverPos(a.ids.at(-1)), edge = Math.hypot(q[0] - me.x, q[2] - me.z) > 0.9; if (d > 0.8 && me.grounded && (edge || me.y > a.offY - 0.2)) this.out.buttons |= BTN.JUMP; /* run to the stone's edge, then leap */ return me.grounded && me.y > a.offY - 0.4 && d < 1.2; }
    const p = v.moverPos(a.ids[m.k]), top = p[1] + 0.25, h = Math.hypot(p[0] - me.x, p[2] - me.z);
    if (me.grounded && h < 1.6 && Math.abs(me.y - top) < 0.3) { m.k++; return false; }
    if (me.grounded && me.y > top + 1.2 && m.k && h > 1.5) { const q = v.moverPos(a.ids[m.k - 1]); this.steer(v, [q[0], q[2]]); this.out.mx *= 0.1; this.out.mz *= 0.1; return false; }
    const rise = top - me.y; if (h > 4.5 && m.k === 0) { this.steer(v, [p[0], p[2]]); return false; }
    if (rise < 1.1 && rise > -2.5) { this.steer(v, [p[0], p[2]]); if (h > 0.9 && me.grounded) this.out.buttons |= BTN.JUMP; if (!me.grounded && h < 0.9) this.out.mx = this.out.mz = 0; } // land on it, do not sail past else { this.out.mx = this.out.mz = 0; const dx = p[0] - me.x, dz = p[2] - me.z, d = Math.hypot(dx, dz) || 1; this.out.ax = dx / d; this.out.az = dz / d; }
    if (me.y < a.floorY + 1.5 && m.k > 0) m.k = 0; // fell: start from the first stone
    if (!me.grounded && me.y < a.floorY + 1.5 && me.vy > -1 && Math.abs(me.vy) < 0.5) { this.steer(v, a.start); return false; } // wedged against the cliff foot: step away
    return false;
  },
});

const go = (...pts) => ({ do: 'go', path: pts });
const run = (...pts) => ({ do: 'go', path: pts, sprint: true });
const use = (btn, target, until) => ({ do: 'press', btn, face: target, until });
const wait = (until) => ({ do: 'wait', until });
const seq = (...steps) => ({ do: 'seq', steps });
const on = (id) => (v) => v.on(id);
const refresh = (btn, target, until) => ({ do: 'refresh', btn, face: target, until });
/** Walk up to a target (to `dx, dz` from it), then press until `until`. */
const useNear = (btn, P, id, until, dx = 0, dz = 2.2) => seq(go(P(id, dx, dz)), use(btn, P(id), until));

/** The scripted chapter for one level instance. */
export function peaksScript(level) {
  const E = (id) => level.byId.get(id), P = (id, dx = 0, dz = 0) => [E(id).pos[0] + dx, E(id).pos[2] + dz], cp = (n, dx = 0) => P(`cp${n}`, dx, -2);
  const zone = (id, x, z) => { const o = level.zones[id].origin; return [o[0] + x, o[2] + z]; };
  const lake = E('lakeWater'), island = [0, lake.pos[2]], waterline = (() => { for (let z = lake.pos[2] + 6; z < lake.pos[2] + 22; z += 0.1) if (level.terrain.height(0, z) > lake.pos[1] + 0.25) return z; return lake.pos[2] + 17; })(), shore = [island[0], waterline + 0.4];
  const herd = E('hollowHares'), hares = level.entities.filter((e) => e.type === 'critter').map((e) => e.id);
  const bridgeOver = (id, dir = -1) => { const b = E(id), z0 = b.b[2] - dir * b.half[2] - dir * 1.5, z1 = b.b[2] + dir * b.half[2] + dir * 1.5; return [[b.b[0], z0], [b.b[0], z1]]; };
  const wall = E('caveClimb'), ledge = E('cliffClimb'), stones = ['skyStone0', 'skyStone1', 'skyStone2', 'skyStone3'];
  const echo = Object.fromEntries(E('echoSeq').obelisks.map((id) => [id, P(id)]));
  return [
    { name: 'down to the shore', luna: go(cp(0, -1), [shore[0] - 0.6, shore[1] + 1.5], [shore[0] - 0.6, shore[1]]), sol: go(cp(0, 1), [shore[0] + 0.6, shore[1] + 2.5]) },
    { name: 'floes to the island', luna: { do: 'floes', to: island, done: 3, waterY: lake.pos[1], back: shore }, sol: { do: 'trail', to: island, done: 3, waterY: lake.pos[1], edge: waterline - 0.15 } },
    { name: 'raise the lake bridge', luna: useNear(Q, P, 'lakeCrystal', on('lakeCrystal'), 1.6, 0.6), sol: useNear(R, P, 'lakeEngine', on('lakeEngine'), -1.6, 0.6) },
    { name: 'to the meadow', luna: seq(wait((v) => v.moverAt('lakeBridge', 1)), go(...bridgeOver('lakeBridge'), cp(1, -1))), sol: seq(wait((v) => v.moverAt('lakeBridge', 1)), go(...bridgeOver('lakeBridge'), cp(1, 1))) },
    { name: 'the lake race', luna: { do: 'race', race: E('meadowRace') }, sol: { do: 'race', race: E('meadowRace') } },
    { name: 'to the hollow', luna: go(P('meadowDrift', -1, -4), cp(2, -1)), sol: go(P('meadowDrift', 1, -4), cp(2, 1)) },
    { name: 'the snow hares', luna: seq(go(P('hollowHares', -2, 4)), { do: 'hunt', herd: 'hollowHares', critters: hares, home: P('hollowHares') }), sol: seq(go(P('hollowHares', 2, 4)), { do: 'hunt', herd: 'hollowHares', critters: hares, home: P('hollowHares') }) },
    { name: 'to the mill', luna: go(P('hollowDrift', -1, -4), cp(3, -1)), sol: go(P('hollowDrift', 1, -4), cp(3, 1)) },
    { name: 'the mill', luna: seq(go(P('millBridge', -2.5, 8)), use(R, P('millSlow'), (v) => Math.abs(v.st('millLog').rate) < 0.2)), sol: useNear(R, P, 'millWheel', on('millWheel'), 1.8, 1.8) },
    { name: 'cross the millrace', luna: seq(wait((v) => v.moverAt('millBridge', 1)), go(...bridgeOver('millBridge'), cp(4, -1))), sol: seq(wait((v) => v.moverAt('millBridge', 1)), go(...bridgeOver('millBridge'), cp(4, 1))) },
    { name: 'moss in the light', luna: useNear(Q, P, 'caveCrystalA', on('caveMoss'), 0, 2.4), sol: seq(go(P('caveMoss', 0, 2.4)), wait(on('caveCrystalA')), use(Q, P('caveMoss'), on('caveMoss'))) },
    { name: 'up the cave wall', luna: seq(go([wall.pos[0] - 0.6, wall.pos[2] + 1]), { do: 'climb', dir: [0, -1], until: (v) => v.me.grounded && v.me.y > wall.pos[1] + 2 }, go([wall.pos[0] - 0.6, wall.pos[2] - 3.2]), go(P('caveCrystalB', 0, 3))),
      sol: seq(wait((v) => v.partner.y > wall.pos[1] + 2), go([wall.pos[0] + 0.6, wall.pos[2] + 1]), { do: 'climb', dir: [0, -1], until: (v) => v.me.grounded && v.me.y > wall.pos[1] + 2 }, go([wall.pos[0] + 0.6, wall.pos[2] - 3.2]), go(P('caveBrazier', 0, 3))) },
    { name: 'light and heat', luna: useNear(Q, P, 'caveCrystalB', on('caveThaw'), 0, 2.4), sol: useNear(R, P, 'caveBrazier', on('caveThaw'), 0, 2.4) },
    { name: 'through the ice door', luna: go(P('caveDoor', -1, 3), P('caveDoor', -1, -3), cp(5, -1)), sol: go(P('caveDoor', 1, 3), P('caveDoor', 1, -3), cp(5, 1)) },
    { name: 'reveal the runes', luna: seq(go(P('echoWall', 4, 0)), refresh(R, P('echoWall'), on('echoSeq'))), sol: seq(wait(on('echoWall')), { do: 'rune', n: 0, seq: 'echoSeq', at: echo, from: P('echoWall', 4, 0) }, { do: 'rune', n: 1, seq: 'echoSeq', at: echo, from: P('echoWall', 4, 0) }, { do: 'rune', n: 2, seq: 'echoSeq', at: echo, from: P('echoWall', 4, 0) }, { do: 'rune', n: 3, seq: 'echoSeq', at: echo, from: P('echoWall', 4, 0) }) },
    { name: 'through the echo gate', luna: seq(wait((v) => v.moverAt('echoGate', 1)), go(P('echoGate', -0.8, 3), P('echoGate', -0.8, -3), cp(6, -1))), sol: seq(wait((v) => v.moverAt('echoGate', 1)), go(P('echoGate', 0.8, 3), P('echoGate', 0.8, -3), cp(6, 1))) },
    { name: 'catch the wind spirit', luna: { do: 'corner', id: 'slopeSpirit' }, sol: { do: 'corner', id: 'slopeSpirit' } },
    { name: 'to the gondola', luna: go(cp(7, -1)), sol: go(cp(7, 1)) },
    { name: 'wake the gondola', luna: useNear(Q, P, 'gondolaBrake', on('gondolaBrake'), 0, 2.2), sol: useNear(R, P, 'gondolaEngine', on('gondolaEngine'), 0, 2.2) },
    { name: 'ride the gondola', luna: seq(go([E('gondola').a[0] - 0.9, E('gondola').a[2]]), wait((v) => v.moverAt('gondola', 1))), sol: seq(go([E('gondola').a[0] + 0.9, E('gondola').a[2]]), wait((v) => v.moverAt('gondola', 1))) },
    { name: 'to the cliff', luna: go([E('gondola').b[0] - 0.9, E('gondola').b[2] - 4], cp(8, -1)), sol: go([E('gondola').b[0] + 0.9, E('gondola').b[2] - 4], cp(8, 1)) },
    { name: 'a vine up the rock', luna: wait(on('cliffClimbVine')), sol: useNear(Q, P, 'cliffClimbVine', on('cliffClimbVine'), 1.4, 1.4) },
    { name: 'freeze the anchor, grow the bridge', luna: seq(go([ledge.pos[0] + 0.9, ledge.pos[2]]), { do: 'climb', dir: [-1, 0], until: (v) => v.me.grounded && v.me.y > ledge.pos[1] + 2.5 }, go(P('cliffAnchor', 1, 0.6)), use(Q, P('cliffAnchor'), on('cliffAnchor')), refresh(Q, P('cliffAnchor'), on('cliffOpen'))), sol: seq(go(P('cliffVine', 0, 2)), wait(on('cliffAnchor')), use(Q, P('cliffVine'), on('cliffOpen'))) },
    { name: 'across the gap', luna: seq(go([ledge.pos[0] + 2.5, ledge.pos[2]]), wait((v) => v.moverAt('cliffBridge', 1)), go(...bridgeOver('cliffBridge'), cp(9, -1))), sol: seq(wait((v) => v.moverAt('cliffBridge', 1)), go(...bridgeOver('cliffBridge'), cp(9, 1))) },
    { name: 'the avalanche run', luna: { do: 'race', race: E('chuteRace') }, sol: { do: 'race', race: E('chuteRace') } },
    { name: 'to the sky stairs', luna: go(P('chuteDrift', -1, -4), cp(10, -1)), sol: go(P('chuteDrift', 1, -4), cp(10, 1)) },
    { name: 'wake and slow the stones', luna: seq(go(P('stairsSlow', 0, 7)), wait(on('stairsKindle')), use(R, P('stairsSlow'), on('stairsSlow'))), sol: useNear(R, P, 'stairsKindle', on('stairsKindle'), 0, 2.2) },
    { name: 'climb the sky stairs', luna: seq(refresh(R, P('stairsSlow'), (v) => v.partner.y > 99), { do: 'stones', ids: stones, off: zone('stairs', 0.4, -24.8), offY: 100, floorY: 84, start: zone('stairs', -3, -10) }), sol: { do: 'stones', ids: stones, off: zone('stairs', 0.4, -24.8), offY: 100, floorY: 84, start: zone('stairs', -3, -10) } },
    { name: 'to the ruins', luna: go(cp(11, -1)), sol: go(cp(11, 1)) },
    { name: 'the last run', luna: { do: 'corner', id: 'ruinsSpirit' }, sol: { do: 'corner', id: 'ruinsSpirit' } },
    { name: 'to the summit', luna: go(P('ruinsDrift', -1, -4), cp(12, -1)), sol: go(P('ruinsDrift', 1, -4), cp(12, 1)) },
    { name: 'ring the bell', luna: seq(go(P('bell', -1.2, 0)), { do: 'hold', btn: F, until: on('complete') }), sol: seq(go(P('bell', 1.2, 0)), { do: 'hold', btn: F, until: on('complete') }) },
  ];
}
