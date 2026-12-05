import RAPIER from '@dimforge/rapier3d-compat';
import { FLOE, MOVE } from '../constants/game.js';
import { modelCollider, modelHulls } from './level.js';
import { moverPos, waterLevel } from './movers.js';
import { scatterRocks, scatterTrees } from './scatter.js';

let ready;
export const initPhysics = () => (ready ??= RAPIER.init());

const ENV = 0x0001, PLAYER = 0x0002, BARRIER = 0x0004; // barriers stop feet, not cameras
const ENV_GROUPS = (ENV << 16) | PLAYER, PLAYER_GROUPS = (PLAYER << 16) | ENV | BARRIER, VIEW_GROUPS = (PLAYER << 16) | ENV, ENV_ONLY = VIEW_GROUPS, ROUND = { x: 0, y: 0, z: 0, w: 1 };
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
    for (const r of scatterRocks(level)) this.model(r);
    this.fixtures(level);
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
    const k = s.scale ?? 1, surface = /Rock|Brick|Vase|Cauldron/.test(s.model) ? 'stone' : 'wood', hulls = modelHulls(s.model);
    if (hulls) { for (const h of hulls) { const d = RAPIER.ColliderDesc.convexHull(new Float32Array(h.map((v) => v * k))); if (d) this.add(d.setTranslation(...s.pos).setRotation(yawQuat(s.yaw)), { surface, model: s.model }); } return; }
    const d = modelCollider(s.model); if (!d) return;
    if (d[0] === 'cyl') return this.add(RAPIER.ColliderDesc.cylinder(d[2] * k, d[1] * k).setTranslation(s.pos[0], s.pos[1] + d[3] * k, s.pos[2]), { surface });
    const [, hx, hy, hz, cy] = d; return this.box([s.pos[0], s.pos[1] + cy * k, s.pos[2]], [hx * k, hy * k, hz * k], s.yaw, { surface });
  }
  /** Solid bodies for the things players walk up to: engines, standing stones, crystals, levers and lanterns. */
  fixtures(level) {
    const post = (x, y, z, r, h) => this.add(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(x, y + h / 2, z), { surface: 'stone', fixture: true });
    for (const e of level.entities) {
      const [x, y, z] = e.pos ?? [];
      if (e.type === 'obelisk') post(x, y - 0.2, z, 0.52, 3); else if (e.type === 'lever') post(x, y - 0.1, z, 0.42, 0.8);
      else if (e.style === 'machine') post(x, y - 0.1, z, 0.72, 2); else if (e.style === 'crystal') post(x, y - 0.2, z, 0.42, 1.8); else if (e.style === 'sprout') post(x, y - 0.1, z, 0.3, 0.9);
      else if (e.type === 'checkpoint' && e.order) { const lx = e.spawn[0][0] - 2.6, lz = e.spawn[0][2]; post(lx, level.terrain.height(lx, lz) - 0.1, lz, 0.34, 1.75); }
    }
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

  /**
   * Something solid can appear where a character stands: a mushroom grows, a vine rises, water freezes into a floe.
   * Only those switchable shapes count as trapping; the new spot must be clear of everything.
   * The character controller cannot leave a shape it starts inside, so a trapped character is moved to the nearest
   * free spot: first straight up (onto ice or a low cap), then outward in widening rings, at its own height or on the
   * ground there. Deterministic, so the server and both clients agree. Returns true when it moved the character.
   */
  unstick(s, centreY, radius, height) {
    const key = `${radius}:${height}`, shape = (this.probes ??= {})[key] ??= new RAPIER.Capsule(Math.max(0.05, height / 2 - radius), Math.max(0.05, radius - 0.05)), P = (this.probeAt ??= { x: 0, y: 0, z: 0 });
    const appears = (this.appearing ??= new Set([...this.solids.filter((x) => x.def.when).map((x) => x.collider.handle), ...this.floes.map((x) => x.collider.handle)]));
    const trapped = (x, y, z) => { P.x = x; P.y = y + centreY; P.z = z; return !!this.world.intersectionWithShape(P, ROUND, shape, undefined, PLAYER_GROUPS, undefined, undefined, (c) => appears.has(c.handle)); };
    const free = (x, y, z) => { P.x = x; P.y = y + centreY; P.z = z; return !this.world.intersectionWithShape(P, ROUND, shape, undefined, PLAYER_GROUPS); };
    if (!trapped(s.x, s.y, s.z)) return false; // only things that can appear around someone: ordinary contact with ground and walls is the controller's business
    const go = (x, y, z) => { s.x = x; s.y = y; s.z = z; s.vx = s.vz = 0; s.vy = Math.max(0, s.vy); return true; };
    for (let up = 0.2; up <= 1.6; up += 0.2) if (free(s.x, s.y + up, s.z)) return go(s.x, s.y + up + 0.08, s.z); // a little extra so the feet rest on top, not in it
    const t = this.level.terrain;
    for (let r = 0.35; r <= 5; r += 0.3) for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8, x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r, g = t.height(x, z) + 0.02;
      if (free(x, s.y, z)) return go(x, s.y, z); if (Math.abs(g - s.y) < 3 && free(x, g, z)) return go(x, g, z);
    }
    return false;
  }

  groundBelow(x, y, z, max = 0.6) {
    this.ray.origin.x = x; this.ray.origin.y = y; this.ray.origin.z = z;
    const hit = this.world.castRayAndGetNormal(this.ray, max, true, undefined, PLAYER_GROUPS);
    return hit ? { info: this.info.get(hit.collider.handle), distance: hit.timeOfImpact, up: hit.normal.y, nx: hit.normal.x, nz: hit.normal.z } : null;
  }
  /** How far a character's capsule centred at (x, y, z) can drop before touching something. */
  clearBelow(collider, x, y, z, max) {
    const hit = this.world.castShape({ x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: -1, z: 0 }, collider.shape, 0, max, true, undefined, PLAYER_GROUPS);
    return hit ? hit.time_of_impact ?? hit.timeOfImpact : max;
  }
  /** Is a capsule's width of space free along a horizontal line? */
  clearWay(x, y, z, dx, dz, dist, r = 0.24) { return !this.world.castShape({ x, y, z }, ROUND, { x: dx, y: 0, z: dz }, (this.balls ??= {})[r] ??= new RAPIER.Ball(r), 0, dist, true, undefined, PLAYER_GROUPS); }
  /** Can a character of this height stand here without touching anything? */
  headroom(x, y, z, height, r = MOVE.radius - 0.02) { const key = `${height}:${r}`, shape = (this.capsules ??= {})[key] ??= new RAPIER.Capsule(height / 2 - r, r); return !this.world.intersectionWithShape({ x, y: y + height / 2 + 0.06, z }, ROUND, shape, undefined, PLAYER_GROUPS); }
  /** Distance to a steep face straight ahead, or null. */
  wallAhead(x, y, z, dx, dz, max) { const hit = this.world.castRayAndGetNormal(new RAPIER.Ray({ x, y, z }, { x: dx, y: 0, z: dz }), max, true, undefined, ENV_ONLY); return hit && Math.abs(hit.normal.y) < 0.5 && hit.normal.x * dx + hit.normal.z * dz < -0.75 ? hit.timeOfImpact : null; }
  /** Distance to the first obstacle along a ray, or max. Used by the camera and ability line checks. */
  probe(from, dir, max, radius = 0.2) {
    const hit = this.world.castShape({ x: from[0], y: from[1], z: from[2] }, { x: 0, y: 0, z: 0, w: 1 }, { x: dir[0], y: dir[1], z: dir[2] }, this.ball ??= new RAPIER.Ball(radius), 0, max, true, undefined, VIEW_GROUPS);
    return hit ? hit.time_of_impact ?? hit.timeOfImpact : max;
  }
  /** Is there a clear line from a character's chest to a target? Walls and cliffs block powers; the target's own body does not. */
  canSee(s, p, moving = false) {
    const x = s.x, y = s.y + 1.2, z = s.z, dx = p[0] - x, dy = p[1] + 0.9 - y, dz = p[2] - z, d = Math.hypot(dx, dy, dz); if (d < 1.2) return true;
    const o = this.ray.origin, v = this.ray.dir; o.x = x; o.y = y; o.z = z; v.x = dx / d; v.y = dy / d; v.z = dz / d;
    const hit = this.world.castRay(this.ray, d, true, undefined, VIEW_GROUPS); v.x = 0; v.y = -1; v.z = 0; return !hit || hit.timeOfImpact > d - (moving ? 3.4 : 1.7);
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
