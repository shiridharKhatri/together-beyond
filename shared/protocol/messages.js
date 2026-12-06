import { PARTNER_KINDS } from '../constants/partner.js';
import { BTN, CHARACTERS, EMOTES, QUICK_MESSAGES } from '../constants/game.js';

export const MSG = { INPUT: 'i', ACK: 'a', EVENTS: 'e', CHOOSE: 'choose', READY: 'ready', START: 'start', EMOTE: 'emote', SAY: 'say', PING: 'mark', SKIP: 'skip', RESTART: 'restart', LOBBY: 'lobby', TIME: 't', SESSION: 'session', NOTICE: 'notice', PARTNER: 'partner', RTC: 'rtc', CHAPTER: 'chapter' };
export const ROOM_NAME = 'adventure';
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I, L, O, 0 or 1
export const CODE_LENGTH = 6;
export const normalizeCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
export const isCode = (s) => typeof s === 'string' && s.length === CODE_LENGTH && [...s].every((c) => CODE_ALPHABET.includes(c));

// One input frame: seq u32 | tick u32 | mx i8 | mz i8 | buttons u8 | aim u8 (angle)
export const FRAME_BYTES = 12, MAX_FRAMES = 8;
const ALL_BUTTONS = Object.values(BTN).reduce((a, b) => a | b, 0);
// 256 aim directions from a table so both sides decode the identical float
const AIM = Array.from({ length: 256 }, (_, i) => [Math.round(Math.sin(i / 128 * Math.PI) * 1e6) / 1e6, Math.round(Math.cos(i / 128 * Math.PI) * 1e6) / 1e6]);
export const aimIndex = (x, z) => (Math.round(Math.atan2(x, z) / Math.PI * 128) + 256) & 255;
const q = (v) => Math.max(-127, Math.min(127, Math.round(v * 127)));

/** Snap a raw input to what the wire can carry, so prediction uses exactly what the server will see. */
export const quantize = (f) => { const a = AIM[aimIndex(f.ax, f.az)]; return { ...f, mx: q(f.mx) / 127, mz: q(f.mz) / 127, ax: a[0], az: a[1] }; };
export function encodeInputs(frames) {
  const b = new Uint8Array(frames.length * FRAME_BYTES), d = new DataView(b.buffer);
  frames.forEach((f, i) => { const o = i * FRAME_BYTES; d.setUint32(o, f.seq); d.setUint32(o + 4, f.tick); d.setInt8(o + 8, q(f.mx)); d.setInt8(o + 9, q(f.mz)); d.setUint8(o + 10, f.buttons); d.setUint8(o + 11, aimIndex(f.ax, f.az)); });
  return b;
}
/** Returns decoded frames, or null for anything malformed. */
export function decodeInputs(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length % FRAME_BYTES || bytes.length > FRAME_BYTES * MAX_FRAMES) return null;
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = [];
  for (let o = 0; o < bytes.length; o += FRAME_BYTES) {
    const buttons = d.getUint8(o + 10), a = AIM[d.getUint8(o + 11)], mx = d.getInt8(o + 8), mz = d.getInt8(o + 9);
    if (buttons & ~ALL_BUTTONS || mx < -127 || mz < -127) return null;
    out.push({ seq: d.getUint32(o), tick: d.getUint32(o + 4), mx: mx / 127, mz: mz / 127, buttons, ax: a[0], az: a[1] });
  }
  return out;
}

const text = (v, n) => typeof v === 'string' && v.length <= n;
const num = (v, lim) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim;
export const validators = {
  [MSG.CHOOSE]: (m) => CHARACTERS.includes(m) || m === '',
  [MSG.READY]: (m) => typeof m === 'boolean',
  [MSG.EMOTE]: (m) => EMOTES.includes(m),
  [MSG.SAY]: (m) => Number.isInteger(m) && m >= 0 && m < QUICK_MESSAGES.length,
  [MSG.PING]: (m) => Array.isArray(m) && m.length === 3 && m.every((v) => num(v, 1000)),
  [MSG.PARTNER]: (m) => Array.isArray(m) && (m.length === 2 ? m[0] === 'ask' && PARTNER_KINDS.includes(m[1]) : m.length === 1 && ['yes', 'no', 'stop'].includes(m[0])),
  // Handshake for the optional voice chat. Passed to the partner as it is, so only known shapes of modest size get through.
  [MSG.RTC]: (m) => !!m && typeof m === 'object' && (m.k === 'bye' || ((m.k === 'hello' || m.k === 'hi') && typeof m.muted === 'boolean') || (m.k === 'muted' && typeof m.v === 'boolean') || (m.k === 'sdp' && ['offer', 'answer', 'rollback'].includes(m.type) && text(m.sdp, 12000)) || (m.k === 'ice' && text(m.c, 600) && (m.mid == null || text(m.mid, 32)) && (m.line == null || Number.isInteger(m.line)))) && Object.keys(m).length <= 4,
  [MSG.TIME]: (m) => num(m, 1e15),
  [MSG.CHAPTER]: (m) => text(m, 40) && /^[a-z-]+$/.test(m),
  [MSG.START]: (m) => m == null, [MSG.SKIP]: (m) => m == null, [MSG.RESTART]: (m) => m == null, [MSG.LOBBY]: (m) => m == null,
};
export const cleanName = (s) => String(s ?? '').normalize('NFKC').replace(/[^\p{L}\p{N} '._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 18);
