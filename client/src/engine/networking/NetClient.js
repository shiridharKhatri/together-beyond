import { Client } from '@colyseus/sdk';
import { PROTOCOL_VERSION } from '@tb/shared/constants/game.js';
import { MSG, ROOM_NAME, isCode, normalizeCode } from '@tb/shared/protocol/messages.js';
import { app } from '../../stores/store.js';
import { adventures } from '../../stores/settings.js';

const TOKEN = 'tb.reconnect';
const endpoint = () => import.meta.env.VITE_SERVER_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:${import.meta.env.DEV ? import.meta.env.VITE_SERVER_PORT || 2567 : location.port || (location.protocol === 'https:' ? 443 : 80)}`;
const explain = (e) => { const m = String(e?.message ?? e); if (/is locked/.test(m)) return 'That adventure already has two travellers.'; if (/not found/.test(m)) return 'No adventure has that code. It may have ended.'; if (/fetch|network|offline|ECONN|status code|Load failed|aborted/i.test(m)) return 'Could not reach the game server. Check your connection and try again.'; return m; };

/** Owns the Colyseus room: lifecycle, clock measurement, and mirroring lobby state into the UI store. */
export class NetClient {
  constructor(bus, prepare) { this.prepare = prepare; this.bus = bus; this.client = new Client(endpoint()); this.rtt = 60; this.room = null; }
  opts(extra) { return { protocol: PROTOCOL_VERSION, ...extra }; }
  async create({ name, char, resume, chapter }) { return this.enter(() => this.client.create(ROOM_NAME, this.opts({ name, char, resume, chapter }))); }
  async join(code, { name, char }) { const c = normalizeCode(code); if (!isCode(c)) throw new Error('Room codes are six letters and numbers.'); return this.enter(() => this.client.joinById(c, this.opts({ name, char }))); }
  async resumeSession() { let t; try { t = sessionStorage.getItem(TOKEN); } catch { return false; } if (!t) return false; try { await this.enter(() => this.client.reconnect(t)); return true; } catch { this.clearToken(); return false; } }
  async enter(connect) { let room; try { await this.prepare?.(); room = await connect(); } catch (e) { throw new Error(explain(e)); } this.attach(room); return room; }

  attach(room) {
    this.room = room; this.leaving = false; room.reconnection.minUptime = 0; room.reconnection.maxRetries = 20; room.reconnection.maxDelay = 4000; let saved = ''; const remember = () => { if (!room.reconnectionToken || room.reconnectionToken === saved) return; try { sessionStorage.setItem(TOKEN, saved = room.reconnectionToken); } catch { /* private mode */ } }; remember(); // the token changes after every reconnection, a moment after the event
    app.set({ me: room.sessionId, net: { status: 'online', rtt: this.rtt, waiting: false } });
    room.onMessage(MSG.SESSION, ({ adventureId, iceServers }) => { this.adventureId = adventureId; this.iceServers = iceServers; }); room.onMessage(MSG.RTC, (m) => this.bus.emit('net:rtc', m)); room.onMessage(MSG.NOTICE, (m) => app.set({ notice: m })); room.onMessage(MSG.ACK, (a) => this.bus.emit('net:ack', a)); room.onMessage(MSG.EVENTS, (l) => l.forEach((e) => this.bus.emit('game:event', e)));
    room.onMessage(MSG.TIME, ([sent]) => { const r = performance.now() - sent; this.rtt += (r - this.rtt) * (r < this.rtt ? 0.3 : 0.12); }); room.onMessage('*', () => { });
    room.onStateChange((s) => { this.bus.emit('net:state', s); this.mirror(s); }); room.onError((c, m) => console.warn('room error', c, m));
    room.onDrop(() => {
      if (room !== this.room) return;
      app.set({ net: { ...app.get().net, status: 'reconnecting' } });
      this.bus.emit('net:drop');
    }); room.onReconnect(() => { remember(); app.set({ net: { ...app.get().net, status: 'online' } }); this.bus.emit('net:reconnected'); }); room.onLeave((code) => { if (room === this.room) this.closed(code); });
    this.timer = setInterval(() => { if (app.get().net.status === 'online') { remember(); room.send(MSG.TIME, performance.now()); const n = app.get().net, r = Math.round(this.rtt); if (Math.abs(n.rtt - r) > 4) app.set({ net: { ...n, rtt: r } }); } }, 500);
  }
  mirror(s) {
    const players = [...s.players].map(([id, p]) => ({ id, name: p.name, char: p.char, ready: p.ready, connected: p.connected })), sig = JSON.stringify([s.phase, s.host, s.waiting, s.checkpoint, s.completed, s.resumed, players]); if (sig === this.sig) return; this.sig = sig;
    app.set({ room: { code: this.room.roomId, phase: s.phase, chapter: s.chapter, host: s.host, checkpoint: s.checkpoint, completed: s.completed, resumed: s.resumed, players }, net: { ...app.get().net, waiting: s.waiting } });
    if (s.phase === 'playing' && this.adventureId) { const other = players.find((p) => p.id !== this.room.sessionId); adventures.remember({ id: this.adventureId, chapter: s.chapter, checkpoint: s.checkpoint, completed: s.completed, partner: other?.name ?? '', char: players.find((p) => p.id === this.room.sessionId)?.char, at: Date.now() }); }
  }
  send(type, payload) { if (this.room && app.get().net.status === 'online') this.room.send(type, payload); }
  sendInputs = (bytes) => { if (this.room && app.get().net.status === 'online') this.room.sendBytes(MSG.INPUT, bytes); };
  clearToken() { try { sessionStorage.removeItem(TOKEN); } catch { /* storage may be blocked */ } }
  closed(code) { clearInterval(this.timer); this.clearToken(); this.room = null; this.sig = null; app.set({ room: null, net: { status: 'offline', rtt: 0, waiting: false } }); this.bus.emit('net:closed', { code, expected: this.leaving }); }
  async leave() { this.leaving = true; const r = this.room; if (r) await r.leave(true).catch(() => { }); }
}
