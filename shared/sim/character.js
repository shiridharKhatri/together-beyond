import { BTN, DT, MODE, MOVE } from '../constants/game.js';
import { PLAYER_GROUPS } from './physics-world.js';
import { moverPos } from './movers.js';

export const createCharacterState = (pos = [0, 0, 0]) => ({
  x: pos[0], y: pos[1], z: pos[2], vx: 0, vy: 0, vz: 0, fx: 0, fz: -1, mode: MODE.WALK, grounded: false,
  coyote: 0, jumpBuf: 0, buttons: 0, ground: -1, tick: 0, carrying: false, frozen: false, surface: 'terrain', jumped: false, landed: 0, bounced: false,
});
// Fields that must match between server and client for prediction to hold.
export const SIM_FIELDS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'fx', 'fz', 'mode', 'grounded', 'coyote', 'jumpBuf', 'buttons', 'ground', 'tick', 'carrying', 'frozen'];

const A = [0, 0, 0], B = [0, 0, 0];
const WALKABLE = 0.66; // cosine of the steepest slope that counts as standing, just past MOVE.maxSlope
const FOOTING = [[0, 0], [-1, 0], [1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]; // forward, right


/**
 * Raise the capsule, move it by this tick's travel and lower it again. It comes to rest on the edge of the step, so a
 * stair is climbed over several ticks at walking speed instead of in one jump. Returns the movement, or null if blocked.
 */
function stepUp(pw, collider, s, want, travel, rise, got, centreY) {
  const c = pw.controller, at = { x: s.x, y: s.y + centreY, z: s.z }; collider.setTranslation(at); c.computeColliderMovement(collider, { x: 0, y: rise, z: 0 }, undefined, PLAYER_GROUPS); const up = c.computedMovement().y; if (up < 0.02) return null;
  collider.setTranslation({ x: at.x, y: at.y + up, z: at.z }); c.computeColliderMovement(collider, { x: want.x, y: 0, z: want.z }, undefined, PLAYER_GROUPS); const m = c.computedMovement(), along = (m.x * want.x + m.z * want.z) / travel; if (along < travel * 0.5 || along <= (got.x * want.x + got.z * want.z) / travel + 1e-4) return null;
  const drop = pw.clearBelow(collider, at.x + m.x, at.y + up, at.z + m.z, up + 0.05); return { x: m.x, y: up - Math.max(0, drop - MOVE.offset), z: m.z };
}

/** Height of level, dry ground just beyond a swimmer, or 0. */
function bankAhead(pw, s, dx, dz) {
  const top = s.y + 1.95; let high = 0;
  for (const d of [0.6, 1, 1.45, 1.8]) { const g = pw.groundBelow(s.x + dx * d, top, s.z + dz * d, 1.7); if (!g) continue; if (g.distance < 0.1) return 0; high = Math.max(high, top - g.distance - s.y); if (g.up > 0.78 && high > 0.3) return high; } // a rock on the rim has to be cleared too
  return 0;
}

const NO_OPTIONS = {};
/** Fit the character's capsule to what it is carrying. Returns the height of its centre above the feet. */
function fit(collider, height, radius) { if (collider.fitH !== height || collider.fitR !== radius) { collider.setRadius(radius); collider.setHalfHeight(height / 2 - radius); collider.fitH = height; collider.fitR = radius; } return height / 2 + MOVE.offset; }

/** Is (x, z) inside the hard limits of the valley that stepCharacter enforces? */
export function inValley(level, x, z, margin = 0) { const t = level.terrain, v = t.valley(z); return Math.abs(x - v.x) <= v.w + 1.4 - margin && z <= t.spec.endMaxZ + 1 - margin && z >= t.spec.endMinZ - 1 + margin; }

/**
 * Advance one character by one fixed tick. Deterministic given (state, input, world state, tick).
 * @param o for partnered movement: {walk, run, sprint, jump, turn, height, radius, loaded} limits, or drive: {vx, vz, fx, fz} to steer directly
 */
export function stepCharacter(pw, collider, s, input, tick, o = NO_OPTIONS) {
  const radius = o.radius ?? MOVE.radius, centreY = fit(collider, o.height ?? MOVE.height, radius), loaded = s.carrying || !!o.loaded, drive = o.drive;
  pw.sync(tick);
  const pressed = input.buttons & ~s.buttons; let slope = null;
  s.jumped = false; s.bounced = false; s.landed = 0;

  // ride whatever we stood on last tick
  if (s.ground >= 0 && s.tick > 0 && tick > s.tick) {
    const m = pw.movers[s.ground], st = pw.states.get(m.def.id);
    moverPos(m.def, st, s.tick, A); moverPos(m.def, st, tick, B);
    const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2];
    if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 2) { s.x += dx; s.y += dy; s.z += dz; }
  }
  s.tick = tick; s.buttons = input.buttons;
  if (pw.unstick(s, centreY, radius, o.height ?? MOVE.height)) s.ground = -1; // something grew or froze around us

  let mx = s.frozen ? 0 : input.mx, mz = s.frozen ? 0 : input.mz;
  const mag = Math.hypot(mx, mz); if (mag > 1) { mx /= mag; mz /= mag; }
  const amount = Math.min(1, mag);
  if (pressed & BTN.JUMP && !s.frozen) s.jumpBuf = MOVE.jumpBufferTicks; else if (s.jumpBuf > 0) s.jumpBuf--;

  const water = pw.waterAt(s.x, s.y + 0.1, s.z, tick), depth = water ? water.level - s.y : 0;
  const climb = loaded || drive ? null : pw.climbAt(s.x, s.y + 0.6, s.z);
  const into = climb ? -(mx * climb.normal[0] + mz * climb.normal[1]) : 0;
  if (climb && (s.mode === MODE.CLIMB || (amount > 0.3 && into > 0.35 * amount))) s.mode = MODE.CLIMB;
  else if (s.mode === MODE.CLIMB) { s.mode = MODE.WALK; if (s.vy > 0) s.vy = 5.2; } // cleared the top: a small hop carries us over the lip
  else if (s.mode === MODE.SWIM ? depth < 0.95 : depth > 1.2) s.mode = s.mode === MODE.SWIM ? MODE.WALK : MODE.SWIM;

  if (s.mode === MODE.SWIM) {
    const k = 1 - 0.92; s.vx += (mx * MOVE.swim - s.vx) * k; s.vz += (mz * MOVE.swim - s.vz) * k;
    if (water?.def.flow) { s.vx += water.def.flow[0] * DT; s.vz += water.def.flow[1] * DT; }
    const target = (depth - 1.12) * 5; s.vy += (Math.max(-4, Math.min(3.2, target)) - s.vy) * 0.14;
    if (s.jumpBuf > 0 && depth < 1.5) { s.vy = 5.4; s.jumpBuf = 0; s.mode = MODE.WALK; s.jumped = true; }
    else if (amount > 0.3 && depth < 1.3 && !water?.def.hazard && s.vx * mx + s.vz * mz < MOVE.swim * 0.35 * amount * amount) { const rise = bankAhead(pw, s, mx / amount, mz / amount); if (rise) { s.vy = Math.sqrt(2 * MOVE.fallGravity * (rise + 0.2)); s.mode = MODE.WALK; s.jumped = true; } } // swimming against a bank hauls you out
    s.ground = -1;
  } else if (s.mode === MODE.CLIMB) {
    const tx = -climb.normal[1], tz = climb.normal[0], side = mx * tx + mz * tz;
    s.vy = into * MOVE.climb;
    s.vx = tx * side * MOVE.climb * 0.7 - climb.normal[0] * 1.2; s.vz = tz * side * MOVE.climb * 0.7 - climb.normal[1] * 1.2;
    s.fx = -climb.normal[0]; s.fz = -climb.normal[1];
    if (s.jumpBuf > 0) { s.mode = MODE.WALK; s.vx = climb.normal[0] * 5; s.vz = climb.normal[1] * 5; s.vy = 7; s.jumpBuf = 0; s.jumped = true; }
    if (s.grounded && into < -0.2) s.mode = MODE.WALK;
    s.ground = -1;
  } else {
    const walk = o.walk ?? MOVE.walk, top = s.carrying ? MOVE.carry : input.buttons & BTN.SPRINT ? o.sprint ?? MOVE.sprint : amount < 0.55 ? walk : o.run ?? MOVE.run;
    const gait = amount < 0.05 ? 0 : amount < 0.55 ? walk * (amount / 0.55) : top;
    let speed = gait * (1 - Math.min(0.28, depth * 0.23));
    if (s.grounded && speed > 0.1) { const g = pw.groundBelow(s.x, s.y + 0.35, s.z, 0.75); if (g?.up > WALKABLE) { slope = g; if (!drive) speed *= 1 - Math.max(-0.05, Math.min(0.2, -(g.nx * mx + g.nz * mz) / g.up / amount * 0.24)); } } // hills cost a little effort, and give a little back
    const tx = drive ? drive.vx : amount ? mx / (mag > 1 ? 1 : mag || 1) * speed : 0, tz = drive ? drive.vz : amount ? mz / (mag > 1 ? 1 : mag || 1) * speed : 0; if (drive) speed = Math.hypot(tx, tz);
    const faster = speed * speed >= s.vx * s.vx + s.vz * s.vz - 0.01;
    const rate = (s.grounded ? (faster ? MOVE.accelGround : MOVE.decelGround) : speed > 0.1 ? MOVE.accelAir : MOVE.decelAir) * (pw.slippery && s.grounded ? 0.3 : 1);
    const pace = Math.hypot(s.vx, s.vz), surge = !drive && faster && s.grounded && pace > MOVE.run * 0.98 && tx * s.vx + tz * s.vz > 0.7 * speed * pace; // the last stretch into a sprint builds up
    const dx = tx - s.vx, dz = tz - s.vz, d = Math.hypot(dx, dz), max = (surge ? MOVE.accelSprint : rate) * DT;
    if (d <= max) { s.vx = tx; s.vz = tz; } else { s.vx += dx / d * max; s.vz += dz / d * max; }
    if (s.grounded) s.coyote = MOVE.coyoteTicks; else if (s.coyote > 0) s.coyote--;
    if (s.jumpBuf > 0 && s.coyote > 0 && o.jump !== 0) { s.vy = s.carrying ? MOVE.jump * 0.8 : MOVE.jump * (o.jump ?? 1); s.jumpBuf = 0; s.coyote = 0; s.grounded = false; s.ground = -1; s.jumped = true; }
    else {
      const g = s.vy > MOVE.jump || (s.vy > 0 && input.buttons & BTN.JUMP) ? MOVE.gravity : MOVE.fallGravity;
      const hang = !s.grounded && input.buttons & BTN.JUMP && Math.abs(s.vy) < 1.4 ? 0.72 : 1; // a breath of extra time at the top of a held jump, to aim the landing
      s.vy = Math.max(-MOVE.terminal, s.vy - g * hang * DT);
    }
  }
  if (s.mode !== MODE.CLIMB && (drive || amount > 0.1)) { // turn towards travel, quickly but not instantly
    const yaw = Math.atan2(s.fx, s.fz), target = drive ? Math.atan2(drive.fx, drive.fz) : Math.atan2(mx, mz), limit = o.turn ?? 0.3;
    const delta = Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw));
    const next = yaw + Math.max(-limit, Math.min(limit, delta));
    s.fx = Math.sin(next); s.fz = Math.cos(next);
  }

  // resolve against the world
  const was = s.grounded, fallSpeed = -s.vy, c = pw.controller;
  if (s.mode === MODE.WALK && s.vy <= 0) c.enableSnapToGround(MOVE.snap); else c.disableSnapToGround();
  collider.setTranslation({ x: s.x, y: s.y + centreY, z: s.z });
  const want = { x: s.vx * DT, y: s.vy * DT, z: s.vz * DT };
  if (slope && was && !s.jumped && s.mode === MODE.WALK) want.y += Math.max(0, -(slope.nx * want.x + slope.nz * want.z) / slope.up); // follow the hill rather than pushing into it
  c.computeColliderMovement(collider, want, undefined, PLAYER_GROUPS);
  let got = c.computedMovement(), wall = false; for (let i = 0; i < c.numComputedCollisions() && !wall; i++) { const n = c.computedCollision(i)?.normal1; wall = !!n && n.y < WALKABLE && n.x * want.x + n.z * want.z < 0; }
  // Blocked by something low with a flat top: step onto it, or in mid-air with jump held, get a boost over the lip.
  const travel = Math.hypot(want.x, want.z); let stepped = false;
  const mantle = !was && !loaded && !drive && (input.buttons & BTN.JUMP) && s.vy > -2;
  if ((was || mantle) && s.mode === MODE.WALK && travel > 0.003 && Math.hypot(got.x, got.z) < travel * 0.9) {
    const reach = radius + 0.14, maxRise = was ? MOVE.stepHeight : 0.8, startY = s.y + maxRise + 0.05;
    const ground = pw.groundBelow(s.x + want.x / travel * reach, startY, s.z + want.z / travel * reach, maxRise + 0.02);
    const rise = ground && startY - ground.distance - s.y + MOVE.offset;
    if (ground?.up > 0.8 && rise > -0.03 && rise <= MOVE.stepHeight + MOVE.offset) { // a rise of nothing is a seam between two level blocks
      const up = stepUp(pw, collider, s, want, travel, Math.max(0, rise) + 0.03, got, centreY); if (up) { got = up; s.vy = 0; stepped = true; }
    } else if (ground?.up > 0.8 && rise > MOVE.stepHeight && rise <= maxRise + MOVE.offset) {
      // Sweep the capsule up and across first, so overhangs, gates and narrow shelves still block it.
      c.computeColliderMovement(collider, { x: 0, y: rise, z: 0 }, undefined, PLAYER_GROUPS);
      if (c.computedMovement().y >= rise - 0.015) {
        collider.setTranslation({ x: s.x, y: s.y + centreY + rise, z: s.z }); const k = reach / travel; c.computeColliderMovement(collider, { x: want.x * k, y: 0, z: want.z * k }, undefined, PLAYER_GROUPS); const m = c.computedMovement();
        if ((m.x * want.x + m.z * want.z) / travel > reach * 0.97) s.vy = Math.max(s.vy, Math.sqrt(2 * MOVE.gravity * (rise + 0.06)));
      }
    }
  }
  if (!was && !stepped && s.mode === MODE.WALK && got.y > Math.max(0, want.y) + 0.004 && s.vy !== 0) { // running into a wall in mid-air must not convert into climbing it
    collider.setTranslation({ x: s.x, y: s.y + centreY, z: s.z }); c.computeColliderMovement(collider, { x: 0, y: want.y, z: 0 }, undefined, PLAYER_GROUPS); got = c.computedMovement();
  }
  s.x += got.x; s.y += got.y; s.z += got.z;
  s.grounded = s.mode !== MODE.SWIM && (stepped || c.computedGrounded()) && s.vy <= 0.01; // a swimmer touching the bottom must still float up
  // The valley's edge is a hard limit: its slopes are steep, but noise leaves a few climbable seams.
  const t = pw.level.terrain, v = t.valley(s.z), edge = v.w + 1.4;
  if (s.x > v.x + edge) { s.x = v.x + edge; if (s.vx > 0) s.vx = 0; } else if (s.x < v.x - edge) { s.x = v.x - edge; if (s.vx < 0) s.vx = 0; }
  if (s.z > t.spec.endMaxZ + 1) { s.z = t.spec.endMaxZ + 1; if (s.vz > 0) s.vz = 0; } else if (s.z < t.spec.endMinZ - 1) { s.z = t.spec.endMinZ - 1; if (s.vz < 0) s.vz = 0; }
  const wl = Math.hypot(want.x, want.z), gl = Math.hypot(got.x, got.z);
  // walls take speed away; a walkable slope does not
  if (wl > 1e-5 && gl < wl * 0.96 && (wall || !was || s.mode !== MODE.WALK)) { s.vx = got.x / DT; s.vz = got.z / DT; }
  if (s.vy > 0 && got.y < want.y * 0.4) s.vy = 0;

  s.ground = -1;
  if (s.grounded) {
    // The controller calls any touched face "ground", even a cliff we only lean on. Standing needs footing under the feet.
    let g = null, steep = null; const R = 0.29;
    for (const [f, r] of FOOTING) { const q = pw.groundBelow(s.x + (s.fx * f + s.fz * r) * R, s.y + 0.35, s.z + (s.fz * f - s.fx * r) * R, 0.75); if (q?.up > WALKABLE) { g = q; break; } if (q && !steep) steep = q; }
    if (!g && s.mode !== MODE.CLIMB) {
      s.grounded = false; s.vy = Math.min(-2, -fallSpeed);
let nx = 0, nz = 0; if (steep) { nx = steep.nx; nz = steep.nz; } else for (let i = 0; i < c.numComputedCollisions(); i++) { const q = c.computedCollision(i); if (q && q.normal1.y > 0.05) { nx += q.normal1.x; nz += q.normal1.z; } } // slip off whatever we are resting against
      const l = Math.hypot(nx, nz); if (l > 1e-3) { const out = (s.vx * nx + s.vz * nz) / l; if (out < 1.8) { s.vx += nx / l * (1.8 - out); s.vz += nz / l * (1.8 - out); } }
      return s;
    }
    if (g?.info) { s.surface = g.info.surface; if (g.info.mover !== undefined) s.ground = g.info.mover; }
    if (!was && fallSpeed > 4) s.landed = fallSpeed;
    if (g?.info?.bounce) { s.vy = g.info.bounce; s.grounded = false; s.ground = -1; s.coyote = 0; s.bounced = true; } else if (s.vy < 0) s.vy = -1;
  }
  return s;
}
