import * as THREE from 'three/webgpu';
import { ABILITIES, DT, QUICK_MESSAGES, TICK_RATE } from '@tb/shared/constants/game.js';
import { MSG } from '@tb/shared/protocol/messages.js';
import { initPhysics, PhysicsWorld } from '@tb/shared/sim/physics-world.js';
import { PuzzleSystem } from '@tb/shared/sim/puzzles.js';
import { moverS } from '@tb/shared/sim/movers.js';
import { Renderer } from '../engine/rendering/Renderer.js';
import { AssetManager } from '../engine/assets/AssetManager.js';
import { Input } from '../engine/input/Input.js';
import { CameraRig } from '../engine/camera/CameraRig.js';
import { audio } from '../engine/audio/AudioManager.js';
import { bus } from '../engine/events/bus.js';
import { NetClient } from '../engine/networking/NetClient.js';
import { VoiceChat } from '../engine/networking/VoiceChat.js';
import { Predictor, TickClock } from '../engine/networking/Prediction.js';
import { Interpolator } from '../engine/networking/Interpolator.js';
import { PerfMonitor } from '../engine/optimization/PerfMonitor.js';
import { app, hud } from '../stores/store.js';
import { applyPreset, detectPreset, settings } from '../stores/settings.js';
import { ChapterWorld } from './levels/ChapterWorld.js';
import { CharacterView, HUE } from './characters/CharacterView.js';
import { PairDirector } from './characters/PairDirector.js';
import { inPair, mark, other, whyNot } from '@tb/shared/sim/partner.js';
import { PARTNER, PARTNER_KINDS, PARTNER_RULES, PARTNER_WHY } from '@tb/shared/constants/partner.js';
import { HudFeed } from './progression/HudFeed.js';
import { Soundscape } from './progression/Soundscape.js';
import { Dialogue } from './progression/Dialogue.js';
import { PowerFX } from './effects/PowerFX.js';
import { CHAPTERS } from '@tb/shared/level-data/index.js';
import { AutoQuality } from '../engine/optimization/AutoQuality.js';

const MAX_STEPS = 6;

/** Top-level engine controller. React talks to it through stores and a handful of methods; it never renders through React. */
export class Game {
  constructor(canvas) { this.canvas = canvas; this.net = new NetClient(bus, () => this.world.loadTravellers()); this.off = []; this.chat = new VoiceChat(this.net, bus); this.time = 0; this.acc = 0; this.last = 0; this.session = null; this.perf = new PerfMonitor(); this.hudFeed = new HudFeed(this); }

  async boot() {
    app.set({ screen: 'boot', error: null, loading: { done: 0, total: 1, label: 'Waking the renderer' } });
    if (!this.renderer) { const r = new Renderer(this.canvas); await r.init({ force: settings.get().renderer }); this.renderer = r; this.canvas = r.canvas; detectPreset(r); app.set({ backend: r.backend, adapter: r.adapter }); this.assets = new AssetManager(r.three, (p) => app.set({ loading: { ...p, stage: 'Downloading' } })); this.camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.12, 900); this.rig = new CameraRig(this.camera); this.input = new Input(this.canvas, bus); this.bind(); }
    await Promise.all([initPhysics(), this.loadWorld()]); app.set({ screen: 'menu' }); this.start();
    const code = /^\/play\/([A-Za-z0-9-]+)/.exec(location.pathname)?.[1]; if (await this.net.resumeSession()) return; if (code) app.set({ invite: code.toUpperCase() });
  }
  async loadWorld(id = this.world?.id ?? 'forgotten-forest') {
    const g = settings.get().graphics; this.world?.dispose(); const w = new ChapterWorld(id, this.assets, this.renderer, g); await w.load((label) => app.set({ loading: { ...app.get().loading, stage: label } })); this.world = w; this.rig.camera = this.camera; this.menuCamera(0); w.vegetation.prewarm(this.camera); w.atmosphere.update(1, this.camera.position, 0);
    this.renderer.configure(w.scene, this.camera, g); app.set({ loading: { ...app.get().loading, stage: 'Preparing shaders' } }); await this.renderer.warm(w.scene, this.camera); this.sound = new Soundscape(w.level); this.dialogue ??= new Dialogue(this);
  }
  bind() {
    const on = (t, f) => this.off.push(bus.on(t, f)), ev = (t, e, f) => { t.addEventListener(e, f); this.off.push(() => t.removeEventListener(e, f)); };
    ev(window, 'resize', () => this.renderer.resize()); ev(document, 'visibilitychange', () => { if (!document.hidden) { this.last = performance.now(); this.acc = 0; } }); ev(this.canvas, 'webglcontextlost', (e) => { e.preventDefault(); this.lost(); }); this.renderer.three.onDeviceLost = () => this.lost(); for (const e of ['pointerdown', 'keydown']) ev(window, e, () => audio.unlock());
    on('net:state', (s) => this.onState(s)); on('net:ack', (a) => this.onAck(a)); on('game:event', (e) => this.onEvent(e)); on('net:closed', (c) => this.onClosed(c)); on('net:reconnected', () => { if (this.session) this.session.clock.ready = false; }); on('action', (a) => this.onAction(a));
    let prev = settings.get(); this.off.push(settings.subscribe(() => { const s = settings.get(); if (s.graphics !== prev.graphics) { clearTimeout(this.regfx); this.regfx = setTimeout(() => this.applyGraphics(), 350); } prev = s; }));
  }
  lost() { if (app.get().error) return; this.stop(); app.set({ error: { title: 'The graphics device was lost', detail: 'Your computer reset its graphics. Reload to continue; your adventure is saved.', retry: 'reload' } }); }
  /** Load another chapter's world while the room starts it. The next state after loading begins the session. */
  async switchChapter(id) { if (this.busy) return; this.busy = true; app.set({ applying: `Travelling to ${CHAPTERS.find((c) => c.id === id)?.title ?? 'the next chapter'}` }); try { this.stop(); await this.loadWorld(id); this.start(); } finally { this.busy = false; app.set({ applying: false }); } }
  async applyGraphics() { if (!this.world || this.busy) return; this.busy = true; app.set({ applying: true }); try { const s = this.session, was = this.running; this.stop(); if (s) { s.views.forEach((v) => v.dispose()); s.views.clear(); } await this.loadWorld(); if (was) this.start(); } finally { this.busy = false; app.set({ applying: false }); } }

  // ---------------------------------------------------------------- session
  onState(s) {
    this.chat.presence([...s.players].some(([id, p]) => id !== this.net.room?.sessionId && p.connected));
    if (s.phase === 'lobby') { if (this.session) this.endSession(); if (app.get().screen !== 'lobby') { app.set({ screen: 'lobby', paused: false }); audio.playMusic('menu'); } return; }
    if (!this.session && s.chapter && s.chapter !== this.world.id) { this.switchChapter(s.chapter); return; } // the room plays another chapter than the one loaded
    if (!this.session && s.entities.size >= this.world.level.entities.length) this.beginSession(s); const S = this.session; if (!S) return;
    const now = performance.now(); if (s.tick !== S.lastTick) { S.lastTick = s.tick; S.director.read(s.pair, s.tick); S.predictor.pair = S.director.now ?? null; for (const [id, p] of s.players) { const track = () => ({ interp: new Interpolator(this.world.level, s.entities), out: {} }); if (id !== S.me && !S.remote.has(id)) S.remote.set(id, track()); (id === S.me ? (S.mirror ??= track()) : S.remote.get(id)).interp.push(p, s.tick, now); } } // our own snapshots matter too, while someone carries us
  }
  beginSession(s) {
    const level = this.world.level, me = this.net.room.sessionId, physics = new PhysicsWorld(level, s.entities), helper = Object.create(PuzzleSystem.prototype); Object.assign(helper, { level, states: s.entities, tick: s.tick, canSee: (a, b, m) => physics.canSee(a, b, m) }); // read-only use of the same targeting rules the server applies
    this.session = { state: s, me, char: s.players.get(me).char, physics, helper, clock: new TickClock(), predictor: new Predictor(physics, this.net.sendInputs, me), director: new PairDirector(), views: new Map(), remote: new Map(), local: {}, lastTick: -1, cine: null, flags: {} }; this.startSide = s.players.get(me).char === 'luna' ? -1 : 1;
    this.rig.yaw = 0; this.rig.ready = false; app.set({ screen: 'playing', paused: false, modal: null }); hud.set({ subtitle: null, toast: null, cinematic: null, memories: 0 }); this.hudFeed.reset(this.session); this.dialogue.begin(); audio.playMusic('explore'); this.renderer.grade.fade.value = 1; this.fadeTo = 0; history.replaceState(null, '', `/play/${this.net.room.roomId}`);
  }
  endSession() { const S = this.session; if (!S) return; this.session = null; this.dialogue.end(); this.world.atmosphere.set('morning', 'clear'); S.views.forEach((v) => v.dispose()); S.physics.dispose(); this.input.setEnabled(false); this.sound.stop(); this.fadeTo = 0; hud.set({ cinematic: null, subtitle: null, prompts: [], partner: null, partnerMenu: null, partnerAsk: null, partnerNow: null }); }
  onClosed({ expected }) { this.endSession(); history.replaceState(null, '', '/'); app.set({ screen: 'menu', paused: false, modal: null, notice: expected ? null : 'The connection to your adventure ended. Your progress is saved under Continue.' }); audio.playMusic('menu'); }
  onAck(a) { const S = this.session; if (!S) return; S.clock.sync(a[1], this.net.rtt, a[3]); this.syncFloes(S); const first = S.predictor.generation < 0, gen = S.predictor.generation; S.predictor.reconcile(a); if (first || gen !== S.predictor.generation) { const p = S.predictor.sim; this.rig.snap(p.x, p.y, p.z, this.facingYaw(p)); } }
  facingYaw(p) { const v = this.world.level.terrain, ahead = v.valley(p.z - 14); return Math.atan2(p.x - ahead.x * 0.5 - p.x * 0.5, 14); }
  syncFloes(S) { S.state.floes.forEach((f, i) => S.physics.setFloe(i, f.until ? f : null)); }

  onAction(a) {
    if (a === 'pause' && hud.get().partnerMenu) return this.closePartnerMenu();
    if (a === 'pause') { if (app.get().screen === 'playing' && !hud.get().cinematic) this.setPaused(!app.get().paused); else if (hud.get().cinematic) this.skip(); return; } const S = this.session; if (!S || app.get().paused) return;
    if (a === 'mic') return this.toggleVoice(); if (a === 'coop') return this.partnerKey(S); if (a === 'decline' || a === 'back') { const q = S.director.now; if (hud.get().partnerMenu) this.closePartnerMenu(); else if (q?.phase === 'ask' && q.b === S.me) this.answerPartner(false); else if (inPair(q, S.me)) this.stopPartner(); if (a === 'decline') return; }
    if (a === 'objectives') hud.set({ objectivesOpen: !hud.get().objectivesOpen }); else if (a === 'emotes') { hud.set({ emoteOpen: !hud.get().emoteOpen }); if (hud.get().emoteOpen) this.input.unlock(); } else if (a === 'ping') this.ping(); if (hud.get().cinematic && ['jump', 'interact', 'back'].includes(a)) this.skip();
  }
  // ---------------------------------------------------------------- together
  /** V, or the button in the corner: voice chat on or off in one press. Muting stays in the pause menu. */
  toggleVoice() { const c = this.chat; if (c.state.status === 'asking') return; if (c.state.status === 'off') { c.enable(); this.hudFeed.toast('Voice chat on. Press V again to turn it off.'); } else { c.disable(); this.hudFeed.toast('Voice chat off'); } }
  partnerKey(S) {
    if (hud.get().cinematic || hud.get().emoteOpen) return; if (hud.get().partnerMenu) return this.closePartnerMenu(); const q = S.director.now, me = S.predictor.sim; if (q?.phase === 'ask') return q.b === S.me ? this.answerPartner(true) : undefined; if (inPair(q, S.me)) return this.stopPartner(); if (S.helper.coopNear(me)) return; // the last seal uses the same button, held
    const o = S.views.get([...S.state.players.keys()].find((id) => id !== S.me)), d = o?.state ? Math.hypot(o.state.x - me.x, o.state.z - me.z) : 99; if (d > PARTNER_RULES.catchReach) return this.hudFeed.toast(d < 25 ? 'Come a little closer to each other' : 'Your partner is too far away'); this.input.unlock(); hud.set({ partnerMenu: this.partnerOptions(S) });
  }
  partnerOptions(S) { const [id, p] = [...S.state.players].find(([k]) => k !== S.me) ?? [], o = id && S.remote.get(id)?.out, me = S.predictor.sim; if (!o || o.x === undefined) return null; return { name: p.name, char: p.char, why: Object.fromEntries(PARTNER_KINDS.map((k) => [k, whyNot(S.physics, k, me, o)])) }; }
  closePartnerMenu() { if (!hud.get().partnerMenu) return; hud.set({ partnerMenu: null }); this.input.lock(); }
  askPartner(kind) { this.net.send(MSG.PARTNER, ['ask', kind]); this.closePartnerMenu(); }
  answerPartner(yes) { this.net.send(MSG.PARTNER, [yes ? 'yes' : 'no']); }
  stopPartner() { this.net.send(MSG.PARTNER, ['stop']); }
  /** What the HUD says about the two of them. */
  partnerHud(S) {
    const q = S.director.now, h = hud.get(), keep = (k, v) => { if (JSON.stringify(h[k]) !== JSON.stringify(v)) hud.set({ [k]: v }); }, mine = q?.a === S.me, partner = q && S.state.players.get(other(q, S.me));
    keep('partnerAsk', q?.phase === 'ask' && partner ? { kind: q.kind, mine, name: partner.name, char: partner.char, seconds: PARTNER_RULES.askTicks / TICK_RATE } : null); if (h.partnerMenu) { if (q || S.state.cinematic || S.state.waiting) this.closePartnerMenu(); else if (this.time > (this.menuCheck ?? 0)) { this.menuCheck = this.time + 0.25; const o = this.partnerOptions(S); if (o) keep('partnerMenu', o); } }
    let now = null; if (q && q.phase !== 'ask') { const k = PARTNER[q.kind], label = { hands: 'Holding hands', piggyback: 'Piggyback', sit: 'Sitting together', dance: 'Dancing', carry: mine ? 'Carrying' : 'Being carried', catch: mine ? 'Ready to catch' : 'Jump, they will catch you' }[q.kind] ?? k.label; now = q.phase === 'approach' ? { kind: q.kind, label, hint: 'Walking over' } : q.kind === 'hands' ? { kind: q.kind, label, action: 'coop', hint: 'Let go' } : q.phase === 'hold' ? { kind: q.kind, label, action: 'coop', hint: mine ? 'Set down' : 'Get down' } : q.phase === 'ready' ? { kind: q.kind, label, action: 'coop', hint: 'Never mind' } : k.loop && q.phase === 'scene' ? { kind: q.kind, label, hint: 'Move to stop' } : null; } keep('partnerNow', now);
  }
  onPartner(e, mine) {
    const name = this.session.state.players.get(e.by)?.name ?? 'Your partner', say = (t) => this.hudFeed.toast(t); if (e.op === 'ask') { if (!mine) audio.play('ui/click', { volume: 0.7, rate: 1.3 }); else audio.play('ui/click', { volume: 0.3 }); }
    else if (e.op === 'no') say(mine ? 'Maybe later' : `${name} would rather not right now`); else if (e.op === 'refused' && (mine || e.why !== 'soon')) say(PARTNER_WHY[e.why] ?? 'Not here'); else if (e.op === 'expired' && mine) say('No answer'); else if (e.op === 'apart') say('You drifted too far apart'); else if (e.op === 'yes' || e.op === 'caught') audio.play('effects/collect', { volume: 0.3, rate: 1.2 });
    else if (e.op === 'end') { const v = this.session.views; if (e.kind === 'sit' && e.phase === 'scene') for (const id of [e.by, e.with]) v.get(id)?.animator.play('sitUp', { speed: 1.3 }); if (e.why === 'apart') say('You let go'); else if (e.why === 'room') say('You could not reach each other here'); else if (e.why === 'water' && e.kind !== 'hands') say('Too deep to carry anyone'); }
  }
  setPaused(v) { app.set({ paused: v, modal: v ? 'pause' : null }); if (!v) this.input.lock(); }
  skip() { if (!this.session?.voted) { this.session.voted = true; this.net.send(MSG.SKIP); hud.set({ cinematic: { ...hud.get().cinematic, voted: true } }); } }
  ping() { const S = this.session, c = this.camera, d = c.getWorldDirection(new THREE.Vector3()), f = this.rig.focus, t = S.physics.probe([f.x, f.y, f.z], [d.x, d.y, d.z], 60); this.net.send(MSG.PING, [f.x + d.x * t, f.y + d.y * t, f.z + d.z * t]); }
  say(n) { this.net.send(MSG.SAY, n); hud.set({ emoteOpen: false }); this.input.lock(); } emote(n) { this.net.send(MSG.EMOTE, n); hud.set({ emoteOpen: false }); this.input.lock(); }

  /** One-off feedback for authoritative events. State itself always comes from the synchronised schema. */
  onEvent(e) {
    const S = this.session; if (!S) return; const w = this.world, at = (id) => { const x = w.level.byId.get(id); return x ? new THREE.Vector3(...S.helper.posOf(x, S.clock.tick)) : null; }, v = S.views.get(e.by), p = v?.root.position, mine = e.by === S.me, arr = (q) => q && [q.x, q.y + 1, q.z], play = (n, q, o) => audio.play(`effects/${n}`, { pos: arr(q), ...o });
    switch (e.type) {
      case 'partner': this.onPartner(e, mine); break; case 'voice': this.dialogue.hear(e); break;
      case 'cast': { const power = ABILITIES[e.char]?.[e.slot]?.name, t = e.pos ? new THREE.Vector3(...e.pos) : at(e.id); v?.cast(power, t, e.ok); if (v) (this.powers ??= new PowerFX(w.bursts)).cast(power, v.palms(), t?.clone().setY(t.y + 0.6), e.ok && !!t); if (mine && !e.ok && !e.far) this.explainPower(e.char, e.slot); if (t && e.ok) { const x = w.level.byId.get(e.id); play({ freeze: 'freeze', crystal: 'crystal', grow: 'grow', power: 'power', reveal: 'reveal', slow: 'reveal' }[x?.verb] ?? 'freeze', t, { volume: 0.9 }); } else { play('fizzle', p, { volume: 0.35 }); if (mine && e.far) this.hudFeed.toast('Too far away. Get closer to use that.'); } if (mine) this.rig.kick(0.18); break; }
      case 'on': { const x = w.level.byId.get(e.id); if (x?.type === 'plate') play('plateDown', at(e.id)); else if (x?.type === 'mover') play('gate', at(e.id)); break; }
      case 'interact': v?.animator.play('interact', { speed: 1.3 }); play('lever', p); break; case 'pickup': v?.animator.play('pickup', { speed: 1.6 }); play('pickup', p); break; case 'drop': play('plateDown', p, { volume: 0.5 }); break;
      case 'rune': play('rune', at(e.id), { rate: 1 + e.n * 0.12, jitter: 0 }); break; case 'wrong': play('wrong'); this.hudFeed.toast('The stones fall silent. Start the order again.'); break; case 'thaw': play('thaw', new THREE.Vector3(...e.pos), { volume: 0.6 }); break;
      case 'refused': if (mine) { play('fizzle'); this.hudFeed.toast(refusal(e.id)); } break; case 'collect': { const m = w.level.byId.get(e.id); play('collect', at(e.id)); w.bursts.fire(at(e.id), { color: '#ffe1a0', speed: 3.5, gravity: -0.5, life: 1.3 }); this.hudFeed.memory(m.text); break; }
      case 'raceCountdown': play('ping', null, { volume: 0.6 }); break; case 'raceGo': play('checkpoint', null, { volume: 0.8 }); this.rig.kick(0.2); break; case 'raceCancel': if (hud.get().game) this.hudFeed.toast('Stay in the ring until it says go.'); break;
      case 'raceGate': if (mine) play('collect', p, { volume: 0.55 }); break; case 'raceFinish': play('chapter', null, { volume: e.first ? 0.7 : 0.45 }); this.hudFeed.toast(`${e.char === 'luna' ? 'Luna' : 'Sol'} is home in ${e.time.toFixed(1)} s${e.first ? '!' : '.'}`); break;
      case 'raceDone': this.hudFeed.toast(e.winner ? `${e.winner === 'luna' ? 'Luna' : 'Sol'} wins by ${e.by.toFixed(1)} s!` : 'A dead heat!', 'solved'); break; case 'raceFail': play('wrong'); this.hudFeed.toast('Out of time. Step into the ring together to try again.'); break;
      case 'herdStart': play('ping'); this.hudFeed.toast(`Catch all ${e.count} before the bell!`); break; case 'catch': { const c = S.state.entities.get(e.id), q = c && new THREE.Vector3(c.x, c.y, c.z); play('collect', q, { volume: 0.8 }); if (q) w.bursts.fire(q.clone().setY(q.y + 0.4), { color: '#dff2ff', speed: 3, gravity: -0.4, life: 1 }); break; }
      case 'herdFail': play('wrong'); this.hudFeed.toast('They got away. Step into the hollow to try again.'); break; case 'spiritFlee': { const c = S.state.entities.get(e.id); play('reveal', c && new THREE.Vector3(c.x, c.y, c.z), { volume: 0.7 }); break; } case 'spiritCaught': { const c = S.state.entities.get(e.id); play('crystal', c && new THREE.Vector3(c.x, c.y, c.z)); } this.rig.kick(0.3); break;
      case 'solved': audio.play('effects/solved', { volume: 0.7, jitter: 0 }); this.hudFeed.toast(e.name, 'solved'); if (/Gate|Lift|Court/.test(e.name)) { play('rumble', null, { volume: 0.5 }); this.rig.kick(0.5); } break; case 'checkpoint': audio.play('effects/checkpoint', { volume: 0.5, jitter: 0 }); this.hudFeed.toast('Checkpoint. Your adventure is saved.'); break;
      case 'respawn': play('respawn', p, { volume: 0.6 }); if (mine) { this.renderer.grade.fade.value = 1; this.fadeTo = 0; } else this.hudFeed.say(e.by, 'fell, and is back at the lantern', true); break;
      case 'emote': v?.emote(e.name, this.companion(S, v)); play('emote', p, { volume: 0.5 }); break; case 'say': this.hudFeed.say(e.by, QUICK_MESSAGES[e.n]); play('ping', null, { volume: 0.4 }); break; case 'mark': this.hudFeed.mark(e.by, e.pos); play('ping', new THREE.Vector3(...e.pos)); break;
      case 'cinematicEnd': S.voted = false; if (e.id === 'ending') app.set({ modal: 'complete' }); break; case 'skipVote': hud.set({ cinematic: hud.get().cinematic && { ...hud.get().cinematic, votes: e.votes } }); break;
    }
  }

  // ---------------------------------------------------------------- loop
  start() { if (this.running) return; this.running = true; this.last = performance.now(); const tick = (now) => { if (!this.running) return; this.raf = requestAnimationFrame(tick); try { this.frame(now); } catch (e) { console.error(e); if (++this.errors > 30) { this.stop(); app.set({ error: { title: 'Something broke while drawing the world', detail: e.message, retry: 'reload' } }); } } }; this.errors = 0; this.raf = requestAnimationFrame(tick); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
  frame(now) {
    const raw = now - this.last, dt = Math.min(0.1, raw / 1000); this.last = now; this.time += dt; const t0 = performance.now(); if (this.session) this.play(dt, now); else this.menu(dt); const f = this.renderer.grade.fade; f.value += ((this.fadeTo ?? 0) - f.value) * (1 - Math.exp(-dt * 3.2)); const t1 = performance.now(); this.renderer.render(); const t2 = performance.now();
    if (!document.hidden) this.renderer.adapt(raw, { target: settings.get().fpsTarget, enabled: settings.get().dynamicResolution && !this.fixedResolution }); this.perf.frame(raw, t1 - t0, t2 - t1); if (settings.get().showPerf && this.perf.due(now)) hud.set({ perf: this.perf.snapshot(this) }); else if (!settings.get().showPerf && hud.get().perf) hud.set({ perf: null }); audio.listener(this.camera);
    if (this.session && this.running && !document.hidden && !this.busy && !app.get().paused && !hud.get().cinematic) this.lowerIfSlow(raw); else this.quality?.reset();
  }
  menuCamera(t) { const a = settings.get().reducedMotion ? 0.3 : t * 0.018, m = this.world.level.json.menuShot ?? { from: [14, 14, 104], look: [6, 9, 40], sway: 5 }; this.camera.position.set(m.from[0] + Math.sin(a) * m.sway, m.from[1] + Math.sin(a * 1.7) * 0.6, m.from[2] + Math.cos(a) * m.sway * 0.4); this.camera.lookAt(...m.look); this.camera.fov = 46; this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld(); }
  menu(dt) { this.menuCamera(this.time); this.world.update(dt, this.camera, this.camera.position, { states: this.idle ??= new PuzzleSystem(this.world.level, { seed: 1 }).states, tick: Math.floor(this.time * 60), time: this.time, mine: null, checkpoint: 0, carrier: () => null, floes: null }); }

  /** Surface under a foot, from the same colliders that carry the player. */
  footing(S) { return S.footing ??= (x, y, z) => { const g = S.physics.groundBelow(x, y + 0.5, z, 0.95); return g && Object.assign(S.foot ??= {}, { y: y + 0.5 - g.distance, nx: g.nx, up: g.up, nz: g.nz }); }; }
  companion(S, v) { for (const o of S.views.values()) if (o !== v && o.root.position.distanceToSquared(v.root.position) < 64) return o; return null; }
  /** What a traveller glances at: the partner, when they are close and one of them is standing still. */
  interest(S, id, v) { for (const [other, o] of S.views) if (other !== id && o.state) { const p = o.root.position, d = p.distanceToSquared(v.root.position), slow = Math.hypot(v.state.vx, v.state.vz) < 1; if (d < (slow ? 49 : 9) && d > 0.5) return (v.partnerAt ??= new THREE.Vector3()).set(p.x, p.y + 1.25, p.z); } return null; }
  play(dt, now) {
    const S = this.session, s = S.state, w = this.world, cine = s.cinematic, me = s.players.get(S.me); if (!me) return; S.char = me.char; const frozen = s.waiting || app.get().net.status !== 'online'; this.input.setEnabled(!app.get().paused && !app.get().modal && !hud.get().emoteOpen && !hud.get().partnerMenu); const inp = this.input.poll(dt); if (!cine) { this.rig.look(inp.look[0], inp.look[1]); this.rig.zoom += inp.wheel * 0.06; }
    // fixed-step prediction
    if (S.clock.ready && S.predictor.generation >= 0 && !frozen) {
      this.acc = Math.min(this.acc + dt * S.clock.pace, DT * MAX_STEPS); const [fx, fz] = this.rig.forward, rx = -fz, rz = fx; let raw = { mx: rx * inp.mx + fx * inp.my, mz: rz * inp.mx + fz * inp.my, buttons: inp.buttons, ax: fx, az: fz }; S.flags.jumped = false; S.flags.landed = 0; S.helper.tick = S.clock.tick;
      while (this.acc >= DT) { this.acc -= DT; const tick = S.clock.next(); if (this.driver) raw = this.driver(this.botView(S, tick)); this.syncFloes(S); const p = S.predictor.step(raw, tick); if (p.jumped) S.flags.jumped = true; if (p.landed) S.flags.landed = p.landed; if (p.bounced) { audio.play('effects/bounce', { pos: [p.x, p.y, p.z] }); w.entities.bounce(new THREE.Vector3(p.x, p.y, p.z)); } }
    }
    const tick = S.clock.tick + this.acc / DT - 1, loc = S.predictor.view(this.acc / DT, dt, S.local); loc.jumped = S.flags.jumped; loc.landed = S.flags.landed; S.flags.jumped = false; S.flags.landed = 0; const cave = w.atmosphere.cave;
    const sky = w.level.json.skies?.findLast((k) => s.objective >= k[0]); if (sky && S.sky !== sky) { w.atmosphere.set(sky[1], sky[2], !S.sky); S.sky = sky; } // derived from shared progress, so both players see the same light
    const mine = S.mirror, passive = S.predictor.passive, mateId = [...s.players.keys()].find((id) => id !== S.me), theirs = S.remote.get(mateId), dir = S.director, ground = this.footing(S), shown = S.shown ??= new Map(); shown.clear();
    const far = theirs?.interp.sample(now, tick, theirs.out); if (passive && theirs && mine) mine.interp.delay = theirs.interp.delay; const self = passive ? mine?.interp.sample(now, tick, mine.out) ?? loc : loc; if (self !== loc) { self.jumped = self.landed = 0; } S.predictor.watch = far ?? null;
    shown.set(S.me, self); if (far) shown.set(mateId, far); dir.viewOf ??= (id) => S.views.get(id); dir.frame(dt, { me: S.me, tick, passive, remoteTick: far?.tick ?? tick, states: shown });
    if (far) { const led = S.predictor.viewMate(this.acc / DT, dt, S.led ??= {}), staged = dir.staged(mateId, far, ground); if (led) { led.jumped = loc.jumped; led.landed = loc.landed; } shown.set(mateId, dir.blend(mateId, led ? 'led' : staged ? 'staged' : 'far', led ?? staged ?? far, dt)); } if (passive || S.wasPassive !== undefined) dir.blend(S.me, passive ? 'carried' : 'own', self, dt); S.wasPassive = passive; if (passive) Object.assign(loc, self);
    const order = [...s.players].sort(([x], [y]) => (x === dir.leadId ? -1 : y === dir.leadId ? 1 : 0)); // whoever carries is posed first
    for (const [id, p] of order) { // characters
      let v = S.views.get(id); if (v && v.char !== p.char) { v.dispose(); S.views.delete(id); v = null; } if (!v) { if (!p.char) continue; v = new CharacterView(p.char, w.characters[p.char], w.animations); w.scene.add(v.root); S.views.set(id, v); w.lights.collect(); } const st = shown.get(id); if (!st) continue; v.state = st;
      const ridden = dir.leadId && id !== dir.leadId ? S.views.get(dir.leadId) : null, seat = ridden ? dir.seatOn(ridden) : null, part = dir.specs[id], water = S.physics.waterAt(st.x, st.y + 0.08, st.z, tick), near = this.camera.position.distanceToSquared(v.root.position) < 1600;
      v.update(dt, st, { cave, depth: water ? water.level - st.y : 0, detail: near, look: this.interest(S, id, v), ground, shared: part?.spec, mood: part?.mood, seat }); if (seat) v.footstep = false;
      const entered = water && !v.wet;
      if (water && (entered || v.footstep || st.landed > 4)) {
        w.water.ripple(st.x, water.level, st.z, entered ? 0.85 : 0.52);
        if (entered || st.landed > 4) {
          w.bursts.fire((this.splashPoint ??= new THREE.Vector3()).set(st.x, water.level, st.z), { color: '#a1d9df', up: 1.5, speed: 2, gravity: 6, life: 0.5, size: 0.065 });
        }
      }
      if (v.footstep) audio.footstep(water ? 'water' : st.surface === 'terrain' ? 'grass' : st.surface, [st.x, st.y, st.z], Math.hypot(st.vx, st.vz), id === S.me ? 0.8 : 0.6); if (st.jumped && !seat) { audio.play('effects/jump', { pos: [st.x, st.y, st.z], volume: 0.3 }); this.dialogue.effort(Math.hypot(st.vx, st.vz) > 6.6 ? 'leap' : 'jump', p.char); } if (st.landed > 13.5 && !seat) this.dialogue.effort('landHard', p.char); if (st.landed > 5) { audio.play('effects/land', { pos: [st.x, st.y, st.z], volume: Math.min(0.8, st.landed * 0.05) }); if (id === S.me && st.landed > 13) this.rig.kick(0.35); } const wet = !!water; if (wet && !v.wet) audio.play('effects/splash', { pos: [st.x, st.y, st.z], volume: 0.6 }); v.wet = wet;
    }
    this.dialogue.update(); this.chat.update(S.views.get(S.me), S.views.get(mateId)); dir.eye = this.camera.position; dir.contacts(dt, S.views); this.sparkle(S, dir); this.partnerHud(S); if (!cine) this.reframe(S, dir, loc, dt, Math.abs(inp.look[0]) + Math.abs(inp.look[1]) > 0.004);
    for (const [id, v] of S.views) if (!s.players.has(id)) { v.dispose(); S.views.delete(id); S.remote.delete(id); }
    // camera
    if (cine) this.cinematic(S, s, dt); else { if (S.cine) { S.cine = null; this.dialogue.stopNarration(); hud.set({ cinematic: null }); if (S.voted) S.voted = false; this.rig.startBlend(); audio.playMusic('explore'); } const speed = Math.hypot(loc.vx, loc.vz); this.rig.follow(dt, this.focusOf(S, dir, loc), (o, d, m) => S.physics.probe(o, d, m), { moving: THREE.MathUtils.clamp((speed - 5.6) / 2.2, 0, 1), frame: this.frameTarget(S, loc) }); } this.camera.updateMatrixWorld();
    for (const v of S.views.values()) { const c = this.camera.position, r = v.root.position, d = Math.hypot(c.x - r.x, c.y - r.y - 1.25, c.z - r.z); v.model.visible = cine || d > (v.model.visible ? 0.95 : 1.1); } // a camera squeezed against a rock should not end up inside someone's head
    this.powers?.update(dt);
    w.update(dt, this.camera, S.views.get(S.me)?.root.position ?? this.camera.position, { states: s.entities, tick, time: this.time, mine: S.char, checkpoint: s.checkpoint, floes: s.floes, carrier: (id) => S.views.get(id)?.carryPoint(this.carryAt ??= new THREE.Vector3()) }); this.sound.update(this.camera, s, tick, cave, loc, S.director.now); this.hudFeed.update(dt, now, S, loc, inp.device);
  }
  /** The camera watches both of them during a shared moment, and makes room overhead for a rider. */
  focusOf(S, dir, loc) { const p = dir.pair, o = p && S.views.get(other(p, S.me))?.state; if (!o || !['scene', 'enter', 'hold', 'exit'].includes(p.phase)) { this.lift = THREE.MathUtils.lerp(this.lift ?? 0, 0, 0.05); } else this.lift = THREE.MathUtils.lerp(this.lift ?? 0, 1, 0.05); if (!o || this.lift < 0.01) return loc; const k = p.phase === 'scene' && p.kind !== 'climb' ? this.lift / 2 : 0, f = S.focus ??= {}; f.x = loc.x + (o.x - loc.x) * k; f.z = loc.z + (o.z - loc.z) * k; f.y = loc.y + (p.kind === 'piggyback' ? 0.35 * this.lift : p.kind === 'sit' ? -0.45 * this.lift : 0); f.vx = loc.vx; f.vy = loc.vy; f.vz = loc.vz; return f; }
  /** As a shared moment begins, drift round to a clear view from the side. Any look input by the player takes over at once. */
  reframe(S, dir, loc, dt, looking) {
    const p = dir.pair, key = p && ['approach', 'ready'].includes(p.phase) && p.kind !== 'hands' ? `${p.kind}:${p.t0}` : ''; if (key && this.framed !== key) {
      this.framed = key; const o = S.views.get(other(p, S.me))?.state; if (o && !settings.get().reducedMotion) { const here = p.phase === 'approach' ? mark(p, S.me) : loc, there = p.phase === 'approach' ? mark(p, other(p, S.me)) : o, cx = (here.x + there.x) / 2, cz = (here.z + there.z) / 2, cy = Math.max(loc.y, o.y) + 1.3, axis = p.kind === 'sit' ? p.yaw + Math.PI / 2 : p.kind === 'climb' ? p.yaw : Math.atan2(o.x - loc.x, o.z - loc.z); let best = 1e9; for (let i = -8; i < 8; i++) { const yaw = this.rig.yaw + i * Math.PI / 8, d = [Math.sin(yaw) * 0.97, 0.24, Math.cos(yaw) * 0.97], free = Math.min(S.physics.probe([cx, cy, cz], d, 4.6), S.physics.probe([here.x, loc.y + 1.5, here.z], d, 4.6)), side = Math.abs(Math.cos(yaw - axis)), front = p.kind === 'sit' ? 1 - Math.cos(yaw - p.yaw) : 0, cost = Math.max(0, 4.2 - free) * 1.6 + side * 1.1 + front * 1.4 + Math.abs(i) * 0.09; if (cost < best) { best = cost; this.aimYaw = yaw; } } }
    }
    if (looking || !p || (p.phase !== 'approach' && p.phase !== 'scene' && p.phase !== 'ready')) this.aimYaw = null; if (this.aimYaw != null) { const d = Math.atan2(Math.sin(this.aimYaw - this.rig.yaw), Math.cos(this.aimYaw - this.rig.yaw)); this.rig.yaw += d * (1 - Math.exp(-dt * 2.6)); this.rig.idle = 0; if (Math.abs(d) < 0.01) this.aimYaw = null; }
  }
  /** Older PCs: drop one preset when the game cannot hold the frame-rate target (see AutoQuality). */
  lowerIfSlow(ms) {
    const cfg = settings.get(), next = (this.quality ??= new AutoQuality()).frame(ms, { preset: cfg.preset, target: cfg.fpsTarget, auto: cfg.autoQuality !== false }); if (!next) return;
    applyPreset(next); const name = next.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '); this.hudFeed.toast(`Graphics lowered to ${name} to keep things smooth. You can change this in Settings.`); this.applyGraphics();
  }
  /** Pressing a power at nothing says what it is for, the first few times. */
  explainPower(char, slot) { const a = ABILITIES[char]?.[slot], n = (this.explained ??= {})[a?.name] ?? 0; if (!a || n >= 3 || performance.now() - (this.explainedAt ?? 0) < 6000) return; this.explained[a.name] = n + 1; this.explainedAt = performance.now(); this.hudFeed.toast(`${a.name}: ${a.does.toLowerCase()}. Aim at one and try again.`); }
  /** Small flourishes at the right instant of a moment, once each. */
  sparkle(S, dir) {
    const p = dir.pair; if (p?.phase !== 'scene') return; const a = S.views.get(p.a), b = S.views.get(p.b), beat = { hug: 1.5, kiss: 1.35, highfive: 0.5, celebrate: 0.66 }[p.kind], key = `${p.kind}:${p.t0}`; if (!beat || !a || !b || dir.t < beat || dir.fired === key || dir.t > beat + 0.6) return; dir.fired = key;
    const at = a.root.position.clone().add(b.root.position).multiplyScalar(0.5); at.y += p.kind === 'celebrate' ? 1.7 : 1.35; const soft = p.kind === 'hug' || p.kind === 'kiss'; this.world.bursts.fire(at, { color: soft ? '#ff9fb4' : '#fff0c8', speed: soft ? 0.9 : 3.6, up: soft ? 1.1 : 1, gravity: soft ? -0.5 : 3, size: soft ? 0.12 : 0.09, life: soft ? 1.5 : 0.8 }); audio.play('effects/solved', { pos: [at.x, at.y, at.z], rate: soft ? 1.7 : 1.4, volume: soft ? 0.18 : 0.45 }); if (p.kind === 'celebrate' || p.kind === 'highfive') this.rig.kick(0.12);
  }
  frameTarget(S, p) { const o = this.world.level.objectives[S.state.objective], f = o?.focus?.[S.char], e = f && this.world.level.byId.get(f); if (!e) return null; const q = S.helper.posOf(e, S.clock.tick), d = Math.hypot(q[0] - p.x, q[2] - p.z); return d < 13 && d > 3.5 ? q : null; }
  cinematic(S, s, dt) {
    const c = this.world.level.cinematics[s.cinematic]; let t = Math.max(0, (S.clock.ready ? S.clock.tick : s.tick) - s.cinematicStart) / TICK_RATE, i = 0; while (i < c.shots.length - 1 && t > c.shots[i].duration) t -= c.shots[i++].duration; const shot = c.shots[i], key = `${s.cinematic}:${i}`, cut = S.cine !== key && (i > 0 || s.cinematic === 'intro' || s.cinematic === 'ending');
    if (S.cine !== key) { if (!S.cine) { hud.set({ cinematic: { id: s.cinematic, votes: 0, voted: false } }); if (!cut) this.rig.startBlend(); audio.playMusic(['intro', 'ending'].includes(s.cinematic) ? 'cinematic' : 'puzzle'); } if (shot.caption) { this.hudFeed.caption(shot.caption, shot.duration); this.dialogue.narrate(s.cinematic, i); } S.cine = key; } this.rig.cinematic(dt, shot, Math.min(1, t / shot.duration), cut);
  }

  botView(S, tick) { const st = S.state.entities, lvl = this.world.level, partner = [...S.state.players].find(([id]) => id !== S.me)?.[1] ?? { x: 0, y: 0, z: 0 }; return { me: S.predictor.sim, partner, level: lvl, on: (id) => st.get(id).on, carrying: () => S.predictor.sim.carrying, held: (id) => !!st.get(id).holder, order: () => st.get('runeSeq').order.split(','), moverAt: (id, end) => Math.abs(moverS(lvl.byId.get(id), st.get(id), tick) - end) < 0.04, near: (id, o, tol) => { const m = lvl.byId.get(id); return Math.abs(m.a[0] + (m.b[0] - m.a[0]) * moverS(m, st.get(id), tick) - (m.a[0] + m.b[0]) / 2 - o) < tol; } }; }
  dispose() { this.chat.dispose(); this.stop(); this.off.forEach((f) => f()); this.endSession(); this.net.leave(); this.input?.dispose(); this.world?.dispose(); this.renderer?.three.dispose(); }
}
const refusal = (id) => ({ basinIce: 'The pool is too low. It needs to fill first.', heartMachine: 'The engine will not catch while the stone spins so fast.', ringSlow: 'Nothing happens yet. Break the first seal.', obMoon: 'The stone does not answer. The runes must be visible.', obSun: 'The stone does not answer. The runes must be visible.', obLeaf: 'The stone does not answer. The runes must be visible.', obWave: 'The stone does not answer. The runes must be visible.' })[id] ?? 'Not yet. Something else has to happen first.';
