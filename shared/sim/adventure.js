import { EMOTES, MOVE, TICK_RATE } from '../constants/game.js';
import { PhysicsWorld } from './physics-world.js';
import { PuzzleSystem } from './puzzles.js';
import { createCharacterState } from './character.js';
import { inPair, stepPlayer } from './partner.js';
import { PartnerHost } from './partner-host.js';
import { DialogueHost } from '../dialogue/host.js';

const MAX_QUEUE = 30, TICK_SLACK = 20, IDLE_AFTER = 20;

/** The authoritative game: two characters, one puzzle state, one fixed tick. Knows nothing about sockets. */
export class AdventureSim {
  constructor(level, { seed, saved = null, intro = true } = {}) {
    this.level = level; this.tick = 1; this.players = new Map(); this.events = []; this.cinematic = null; this.finished = false; this.paused = false;
    this.puzzles = new PuzzleSystem(level, { seed, saved, tick: 1 });
    this.world = new PhysicsWorld(level, this.puzzles.states);
    this.partner = new PartnerHost(this); this.dialogue = new DialogueHost(this, seed);
    this.puzzles.canSee = (s, p, moving) => this.world.canSee(s, p, moving);
    this.puzzles.groundY = (x, z, y) => { const g = this.world.groundBelow(x, y, z, 12); return g ? y - g.distance : level.terrain.height(x, z); };
    if (intro && this.puzzles.checkpoint === 0) this.startCinematic('intro');
  }
  addPlayer(id, char) {
    const sim = createCharacterState(this.puzzles.spawnPoint(char));
    if (this.cinematic) sim.frozen = true;
    const p = { id, char, sim, collider: this.world.createCharacter(), aim: [0, -1], pressed: 0, held: 0, active: true, queue: [], budget: 4, lastSeq: 0, idle: 0, raw: 0, push: 0, generation: 0, safeTick: 0 };
    this.players.set(id, p); return p;
  }
  setActive(id, active) {
    const p = this.players.get(id); if (!p) return;
    if (!active) this.partner.abort('gone');
    p.active = active; p.queue.length = 0; p.held = 0; p.sim.buttons = 0; p.idle = 0;
    if (!active && p.sim.carrying) this.puzzles.drop(p, this.tick);
  }
  queueInput(id, input) {
    const p = this.players.get(id);
    if (!p || input.seq <= (p.queue.at(-1)?.seq ?? p.lastSeq)) return;
    if (p.queue.length >= MAX_QUEUE) p.queue.splice(0, MAX_QUEUE - 3);
    p.queue.push(input);
  }

  step() {
    if (this.paused) return this.drain();
    const tick = ++this.tick;
    this.puzzles.floes.forEach((f, i) => this.world.setFloe(i, f));
    for (const p of this.players.values()) {
      p.pressed = 0; p.raw = 0; p.bounced = false;
      if (!p.active) continue;
      p.budget = Math.min(p.budget + 1, 14); // one step per tick on average: bursts are fine, speed hacks are not
      let n = 0;
      while (p.queue.length && p.budget >= 1 && n < 4) { this.advance(p, p.queue.shift()); p.budget--; n++; p.idle = 0; }
      if (!n && ++p.idle > IDLE_AFTER) this.advance(p, { mx: 0, mz: 0, buttons: 0, tick, seq: p.lastSeq, ax: p.aim[0], az: p.aim[1] });
    }
    if (this.cinematic) this.updateCinematic(tick);
    const list = [...this.players.values()];
    this.puzzles.update(tick, list);
    for (const e of this.puzzles.drainEvents()) this.handle(e, list);
    for (const p of list) if (p.active && !this.cinematic) {
      const h = this.puzzles.hazardAt(p.sim, tick);
      if (h) this.respawn(p, h.id);
    }
    this.partner.update(tick); for (const e of this.events.slice()) this.dialogue.hear(e); this.dialogue.update(tick);
    return this.drain();
  }
  advance(p, i) {
    const t = Math.max(p.sim.tick, Math.min(this.tick + TICK_SLACK, Math.max(this.tick - TICK_SLACK, i.tick)));
    const before = p.sim.buttons, pair = this.partner.pair, mate = this.partner.mateOf(p.id), tied = inPair(pair, p.id) && pair.phase !== 'ask';
    stepPlayer(this.world, p, mate, i, t, pair); if (p.sim.bounced) p.bounced = true; const pressed = i.buttons & ~before;
    p.push = p.sim.frozen ? 0 : Math.hypot(i.mx, i.mz); p.raw |= p.sim.frozen ? 0 : pressed;
    if (!p.sim.frozen && !(tied && pair.kind !== 'hands')) { p.pressed |= pressed; p.held = i.buttons; } else p.held = 0; // hands are full
    p.aim[0] = i.ax; p.aim[1] = i.az; p.lastSeq = i.seq;
  }
  handle(e, list) {
    if (e.type === 'lift') for (const p of list) { // ice forms beneath swimmers, never above them
      const s = this.level.byId.get('basinSheet') ?? null;
      if (s && Math.abs(p.sim.x - s.pos[0]) < s.half[0] && Math.abs(p.sim.z - s.pos[2]) < s.half[2] + 0.4 && p.sim.y < e.y) { p.sim.y = e.y + 0.1; p.sim.vy = 0; p.sim.mode = 0; }
    }
    if (e.type === 'story') { const c = this.level.byId.get(e.id).cinematic; if (c) this.startCinematic(c); }
    this.events.push(e);
    if (e.type === 'solved' && e.id === 'complete') { this.finished = true; this.startCinematic('ending'); }
  }
  emote(id, name) { const p = this.players.get(id); if (p && !(inPair(this.partner.pair, id) && this.partner.pair.phase !== 'ask') && EMOTES.includes(name) && p.sim.grounded && !p.sim.frozen) this.events.push({ type: 'emote', tick: this.tick, by: id, name }); }
  respawn(p, cause) {
    if (this.partner.pair && this.partner.pair.phase !== 'ask') this.partner.abort('respawn');
    if (p.sim.carrying) this.puzzles.drop(p, this.tick);
    const at = this.puzzles.spawnPoint(p.char);
    const frozen = p.sim.frozen, tick = p.sim.tick;
    Object.assign(p.sim, createCharacterState(at), { frozen, tick }); p.generation++;
    this.events.push({ type: 'respawn', tick: this.tick, by: p.id, cause });
  }
  restartCheckpoint() { this.puzzles.reset(this.tick); for (const p of this.players.values()) { p.sim.carrying = false; this.respawn(p, 'restart'); } }

  startCinematic(id) {
    const c = this.level.cinematics[id]; if (!c) return; this.partner.abort('scene');
    const duration = c.shots.reduce((a, s) => a + s.duration, 0);
    this.cinematic = { id, start: this.tick, end: this.tick + Math.round(duration * TICK_RATE), votes: new Set() };
    for (const p of this.players.values()) p.sim.frozen = true;
    this.events.push({ type: 'cinematic', tick: this.tick, id });
  }
  voteSkip(id) { if (this.cinematic && this.players.has(id)) { this.cinematic.votes.add(id); this.events.push({ type: 'skipVote', tick: this.tick, by: id, votes: this.cinematic.votes.size }); } }
  updateCinematic(tick) {
    const active = [...this.players.values()].filter((p) => p.active);
    if (tick < this.cinematic.end && !(active.length && active.every((p) => this.cinematic.votes.has(p.id)))) return;
    const { id } = this.cinematic; this.cinematic = null;
    for (const p of this.players.values()) { p.sim.frozen = false; p.sim.buttons = 0; } // input always comes back, however the scene ended
    this.events.push({ type: 'cinematicEnd', tick, id });
  }
  drain() { const e = this.events; this.events = []; return e; }
  dispose() { this.world.dispose(); }
}
export { MOVE };
