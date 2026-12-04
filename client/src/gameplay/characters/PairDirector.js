import * as THREE from 'three/webgpu';
import { DT, TICK_RATE } from '@tb/shared/constants/game.js';
import { PARTNER } from '@tb/shared/constants/partner.js';
import { DANCE_PATH, HAND_SWING } from '@tb/shared/level-data/dance-path.js';
import { PAIR_FIELDS, climbPath, inPair, mark, other } from '@tb/shared/sim/partner.js';
import { BODY_SCALE } from '../../engine/animation/CharacterAnimator.js';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils, ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, window_ = (t, a, b, c, d) => smoothstep(t, a, b) * (1 - smoothstep(t, c, d));
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), N = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
// Where a passenger's feet-origin sits in the carrier's frame (metres), and which way they face.
const SEAT = { piggyback: { at: new THREE.Vector3(0, 0.5, -0.47), yaw: 0 }, carry: { at: new THREE.Vector3(0.02, 0.3, 0.45), yaw: Math.PI / 2 } };
const CLIPS = { hug: ['hug', 'hug'], kiss: ['kissA', 'kissB'], highfive: ['highfive', 'highfive'], celebrate: ['celebrate', 'celebrate'], dance: ['danceA', 'danceB'], sit: ['sitA', 'sitB'] };
// Luna's hat has the widest brim in the forest. Whenever their heads come close it goes somewhere else.
const HAT = { hug: 'back', kiss: 'back', sit: 'ground', carry: (leads) => (leads ? 'back' : 'partnerBack'), dance: 'ground', piggyback: (leads) => (leads ? 'partner' : 'head'), catch: 'head', climb: 'back' };

/** Draws two characters as a pair: which half of which motion, who sits where, and whose hand is in whose. */
export class PairDirector {
  constructor() { this.log = []; this.pair = null; this.swing = 0; this.grip = { l: 0, r: 0 }; this.hat = { to: 'head', k: 1, from: new THREE.Matrix4() }; this.offsets = new Map(); this.mateState = {}; this.seat = { at: new THREE.Vector3(), yaw: 0, k: 0, hop: 0 }; this.fired = ''; }
  /** Mirror the server's pair, remembering when each change happened so that it can be shown in step with delayed positions. */
  read(schema, tick) {
    const live = schema?.kind ? schema : null, last = this.log.at(-1); if (!live && !last?.pair) return; if (live && last?.pair && PAIR_FIELDS.every((k) => last.pair[k] === live[k])) return;
    const pair = live ? Object.fromEntries(PAIR_FIELDS.map((k) => [k, live[k]])) : null; this.log.push({ tick, pair }); if (this.log.length > 12) this.log.shift(); this.now = pair;
  }
  at(tick) { for (let i = this.log.length - 1; i >= 0; i--) if (this.log[i].tick <= tick + 0.5) return this.log[i].pair; return this.log.length ? null : null; }

  /**
   * Decide what both characters show this frame.
   * @param o {me, tick, passive, remoteTick, states: Map id -> state, ground(x, y, z)}
   */
  frame(dt, o) {
    const tick = o.passive ? o.remoteTick : o.tick, q = (o.passive ? this.at(tick) : this.now) ?? null, pair = q && q.phase !== 'ask' ? q : null; this.pair = pair; this.t = pair ? (tick - pair.t0) / TICK_RATE : 0; this.specs = { }; this.leadId = null; if (!pair) return;
    const t = this.t, { kind, phase } = pair;
    for (const id of [pair.a, pair.b]) {
      const first = id === pair.a, st = o.states.get(id); let spec = null, mood = null;
      if (phase === 'scene' && t > -0.1) {
        if (kind === 'climb') { spec = { clip: `${['boost', 'pull', 'pullLeft'][pair.v]}${first ? 'A' : 'B'}`, u: t / 2.2, legs: 1, loose: !first }; mood = t > 1.4 ? 'happy' : 'effort'; }
        else if (kind === 'sit') { const down = clamp(t / 1, 0, 1); spec = down < 1 ? { clip: 'sitDown', u: down, legs: 1, loose: true } : { clip: first ? 'sitA' : 'sitB', u: ((t - 1) / 6) % 1, legs: 1, loose: true, from: 'sitDown', mix: smoothstep(t, 1, 1.5) }; mood = t > 3 ? 'happy' : null; }
        else if (kind === 'dance') { spec = { clip: first ? 'danceA' : 'danceB', u: (Math.max(0, t) / DANCE_PATH.duration) % 1, legs: smoothstep(t, 0, 0.4) }; mood = (t + (first ? 0 : 2)) % 6 < 2 ? 'joy' : 'happy'; }
        else { const d = PARTNER[kind].duration; spec = { clip: CLIPS[kind][first ? 0 : 1], u: kind === 'highfive' ? clamp((t - 0.1) / 1.1, 0, 1) : t / d }; mood = kind === 'hug' ? (t > 0.95 && t < 3.2 ? 'love' : 'happy') : kind === 'kiss' ? (first ? (t > 0.8 && t < 1.7 ? 'pucker' : t > 1.9 ? 'joy' : 'love') : t < 0.9 ? 'shy' : t < 2 ? 'love' : 'shy') : t > 0.35 ? 'joy' : 'happy'; }
        if (spec) spec.gaze = false;
      } else if (phase === 'ready' && first) { spec = { clip: 'brace', u: (t / 1.4) % 1 }; mood = 'happy'; }
      else if ((kind === 'piggyback' || kind === 'carry') && phase !== 'approach') {
        const back = kind === 'piggyback', ride = !first, enter = PARTNER[kind].enter, exit = PARTNER[kind].exit;
        if (phase === 'enter' && pair.v) spec = first ? { clip: 'caughtA', u: t / PARTNER.catch.enter, legs: 1 } : { clip: 'carryRide', u: 0, legs: 1, loose: true };
        else if (phase === 'enter') spec = { clip: `${back ? 'mount' : 'scoop'}${first ? 'A' : 'B'}`, u: t / enter, legs: 1, loose: ride };
        else if (phase === 'exit') spec = { clip: `${back ? 'mount' : 'scoop'}${first ? 'A' : 'B'}`, u: 1 - t / exit, legs: 1, loose: ride && t < exit * 0.8 };
        else spec = { clip: first ? (back ? 'backLead' : 'carryLead') : back ? 'backRide' : 'carryRide', u: (Math.max(0, t) / (first ? 1.9 : 3.8)) % 1, legs: ride ? 1 : undefined, loose: ride };
        spec.gaze = false; const fast = st && Math.hypot(st.vx, st.vz) > 3; mood = first ? (fast ? 'effort' : 'happy') : phase === 'enter' && pair.v ? 'wow' : fast ? 'joy' : 'happy';
      } else if (kind === 'hands' && phase !== 'approach') mood = 'happy';
      this.specs[id] = { spec, mood };
    }
    this.leadId = ['piggyback', 'carry'].includes(kind) && phase !== 'approach' ? pair.a : null;
  }
  /** The partner's place while a scene plays, computed rather than interpolated, so that both halves share one clock on this screen. */
  staged(id, real, ground) {
    const p = this.pair; if (p?.phase !== 'scene' || !real) return null; const s = Object.assign(this.mateState, real), at = (t) => (p.kind === 'climb' && id === p.b && t > 0 ? climbPath(p, t) : mark(p, id, t)), m = at(this.t), n = at(this.t + DT), g = p.kind === 'climb' ? null : ground(m.x, real.y, m.z);
    s.x = m.x; s.z = m.z; s.y = p.kind === 'climb' ? m.y : g ? g.y : real.y; s.vx = (n.x - m.x) / DT; s.vz = (n.z - m.z) / DT; s.vy = 0; s.fx = Math.sin(m.yaw); s.fz = Math.cos(m.yaw); s.grounded = true; s.mode = 0; s.jumped = false; s.landed = 0; return s;
  }
  /** When a character's position starts coming from a different source, glide instead of jumping. */
  blend(id, source, st, dt) {
    let o = this.offsets.get(id); if (!o) this.offsets.set(id, o = { source, x: 0, y: 0, z: 0, lx: st.x, ly: st.y, lz: st.z }); if (o.source !== source) { o.source = source; o.x = o.lx - st.x; o.y = o.ly - st.y; o.z = o.lz - st.z; if (Math.hypot(o.x, o.y, o.z) > 2.5) o.x = o.y = o.z = 0; }
    const k = Math.exp(-dt * 10); o.x *= k; o.y *= k; o.z *= k; st.x += o.x; st.y += o.y; st.z += o.z; o.lx = st.x; o.ly = st.y; o.lz = st.z; return st;
  }
  /** Where the passenger is held, from the carrier's current pose. Call after the carrier's view has been updated. */
  seatOn(lead) {
    const p = this.pair, seat = SEAT[p.kind], t = this.t, s = this.seat, an = lead.animator; if (!seat) return null; lead.root.updateWorldMatrix(true, false);
    const bob = (an.at('chest', A).y - lead.root.position.y) / BODY_SCALE - 0.94; s.at.copy(seat.at); s.at.y += clamp(bob, -0.2, 0.12) * BODY_SCALE; s.at.applyMatrix4(lead.root.matrixWorld); s.yaw = lead.yaw + seat.yaw;
    s.k = p.phase === 'enter' ? (p.v ? ease(t / 0.32) : ease((t - 0.2) / 0.5)) : p.phase === 'exit' ? 1 - ease((t - 0.1) / (PARTNER[p.kind].exit - 0.15)) : 1; s.ky = p.phase === 'enter' && !p.v ? ease((t - 0.14) / 0.36) : p.phase === 'exit' ? 1 - ease((t - 0.22) / (PARTNER[p.kind].exit - 0.24)) : s.k; s.hop = p.phase === 'hold' || p.v ? 0 : Math.sin(s.k * Math.PI) * (p.kind === 'piggyback' ? 0.16 : 0.05); return s;
  }

  /** Last pass, when both skeletons are posed: hands, then the hat. */
  contacts(dt, views) {
    const p = this.pair, a = p && views.get(p.a), b = p && views.get(p.b), luna = [...views.values()].find((v) => v.char === 'luna'), sol = [...views.values()].find((v) => v.char === 'sol');
    if (a && b) this.join(dt, p, a, b); else this.grip.l = this.grip.r = 0; if (luna) this.wear(dt, p, luna, sol);
  }
  /** Both wrists to one place, half a fist apart. */
  clasp(a, sa, b, sb, k, at = null) { const x = a.animator, y = b.animator; x.at(`wrist${sa}`, A); y.at(`wrist${sb}`, B); const c = at ?? C.addVectors(A, B).multiplyScalar(0.5); D.subVectors(y.at(`upperarm${sb}`, D), x.at(`upperarm${sa}`, M0)).normalize().multiplyScalar(0.055); A.copy(c).sub(D); B.copy(c).add(D); x.grasp(sa, A, k); y.grasp(sb, B, k); }
  join(dt, p, a, b) {
    const t = this.t, x = a.animator, y = b.animator;
    if (p.kind === 'hands' && p.phase !== 'approach') return this.walkingHands(dt, p, p.lead === p.a ? a : b, p.lead === p.a ? b : a);
    if (p.phase === 'scene') {
      if (p.kind === 'kiss') { const k = window_(t, 0.6, 1, 1.85, 2.15); this.clasp(a, 'l', b, 'r', k); this.clasp(a, 'r', b, 'l', k); }
      if (p.kind === 'highfive') { const k = window_(t, 0.36, 0.48, 0.72, 0.9); C.addVectors(a.root.position, b.root.position).multiplyScalar(0.5); C.y += 1.28; this.clasp(a, 'r', b, 'r', k, C); }
      if (p.kind === 'celebrate') { const k = window_(t, 0.48, 0.62, 0.74, 0.9); this.clasp(a, 'l', b, 'r', k); this.clasp(a, 'r', b, 'l', k); }
      if (p.kind === 'sit') this.clasp(a, 'l', b, 'r', smoothstep(t, 1.1, 1.7));
      if (p.kind === 'dance') { const f = (Math.max(0, t) * DANCE_PATH.fps) % DANCE_PATH.frames, i = Math.floor(f), j = (i + 1) % DANCE_PATH.frames, w = [6, 7].map((c) => lerp(DANCE_PATH.data[i][c], DANCE_PATH.data[j][c], f - i) * smoothstep(t, 0, 0.5)); this.grip.l = damp(this.grip.l, smoothstep(w[0], 0.3, 0.7), 9, dt); this.grip.r = damp(this.grip.r, smoothstep(w[1], 0.3, 0.7), 9, dt); const near = (i, j) => smoothstep(-x.at(`wrist${i}`, A).distanceTo(y.at(`wrist${j}`, B)), -0.72, -0.5); this.clasp(a, 'l', b, 'r', this.grip.l * near('l', 'r')); this.clasp(a, 'r', b, 'l', this.grip.r * near('r', 'l')); } // hold on while the arms can reach, let go for the turns
      if (p.kind === 'climb' && !p.v) { const k = window_(t, 0.15, 0.35, 0.9, 1.1); y.at('footl', A); for (const [s, o] of [['l', 0.05], ['r', -0.05]]) { B.copy(A); B.y -= 0.08; B.x += Math.cos(a.yaw) * o; B.z -= Math.sin(a.yaw) * o; x.grasp(s, B, k); } }
      if (p.kind === 'climb' && p.v) { const h = p.v === 1 ? 'r' : 'l'; this.clasp(a, h, b, h, window_(t, 0.5, 0.64, 1.3, 1.55)); }
    }
    if (p.kind === 'piggyback' && p.phase !== 'approach') { const k = this.seat.k; for (const s of ['l', 'r']) { y.at(`lowerleg${s}`, A); A.y -= 0.05; x.grasp(s, A, ease((k - 0.5) * 2)); x.at(`upperarm${s}`, B); B.y += 0.1; y.grasp(s, B, ease((k - 0.4) * 2) * 0.85); } }
    if (p.kind === 'carry' && p.phase !== 'approach') { const k = ease((this.seat.k - 0.5) * 2); y.at('chest', A); B.set(0, -0.02, -0.24).applyQuaternion(y.bones.chest.getWorldQuaternion(Q)); x.grasp('r', A.add(B), k); y.at('lowerlegl', A); y.at('lowerlegr', B); A.add(B).multiplyScalar(0.5); A.y -= 0.1; x.grasp('l', A, k); x.at('upperarmr', C); C.y += 0.11; y.grasp('l', C, k); }
  }
  /** Joined hands hang between the shoulders and swing once per stride, with the timing of a recorded couple. */
  walkingHands(dt, p, lead, mate) {
    const x = lead.animator, y = mate.animator, sin = Math.sin(lead.yaw), cos = Math.cos(lead.yaw), dx = mate.root.position.x - lead.root.position.x, dz = mate.root.position.z - lead.root.position.z, left = dx * cos - dz * sin, gap = Math.hypot(dx, dz), speed = (lead.motion.speed + mate.motion.speed) / 2, mateLeft = -(dx * Math.cos(mate.yaw) - dz * Math.sin(mate.yaw)), near = gap < 1.42 && Math.abs(left) > 0.3 && Math.abs(mateLeft) > 0.2 && lead.motion.grounded === mate.motion.grounded ? 1 : 0;
    const side = this.side ?? (left > 0 ? 1 : -1); if (left * side < -0.25 && this.grip.l < 0.15) this.side = left > 0 ? 1 : -1; else this.side = side; const ok = near && left * this.side > 0.15 && this.ending !== true; this.grip.l = damp(this.grip.l, ok ? 1 : 0, ok ? 7 : 12, dt); const k = this.grip.l; if (k < 0.01) return;
    if (speed > 0.6) y.phase += Math.atan2(Math.sin((x.phase - y.phase) * 6.283), Math.cos((x.phase - y.phase) * 6.283)) / 6.283 * Math.min(1, dt * 5); y.phase = (y.phase + 1) % 1; // fall into step
    const f = ((x.phase + 0.92) % 1) * HAND_SWING.length, i = Math.floor(f) % HAND_SWING.length, j = (i + 1) % HAND_SWING.length, e = f - Math.floor(f); this.swing = damp(this.swing, smoothstep(speed, 0.4, 2.2) * (1 - smoothstep(speed, 3.5, 5.5) * 0.45), 4, dt);
    const sa = this.side > 0 ? 'l' : 'r', sb = mateLeft > 0 ? 'l' : 'r'; x.at(`upperarm${sa}`, A); y.at(`upperarm${sb}`, B); C.addVectors(A, B).multiplyScalar(0.5); const half = A.distanceTo(B) / 2, drop = Math.sqrt(Math.max(0.01, 0.4 * 0.4 - half * half)), fwd = lerp(HAND_SWING[i][0], HAND_SWING[j][0], e) * this.swing, up = lerp(HAND_SWING[i][1], HAND_SWING[j][1], e) * this.swing, reach = drop * 0.85;
    const angle = fwd * 0.75; C.y -= reach * Math.cos(angle) - up * 0.06; C.x += sin * Math.sin(angle) * reach * 1.15; C.z += cos * Math.sin(angle) * reach * 1.15; this.clasp(lead, sa, mate, sb, k, C);
  }
  /** Put Luna's hat where it belongs right now, carried over by her own hand. */
  wear(dt, p, luna, sol) {
    const bone = luna.animator.bones.hatbase; if (!bone) return; const leads = p && (luna === this.viewOf?.(p.a)), busy = p && !(p.phase === 'approach' && !['hug', 'kiss', 'sit', 'carry', 'piggyback', 'climb'].includes(p.kind)); let want = busy ? HAT[p.kind] : null; if (typeof want === 'function') want = want(leads); want ??= 'head'; if (want.startsWith('partner') && !sol) want = 'back'; if (p?.kind === 'sit' && this.t < 0.2 && p.phase === 'scene') want = 'head'; if (p?.phase === 'approach' && want !== 'head') want = 'head'; if (p?.phase === 'scene' && ['hug', 'kiss'].includes(p.kind) && this.t > PARTNER[p.kind].back + 0.1) want = 'head';
    luna.hatRest ??= { p: bone.position.clone(), q: bone.quaternion.clone() }; const h = this.hat; if (p?.kind === 'dance') { if (this.stage?.t0 !== p.t0) { /* on the far side, out of the way */ const e = this.eye, far = e && (e.x - p.x) * Math.cos(p.yaw) - (e.z - p.z) * Math.sin(p.yaw) > 0 ? -1 : 1; this.stage = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, t0: p.t0, side: far }; } } else if (h.to !== 'ground' && h.k >= 1) this.stage = null; bone.parent.updateWorldMatrix(true, false); if (h.to !== want) { h.from.copy(h.k >= 1 ? this.hatAt(h.to, luna, sol, N) : h.last ?? this.hatAt(h.to, luna, sol, N)); N.copy(luna.root.matrixWorld).invert(); h.from.premultiply(N); h.to = want; h.k = 0; } h.k = Math.min(1, h.k + dt / 0.42);
    if (h.to === 'head' && h.k >= 1) { if (!h.rested) { bone.position.copy(luna.hatRest.p); bone.quaternion.copy(luna.hatRest.q); bone.updateWorldMatrix(false, true); h.rested = true; } return; } h.rested = false; luna.hatRest ??= { p: bone.position.clone(), q: bone.quaternion.clone() };
    const goal = this.hatAt(h.to, luna, sol, M), k = ease(h.k); if (k < 1) { N.multiplyMatrices(luna.root.matrixWorld, h.from); N.decompose(A, Q, D); goal.decompose(B, Q2, D); A.lerp(B, k); A.y += Math.sin(k * Math.PI) * 0.16; Q.slerp(Q2, k); goal.compose(A, Q, D); (h.last ??= new THREE.Matrix4()).copy(goal); const reach = Math.sin(k * Math.PI), s = p && (p.kind === 'sit' || p.kind === 'carry') ? 'r' : 'r'; B.set(-0.42, -0.2, 0.1).applyMatrix4(goal); luna.animator.grasp(s, B, reach * 0.9); }
    N.copy(bone.parent.matrixWorld).invert().multiply(goal); N.decompose(bone.position, bone.quaternion, bone.scale); bone.scale.copy(ONE); bone.updateWorldMatrix(false, true);
  }
  /** World transform of the hat for each place it can be. Offsets are in the rig's units, relative to how it sits on a head. */
  hatAt(place, luna, sol, out) {
    const an = luna.animator, r = (luna.hatRest ??= { p: an.bones.hatbase.position.clone(), q: an.bones.hatbase.quaternion.clone() }), on = (v) => { v.animator.bones.head.updateWorldMatrix(true, false); return out.copy(v.animator.bones.head.matrixWorld).multiply(N2.compose(r.p, r.q, ONE)); }, offset = (x, y, z, pitch) => out.multiply(N2.compose(D.set(x, y, z), Q2.setFromAxisAngle(X, pitch), ONE));
    if (place === 'partner') { on(sol); return offset(0, 0.1, 0, 0.04); }
    if (place === 'back' || place === 'partnerBack') { const w = place === 'back' ? luna : sol, rest = (w.chestRest ??= chestRest(w)); w.animator.bones.chest.updateWorldMatrix(true, false); out.copy(w.animator.bones.chest.matrixWorld).multiply(rest); return offset(0, 1.02, -0.58, -1.75); }
    if (place === 'ground' && this.stage) { out.compose(D.set(this.stage.x, this.stage.y, this.stage.z), Q2.setFromAxisAngle(Y, this.stage.yaw), ONE).multiply(N2.makeScale(BODY_SCALE, BODY_SCALE, BODY_SCALE)); return offset(1.75 * this.stage.side, 0.05, 0, 0.42); }
    if (place === 'ground') { out.copy(luna.root.matrixWorld).multiply(N2.makeScale(BODY_SCALE, BODY_SCALE, BODY_SCALE)); const p = this.pair, side = p && p.a && this.viewOf?.(p.a) === luna ? -1 : 1; return offset(side * 1.15, 0.05, 0.15, 0.42); }
    return on(luna);
  }
}
const Q2 = new THREE.Quaternion(), N2 = new THREE.Matrix4(), M0 = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
/** Chest space to the character's own standing frame, at rest. */
function chestRest(view) { const m = new THREE.Matrix4(), bones = view.animator.lib; let i = bones.index.chest; const chain = []; let b = view.animator.bones.chest; while (b && b !== view.model) { chain.unshift(b); b = b.parent; } for (const o of chain) { const k = bones.index[o.name]; m.multiply(new THREE.Matrix4().compose(k === bones.index.hips ? new THREE.Vector3().fromArray(bones.rest, bones.hips) : o.position, k === undefined ? o.quaternion : new THREE.Quaternion().fromArray(bones.rest, k * 4), new THREE.Vector3(1, 1, 1))); } return i === undefined ? m : m.invert(); }
export { inPair, other };
