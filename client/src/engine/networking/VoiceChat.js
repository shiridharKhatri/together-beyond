import { MSG } from '@tb/shared/protocol/messages.js';
import { app } from '../../stores/store.js';
import { settings } from '../../stores/settings.js';
import { audio } from '../audio/AudioManager.js';

/**
 * Optional talking between the two people in a private room. Sound goes directly from one browser to the other, encrypted;
 * the game server only passes the handshake along. The microphone is asked for when someone presses the button, never
 * before, and is switched off completely when they leave. Nothing is recorded or stored.
 */
export class VoiceChat {
  constructor(net, bus) {
    this.net = net; this.state = { status: 'off', muted: false, partner: 'off', partnerMuted: false, error: '' }; app.set({ chat: this.state });
    this.off = [bus.on('net:rtc', (m) => this.hear(m)), bus.on('net:closed', () => this.disable(false)), bus.on('net:reconnected', () => this.local && this.greet()), settings.subscribe(() => this.volumes())];
  }
  set(p) { this.state = { ...this.state, ...p }; app.set({ chat: this.state }); }
  send(m) { this.net.send(MSG.RTC, m); }
  get supported() { return !!(window.RTCPeerConnection && navigator.mediaDevices?.getUserMedia); }

  /** Only ever called from a button or key press. */
  async enable() {
    if (this.local || this.state.status === 'asking') return; if (!this.supported) return this.set({ status: 'off', error: window.isSecureContext ? 'This browser has no voice chat.' : 'Voice chat needs a secure (https) address.' });
    this.set({ status: 'asking', error: '' }); audio.unlock(); try { this.local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }); }
    catch (e) { return this.set({ status: 'off', error: e.name === 'NotAllowedError' ? 'The microphone was not allowed. You can change that in the address bar.' : e.name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone could not be opened.' }); }
    if (!this.net.room) return this.disable(false); for (const t of this.local.getAudioTracks()) { t.enabled = !this.state.muted; t.onended = () => this.disable(); } this.mine = this.meter(this.local); this.set({ status: this.state.partner === 'on' ? 'connecting' : 'waiting' }); this.greet();
  }
  disable(tell = true) { if (tell && this.local) this.send({ k: 'bye' }); this.hangUp(); for (const t of this.local?.getTracks() ?? []) { t.onended = null; t.stop(); } this.mine?.source.disconnect(); this.local = this.mine = null; clearTimeout(this.retry); this.set({ status: 'off', muted: false, ...(this.net.room ? {} : { partner: 'off', partnerMuted: false }) }); }
  mute(v = !this.state.muted) { if (!this.local) return; for (const t of this.local.getAudioTracks()) t.enabled = !v; this.set({ muted: v }); this.send({ k: 'muted', v }); }
  greet() { this.send({ k: 'hello', muted: this.state.muted }); }
  /** Connected players only; a partner who leaves or drops takes their line with them. */
  presence(partner) { if (!partner && this.state.partner !== 'off') { this.hangUp(); this.set({ partner: 'off', partnerMuted: false, status: this.local ? 'waiting' : 'off' }); } if (partner && !this.was && this.local) this.greet(); this.was = partner; }

  async hear(m) {
    try {
      if (m.k === 'hello' || m.k === 'hi') { this.set({ partner: 'on', partnerMuted: !!m.muted }); if (!this.local) return; if (m.k === 'hello') this.send({ k: 'hi', muted: this.state.muted }); this.hangUp(); this.connect(); return; }
      if (m.k === 'bye') { this.hangUp(); return this.set({ partner: 'off', partnerMuted: false, status: this.local ? 'waiting' : 'off' }); } if (m.k === 'muted') return this.set({ partnerMuted: !!m.v }); if (!this.local) return;
      const pc = this.pc ?? this.connect(); if (m.k === 'sdp') {
        const clash = m.type === 'offer' && (this.offering || pc.signalingState !== 'stable'); if (clash && !this.polite) { this.deaf = true; return; } this.deaf = false; await pc.setRemoteDescription({ type: m.type, sdp: m.sdp }); for (const c of this.early?.splice(0) ?? []) await pc.addIceCandidate(c); if (m.type === 'offer') { await pc.setLocalDescription(); this.send({ k: 'sdp', type: 'answer', sdp: pc.localDescription.sdp }); }
      } else if (m.k === 'ice') { const c = m.c && { candidate: m.c, sdpMid: m.mid, sdpMLineIndex: m.line }; if (!c) return; if (!pc.remoteDescription) (this.early ??= []).push(c); else await pc.addIceCandidate(c).catch((e) => { if (!this.deaf) throw e; }); }
    } catch (e) { console.warn('voice chat', e); }
  }
  connect() {
    const me = this.net.room?.sessionId ?? '', other = app.get().room?.players.find((p) => p.id !== me)?.id ?? ''; this.polite = me < other; const pc = (this.pc = new RTCPeerConnection({ iceServers: this.net.iceServers ?? [] })); this.early = []; this.deaf = false; for (const t of this.local.getTracks()) pc.addTrack(t, this.local); this.set({ status: 'connecting' });
    pc.onnegotiationneeded = async () => { if (this.polite) return; try { this.offering = true; await pc.setLocalDescription(); this.send({ k: 'sdp', type: pc.localDescription.type, sdp: pc.localDescription.sdp }); } catch (e) { console.warn('voice chat', e); } finally { this.offering = false; } }; // one side calls, the other answers
    pc.onicecandidate = ({ candidate: c }) => { if (c?.candidate) this.send({ k: 'ice', c: c.candidate, mid: c.sdpMid, line: c.sdpMLineIndex }); }; pc.ontrack = ({ streams: [s] }) => this.listen(s);
    pc.onconnectionstatechange = () => { if (pc !== this.pc) return; if (pc.connectionState === 'connected') this.set({ status: 'live', error: '' }); else if (pc.connectionState === 'failed') { this.set({ status: 'waiting', error: 'The two browsers could not reach each other directly. Trying again.' }); this.hangUp(); clearTimeout(this.retry); this.retry = setTimeout(() => this.local && this.state.partner === 'on' && this.greet(), 5000); } }; return pc;
  }
  hangUp() { const pc = this.pc; this.pc = null; if (pc) { pc.onnegotiationneeded = pc.onicecandidate = pc.ontrack = pc.onconnectionstatechange = null; pc.close(); } this.theirs?.source.disconnect(); this.theirs?.out?.disconnect(); this.theirs = null; if (this.tag) { this.tag.srcObject = null; this.tag = null; } }
  meter(stream) { if (!audio.ctx) return null; const source = audio.ctx.createMediaStreamSource(stream), an = audio.ctx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = 0.4; source.connect(an); return { source, an, data: new Float32Array(512) }; }
  listen(stream) {
    this.tag = Object.assign(new Audio(), { muted: true, srcObject: stream }); this.tag.play?.().catch(() => {}); // some browsers only run a remote stream that is attached to an element
    const m = this.meter(stream); if (!m) return; m.out = audio.ctx.createGain(); m.pan = audio.panner([0, 0, 0], { ref: 6, max: 90, roll: 0.9 }); m.flat = audio.ctx.createGain(); m.placed = audio.ctx.createGain(); m.source.connect(m.out); m.out.connect(m.flat).connect(audio.master); m.out.connect(m.pan).connect(m.placed).connect(audio.master); this.theirs = m; this.volumes();
  }
  volumes() { const m = this.theirs, s = settings.get(); if (!m?.out) return; const t = audio.ctx.currentTime; m.out.gain.setTargetAtTime(s.audio.chat, t, 0.05); m.flat.gain.setTargetAtTime(s.chatPlaced ? 0.3 : 1, t, 0.05); m.placed.gain.setTargetAtTime(s.chatPlaced ? 0.9 : 0, t, 0.05); }
  level(m) { if (!m) return 0; m.an.getFloatTimeDomainData(m.data); let e = 0; for (const v of m.data) e += v * v; return Math.min(1, Math.max(0, Math.sqrt(e / m.data.length) - 0.012) * 9); }
  /** Move the characters' mouths with the real voices, and place the partner's where they stand. */
  update(mine, partner) { if (mine) mine.live = this.mine && !this.state.muted ? this.level(this.mine) : 0; if (partner) { partner.live = this.state.status === 'live' ? this.level(this.theirs) : 0; const p = this.theirs?.pan; if (p?.positionX) { const r = partner.root.position; p.positionX.value = r.x; p.positionY.value = r.y + 1.3; p.positionZ.value = r.z; } } }
  dispose() { this.disable(); this.off.forEach((f) => f()); }
}
