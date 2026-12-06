import { randomBytes, randomInt } from 'node:crypto';
import { CloseCode, Room, ServerError, matchMaker } from '@colyseus/core';
import { CHARACTERS, PATCH_MS, PROTOCOL_VERSION, TICK_RATE } from '@tb/shared/constants/game.js';
import { CODE_ALPHABET, CODE_LENGTH, MSG, cleanName, decodeInputs, validators } from '@tb/shared/protocol/messages.js';
import { getLevel, playable } from '@tb/shared/level-data/index.js';
import { AdventureSim } from '@tb/shared/sim/adventure.js';
import { SIM_FIELDS } from '@tb/shared/sim/character.js';
import { PAIR_FIELDS } from '@tb/shared/sim/partner.js';
import { createSave, parseSave } from '@tb/shared/validation/save.js';
import { config } from '../config/env.js';
import { RateLimiter } from '../middleware/rate-limit.js';
import { store } from '../persistence/store.js';
import { AdventureState, EntityState, FloeState, PlayerState } from '../schemas/state.js';

const joinLimiter = new RateLimiter(30, 60_000);
const ENTITY_FIELDS = ['on', 't0', 'until', 'phase0', 'rate', 'tick0', 'n'];
const PLAYER_FIELDS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'fx', 'fz', 'mode', 'grounded', 'ground', 'carrying', 'surface'];
const newCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

export class AdventureRoom extends Room {
  maxClients = 2;
  patchRate = PATCH_MS;
  maxMessagesPerSecond = 120;

  static async onAuth(_token, options, context) {
    if (!joinLimiter.allow(context?.ip ?? 'unknown')) throw new ServerError(429, 'Too many attempts. Wait a minute and try again.');
    if (options?.protocol !== PROTOCOL_VERSION) throw new ServerError(426, 'This page is out of date. Refresh to update.');
    return true;
  }

  async onCreate(options) {
    for (let i = 0; ; i++) { const code = newCode(); if (!(await matchMaker.query({ roomId: code })).length) { this.roomId = code; break; } if (i > 20) throw new ServerError(500, 'Could not allocate a room code'); }
    this.setPrivate(true); // reachable by code only, never listed
    this.state = new AdventureState(); this.useChapter(playable(options?.chapter) ? options.chapter : 'forgotten-forest'); this.saved = null;
    this.adventureId = randomBytes(16).toString('hex'); this.state.seed = randomInt(1, 2 ** 31);
    if (options?.resume) {
      const raw = await store.load(options.resume).catch(() => null);
      if (!raw) throw new ServerError(404, 'That saved adventure could not be found.');
      if (playable(raw.chapter)) this.useChapter(raw.chapter); // a save reopens in its own chapter
      try { this.saved = parseSave(raw, this.level); } catch (e) { throw new ServerError(422, `That save cannot be used: ${e.message}.`); }
      this.adventureId = options.resume; this.state.seed = this.saved.seed; this.state.resumed = true; this.state.checkpoint = this.saved.checkpoint;
      if (this.saved.completed) this.saved = null; // a finished chapter replays from the start
    }
    for (const [type, check] of Object.entries(validators)) this.onMessage(type, (client, m) => { if (check(m)) this.handle(type, client, m); else this.strike(client); });
    this.onMessageBytes(MSG.INPUT, (client, bytes) => {
      const frames = decodeInputs(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
      if (!frames) return this.strike(client);
      if (this.sim && !this.state.waiting) for (const f of frames) this.sim.queueInput(client.sessionId, f);
    });
    if (config.testHooks) this.onMessage('test', (client, m) => this.testHook(client, m));
    this.setFixedTimestep(() => this.tickOnce(), TICK_RATE);
    this.inviteTimer = this.clock.setTimeout(() => { if (this.state.phase === 'lobby' && this.clients.length < 2) this.disconnect(CloseCode.CONSENTED); }, config.inviteMinutes * 60_000);
  }
  onUncaughtException(err, method) { console.error(`[${this.roomId}] ${method}:`, err); }
  strike(client) { client.userData.strikes = (client.userData.strikes ?? 0) + 1; if (client.userData.strikes > 20) client.leave(CloseCode.WITH_ERROR, 'invalid messages'); }

  // ---------------------------------------------------------------- membership
  onJoin(client, options) {
    client.userData = { says: new RateLimiter(6, 5000), asks: new RateLimiter(10, 5000), rtc: new RateLimiter(120, 10000) };
    const p = new PlayerState(), others = [...this.state.players.values()];
    p.name = cleanName(options?.name) || `Traveller ${others.length + 1}`;
    const taken = others.map((o) => o.char);
    // Someone replacing a player who left mid-adventure inherits the free character.
    p.char = this.sim ? CHARACTERS.find((c) => !taken.includes(c)) : CHARACTERS.includes(options?.char) && !taken.includes(options.char) ? options.char : '';
    this.state.players.set(client.sessionId, p);
    if (!this.state.players.get(this.state.host)) this.state.host = client.sessionId;
    client.send(MSG.SESSION, { adventureId: this.adventureId, iceServers: config.iceServers });
    if (this.sim) { this.sim.addPlayer(client.sessionId, p.char); this.resumeIfWhole(); }
  }
  onDrop(client) {
    const p = this.state.players.get(client.sessionId); if (!p) return;
    p.connected = false; p.ready = false; this.sim?.setActive(client.sessionId, false); this.pauseForPartner();
    this.allowReconnection(client, config.reconnectSeconds).catch(() => {});
  }
  onReconnect(client) {
    const p = this.state.players.get(client.sessionId); if (!p) return;
    p.connected = true; client.send(MSG.SESSION, { adventureId: this.adventureId, iceServers: config.iceServers }); this.sim?.setActive(client.sessionId, true); this.resumeIfWhole();
  }
  onLeave(client) {
    this.state.players.delete(client.sessionId);
    const q = this.sim?.players.get(client.sessionId);
    if (q) { this.sim.setActive(client.sessionId, false); this.sim.world.world.removeCollider(q.collider, false); this.sim.players.delete(client.sessionId); this.pauseForPartner(); }
    if (this.state.host === client.sessionId) this.state.host = this.state.players.keys().next().value ?? '';
  }
  pauseForPartner() { if (this.state.phase === 'playing') { this.state.waiting = true; this.persist(); } }
  resumeIfWhole() { if (this.state.waiting && this.state.players.size === 2 && [...this.state.players.values()].every((p) => p.connected)) { for (const p of this.sim.players.values()) p.queue.length = 0; this.state.waiting = false; } }
  async onDispose() { await this.persist(); this.sim?.dispose(); }

  // ---------------------------------------------------------------- messages
  handle(type, client, m) {
    const p = this.state.players.get(client.sessionId); if (!p) return;
    const lobby = this.state.phase === 'lobby';
    switch (type) {
      case MSG.CHOOSE: if (lobby && ![...this.state.players].some(([id, o]) => id !== client.sessionId && o.char === m && m)) { p.char = m; p.ready = false; } break;
      case MSG.READY: if (lobby && p.char) p.ready = m; break;
      case MSG.START: if (lobby && client.sessionId === this.state.host) this.begin(client); break;
      case MSG.EMOTE: this.sim?.emote(client.sessionId, m); break;
      case MSG.SAY: if (client.userData.says.allow('say')) { this.broadcast(MSG.EVENTS, [{ type: 'say', by: client.sessionId, n: m }]); this.sim?.dialogue.quick(client.sessionId, m); } break;
      case MSG.PING: if (client.userData.says.allow('mark')) { this.broadcast(MSG.EVENTS, [{ type: 'mark', by: client.sessionId, pos: m }]); this.sim?.dialogue.mark(client.sessionId); } break;
      case MSG.PARTNER: { const h = this.sim?.partner; if (!h || this.state.waiting || !client.userData.asks.allow('ask')) break; if (m[0] === 'ask') h.ask(client.sessionId, m[1]); else if (m[0] === 'stop') h.stop(client.sessionId); else h.answer(client.sessionId, m[0] === 'yes'); break; }
      case MSG.RTC: if (client.userData.rtc.allow('rtc')) for (const c of this.clients) if (c !== client) c.send(MSG.RTC, m); break; // handed to the partner, not read or kept
      case MSG.SKIP: this.sim?.voteSkip(client.sessionId); break;
      case MSG.RESTART: if (this.sim && !this.sim.cinematic && this.state.phase === 'playing') this.sim.restartCheckpoint(); break;
      case MSG.LOBBY: if (!lobby) this.toLobby(); break;
      case MSG.CHAPTER: if (lobby && client.sessionId === this.state.host && playable(m) && m !== this.state.chapter) { this.useChapter(m); this.saved = null; this.state.checkpoint = 0; this.state.resumed = false; this.adventureId = randomBytes(16).toString('hex'); } break; // a new chapter is a new adventure
      case MSG.TIME: client.send(MSG.TIME, [m, this.state.tick]); break;
    }
  }
  useChapter(id) { this.level = getLevel(id); this.state.chapter = id; }
  begin(client) {
    const ps = [...this.state.players.values()];
    const problem = ps.length < 2 ? 'Your partner has not joined yet.' : new Set(ps.map((p) => p.char)).size < 2 || ps.some((p) => !p.char) ? 'Each of you needs a different traveller.' : ps.some((p) => !p.ready || !p.connected) ? 'Both players need to be ready.' : null;
    if (problem) return client.send(MSG.NOTICE, problem);
    this.createSim(); this.state.phase = 'playing'; this.state.waiting = false; this.state.completed = false;
  }
  createSim() {
    this.sim?.dispose();
    this.sim = new AdventureSim(this.level, { seed: this.state.seed, saved: this.saved });
    for (const [id, p] of this.state.players) this.sim.addPlayer(id, p.char);
    this.state.entities.clear(); this.state.floes.clear();
    for (const id of this.sim.puzzles.states.keys()) this.state.entities.set(id, new EntityState());
    for (let i = 0; i < this.sim.puzzles.floes.length; i++) this.state.floes.push(new FloeState());
    this.syncState();
  }
  toLobby() {
    if (this.sim) { this.saved = this.sim.finished ? null : { ...this.sim.puzzles.save() }; this.persist(); this.sim.dispose(); this.sim = null; }
    this.state.phase = 'lobby'; this.state.waiting = false; this.state.cinematic = ''; for (const p of this.state.players.values()) p.ready = false;
  }

  // ---------------------------------------------------------------- simulation
  tickOnce() {
    if (!this.sim || this.state.phase !== 'playing' || this.state.waiting) return;
    const events = this.sim.step();
    if (events.length) {
      const sent = events.filter((e) => !['off', 'objective'].includes(e.type)); if (sent.length) this.broadcast(MSG.EVENTS, sent);
      if (events.some((e) => ['checkpoint', 'solved', 'collect'].includes(e.type))) this.persist();
      if (events.some((e) => e.type === 'solved' && e.id === 'complete')) this.state.completed = true;
    }
  }
  onBeforePatch() {
    if (!this.sim || this.state.phase !== 'playing') return;
    this.syncState();
    if (!this.state.waiting) for (const c of this.clients) { const p = this.sim.players.get(c.sessionId); if (p) c.send(MSG.ACK, [p.lastSeq, this.sim.tick, p.generation, p.queue.length, ...SIM_FIELDS.map((k) => p.sim[k]), ...this.mateFields(p)]); }
  }
  /** Whoever leads by the hand also predicts the partner walking beside them, so they are told exactly where that is. */
  mateFields(p) { const q = this.sim.partner.pair; if (q?.kind !== 'hands' || q.lead !== p.id || q.phase === 'ask') return []; const m = this.sim.partner.mateOf(p.id); return m ? SIM_FIELDS.map((k) => m.sim[k]) : []; }
  /** Copy simulation into the schema. Only assignments that change a value are encoded and sent. */
  syncState() {
    const { sim, state: s } = this, pz = sim.puzzles;
    s.tick = sim.tick; s.checkpoint = pz.checkpoint; s.objective = pz.objective;
    s.cinematic = sim.cinematic?.id ?? ''; s.cinematicStart = sim.cinematic?.start ?? 0; s.cinematicEnd = sim.cinematic?.end ?? 0;
    for (const [id, st] of pz.states) {
      const e = s.entities.get(id); for (const k of ENTITY_FIELDS) if (e[k] !== st[k]) e[k] = st[k];
      if (st.holder !== undefined) { for (const k of ['x', 'y', 'z']) { const v = Math.fround(st[k]); if (Math.abs(e[k] - v) > 1e-3) e[k] = v; } if (e.holder !== st.holder) e.holder = st.holder; }
      if (st.order) { const o = st.order.join(','); if (e.order !== o) e.order = o; }
    }
    const q = sim.partner.pair; if (q) { for (const k of PAIR_FIELDS) if (s.pair[k] !== q[k]) s.pair[k] = q[k]; } else if (s.pair.kind) { s.pair.kind = ''; s.pair.phase = ''; }
    pz.floes.forEach((f, i) => { const e = s.floes[i]; if ((f?.until ?? 0) !== e.until) Object.assign(e, f ?? { until: 0 }); });
    for (const [id, p] of sim.players) { const e = s.players.get(id); if (!e) continue; for (const k of PLAYER_FIELDS) { const v = p.sim[k]; if (typeof v === 'number' && !Number.isInteger(v) ? Math.abs(e[k] - v) > 5e-4 : e[k] !== v) e[k] = v; } if (e.gen !== p.generation) e.gen = p.generation; }
  }

  /** Saves are serialised so an older snapshot can never overwrite a newer one. */
  persist() {
    if (!this.sim) return this.saving;
    const data = createSave({ chapter: this.state.chapter, seed: this.state.seed, puzzles: this.sim.puzzles, completed: this.sim.finished, players: [...this.state.players.values()].map((p) => ({ name: p.name, char: p.char })) });
    return (this.saving = (this.saving ?? Promise.resolve()).then(() => store.save(this.adventureId, data)).catch((e) => console.error(`[${this.roomId}] save failed:`, e.message)));
  }
  /** Only registered when TB_TEST_HOOKS=1 outside production: lets browser tests start at a checkpoint. */
  testHook(client, m) {
    if (m?.checkpoint !== undefined && this.sim) {
      const order = this.level.checkpoints[m.checkpoint];
      const solved = this.level.entities.filter((e) => (e.index < order.index || e === order) && this.sim.puzzles.persistent(e) && e.type !== 'collectible').map((e) => e.id); // as a real save would have it: that lantern lit too
      this.saved = { checkpoint: m.checkpoint, solved }; this.createSim();
    }
  }
}
