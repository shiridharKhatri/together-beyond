import RAPIER from '@dimforge/rapier3d-compat';
import { FLOE, MOVE } from '../constants/game.js';
import { modelCollider } from './level.js';
import { moverPos, waterLevel } from './movers.js';
import { scatterTrees } from './scatter.js';

let ready;
export const initPhysics = () => (ready ??= RAPIER.init());

const ENV = 0x0001, PLAYER = 0x0002, BARRIER = 0x0004; // barriers stop feet, not cameras
const ENV_GROUPS = (ENV << 16) | PLAYER, PLAYER_GROUPS = (PLAYER << 16) | ENV | BARRIER, VIEW_GROUPS = (PLAYER << 16) | ENV;
const rad = Math.PI / 180;
const yawQuat = (deg = 0) => ({ x: 0, y: Math.sin(deg * rad / 2), z: 0, w: Math.cos(deg * rad / 2) });

/** Collision world built from a level. Used identically by the server, client prediction and headless tests. */
export class PhysicsWorld {
  /** @param states map id -> entity state; `states.get(id)` must return {on, phase0, rate, tick0} */
  constructor(level, states) {
    Object.assign(this, { level, states, info: new Map(), movers: [], solids: [], floes: [], dirty: true, lastTick: -1 });
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.terrainCollider();
    for (const b of level.blocks) this.box(b.pos, b.half, b.yaw, { surface: b.surface ?? 'stone' });
    for (const b of level.barriers) this.box(b.pos, b.half, 0, { surface: 'stone' }).setCollisionGroups((BARRIER << 16) | PLAYER);
    for (const s of level.statics) if (s.collide !== false) this.model(s);
    for (const t of scatterTrees(level)) this.model({ model: t.model, pos: t.pos, yaw: 0, scale: t.scale });
    for (const e of level.entities) {
      if (e.type === 'mover') {
        const c = this.box(e.a, e.half, e.yaw, { surface: e.surface ?? 'stone', mover: this.movers.length, entity: e.id, bounce: e.bounce });
        this.movers.push({ def: e, collider: c, pos: [...e.a] });
      } else if (e.type === 'solid') {
        const c = e.shape === 'cylinder'
          ? this.add(RAPIER.ColliderDesc.cylinder(e.half[1], e.half[0]).setTranslation(...e.pos), { surface: e.surface ?? 'wood', bounce: e.bounce, entity: e.id })
          : this.box(e.pos, e.half, e.yaw, { surface: e.surface ?? 'wood', bounce: e.bounce, entity: e.id });
        this.solids.push({ def: e, collider: c, on: true });
      }
    }
    for (let i = 0; i < FLOE.max; i++) { const c = this.box([0, -500 - i, 0], FLOE.half, 0, { surface: 'ice', entity: `floe${i}` }); c.setEnabled(false); this.floes.push({ collider: c, on: false, x: 0, y: 0, z: 0 }); }
    this.waters = level.entities.filter((e) => e.type === 'water');
    this.climbs = level.entities.filter((e) => e.type === 'climb');

    this.controller = this.world.createCharacterController(MOVE.offset);
    const c = this.controller;
    c.setMaxSlopeClimbAngle(MOVE.maxSlope * rad); c.setMinSlopeSlideAngle((MOVE.maxSlope + 2) * rad);
    c.enableAutostep(MOVE.stepHeight, 0.18, false); c.enableSnapToGround(MOVE.snap); c.setApplyImpulsesToDynamicBodies(false);
    this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.world.step();
  }

  terrainCollider() {
    const t = this.level.terrain, nr = t.nz - 1, nc = t.nx - 1, h = new Float32Array(t.nx * t.nz);
    for (let i = 0; i < t.nx; i++) for (let j = 0; j < t.nz; j++) h[i * t.nz + j] = t.heights[j * t.nx + i]; // Rapier is column-major, rows along z
    const sx = nc * t.cell, sz = nr * t.cell;
    this.add(RAPIER.ColliderDesc.heightfield(nr, nc, h, { x: sx, y: 1, z: sz }, RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES).setTranslation(t.minX + sx / 2, 0, t.minZ + sz / 2), { surface: 'terrain' });
  }
  add(desc, info) { const c = this.world.createCollider(desc.setCollisionGroups(ENV_GROUPS)); this.info.set(c.handle, info); return c; }
  box(p, h, yaw, info) { return this.add(RAPIER.ColliderDesc.cuboid(...h).setTranslation(...p).setRotation(yawQuat(yaw)), info); }
  model(s) {
    const d = modelCollider(s.model); if (!d) return;
    const k = s.scale ?? 1, surface = /Rock|Brick/.test(s.model) ? 'stone' : 'wood';
    if (d[0] === 'cyl') return this.add(RAPIER.ColliderDesc.cylinder(d[2] * k, d[1] * k).setTranslation(s.pos[0], s.pos[1] + d[3] * k, s.pos[2]), { surface });
    const [, hx, hy, hz, cy] = d, pos = [s.pos[0], s.pos[1] + cy * k, s.pos[2]];
    if (d[0] === 'box') return this.box(pos, [hx * k, hy * k, hz * k], s.yaw, { surface });
    const pts = []; // octagonal prism narrowing upward – close enough to a boulder, with no snagging corners
    for (const [y, r] of [[-1, 1], [0.35, 0.95], [1, 0.55]]) for (let i = 0; i < 8; i++) pts.push(Math.cos(i * Math.PI / 4) * hx * r * k, y * hy * k, Math.sin(i * Math.PI / 4) * hz * r * k);
    this.add(RAPIER.ColliderDesc.convexHull(new Float32Array(pts)).setTranslation(...pos).setRotation(yawQuat(s.yaw)), { surface });
  }

  createCharacter() {
    const c = this.world.createCollider(RAPIER.ColliderDesc.capsule(MOVE.height / 2 - MOVE.radius, MOVE.radius).setCollisionGroups(PLAYER_GROUPS));
    this.dirty = true; return c;
  }

  /** Put every mover and switchable solid where it belongs at `tick`. Cheap when nothing changed. */
  sync(tick) {
    for (const m of this.movers) {
      const [x, y, z] = m.pos; moverPos(m.def, this.states.get(m.def.id), tick, m.pos);
      if (x !== m.pos[0] || y !== m.pos[1] || z !== m.pos[2]) { m.collider.setTranslation({ x: m.pos[0], y: m.pos[1], z: m.pos[2] }); this.dirty = true; }
    }
    for (const s of this.solids) { const on = this.states.get(s.def.id).on; if (on !== s.on) { s.on = on; s.collider.setEnabled(on); this.dirty = true; } }
    if (this.dirty) { this.world.step(); this.dirty = false; }
    this.lastTick = tick;
  }
  setFloe(i, f) {
    const s = this.floes[i], on = !!f;
    if (on === s.on && (!on || (f.x === s.x && f.z === s.z))) return;
    s.on = on; if (on) { Object.assign(s, { x: f.x, y: f.y, z: f.z }); s.collider.setTranslation({ x: f.x, y: f.y, z: f.z }); }
    s.collider.setEnabled(on); this.dirty = true;
  }

  groundBelow(x, y, z, max = 0.6) {
    this.ray.origin.x = x; this.ray.origin.y = y; this.ray.origin.z = z;
    const hit = this.world.castRay(this.ray, max, true, undefined, PLAYER_GROUPS);
    return hit ? { info: this.info.get(hit.collider.handle), distance: hit.timeOfImpact } : null;
  }
  /** Distance to the first obstacle along a ray, or max. Used by the camera and ability line checks. */
  probe(from, dir, max, radius = 0.2) {
    const hit = this.world.castShape({ x: from[0], y: from[1], z: from[2] }, { x: 0, y: 0, z: 0, w: 1 }, { x: dir[0], y: dir[1], z: dir[2] }, this.ball ??= new RAPIER.Ball(radius), 0, max, true, undefined, VIEW_GROUPS);
    return hit ? hit.time_of_impact ?? hit.timeOfImpact : max;
  }
  waterAt(x, y, z, tick) {
    for (const w of this.waters) if (Math.abs(x - w.pos[0]) <= w.half[0] && Math.abs(z - w.pos[2]) <= w.half[2]) {
      const level = waterLevel(w, this.states.get(w.id), tick);
      if (y < level && y > level - w.depth) return { def: w, level };
    }
    return null;
  }
  climbAt(x, y, z) {
    for (const c of this.climbs) if (this.states.get(c.id).on && Math.abs(x - c.pos[0]) <= c.half[0] && Math.abs(z - c.pos[2]) <= c.half[2] && y >= c.pos[1] - c.half[1] - 0.6 && y <= c.pos[1] + c.half[1]) return c;
    return null;
  }
  dispose() { this.world.free(); }
}
export { PLAYER_GROUPS, RAPIER };
