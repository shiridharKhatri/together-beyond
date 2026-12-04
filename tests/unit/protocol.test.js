import { describe, expect, it } from 'vitest';
import { FRAME_BYTES, MAX_FRAMES, MSG, cleanName, decodeInputs, encodeInputs, isCode, normalizeCode, quantize, validators } from '../../shared/protocol/messages.js';
import { RateLimiter } from '../../server/src/middleware/rate-limit.js';
import { isAdventureId } from '../../server/src/persistence/store.js';

describe('network messages', () => {
  it('input frames survive the wire exactly once quantised', () => { const f = quantize({ seq: 70000, tick: 123456, mx: 0.333, mz: -0.9, buttons: 5, ax: 0.6, az: -0.8 }); expect(decodeInputs(encodeInputs([f, { ...f, seq: 70001 }]))).toEqual([f, { ...f, seq: 70001 }]); });
  it('rejects malformed input packets', () => { for (const b of [null, 'x', {}, new Uint8Array(0), new Uint8Array(5), new Uint8Array(FRAME_BYTES * (MAX_FRAMES + 1))]) expect(decodeInputs(b)).toBeNull(); const bad = encodeInputs([{ seq: 1, tick: 1, mx: 0, mz: 0, buttons: 0, ax: 0, az: 1 }]); bad[10] = 0xff; expect(decodeInputs(bad)).toBeNull(); });
  it('validates every client message type', () => { expect(validators[MSG.CHOOSE]('luna')).toBe(true); expect(validators[MSG.CHOOSE]('villain')).toBe(false); expect(validators[MSG.READY](1)).toBe(false); expect(validators[MSG.SAY](99)).toBe(false); expect(validators[MSG.SAY](0.5)).toBe(false); expect(validators[MSG.PING]([1, 2, 3])).toBe(true); expect(validators[MSG.PING]([1, 2, Infinity])).toBe(false); expect(validators[MSG.PING]([1, 2, 1e9])).toBe(false); expect(validators[MSG.START]({ evil: 1 })).toBe(false); });
  it('room codes are forgiving to type and strict to accept', () => { expect(normalizeCode(' ab-c2 34 ')).toBe('ABC234'); expect(isCode('ABC234')).toBe(true); expect(isCode('ABC10O')).toBe(false); expect(isCode({ $ne: 1 })).toBe(false); });
  it('cleans names without harming real ones', () => { expect(cleanName('  Zoë  O\'Neil ')).toBe("Zoë O'Neil"); expect(cleanName('<img src=x>')).toBe('img srcx'); expect(cleanName('शिरीधर')).toBe('शिरीधर'.normalize('NFKC').replace(/[^\p{L}\p{N} '._-]/gu, '')); expect(cleanName('x'.repeat(90)).length).toBe(18); expect(cleanName(null)).toBe(''); });
  it('save ids cannot be paths or query operators', () => { expect(isAdventureId('a'.repeat(32))).toBe(true); for (const x of ['../../etc/passwd', { $gt: '' }, '', 'A'.repeat(32), undefined]) expect(isAdventureId(x)).toBe(false); });
  it('rate limiter counts per key, resets, and stays bounded', () => { const r = new RateLimiter(2, 1000, 3); expect([r.allow('a', 0), r.allow('a', 1), r.allow('a', 2), r.allow('b', 2), r.allow('a', 1001)]).toEqual([true, true, false, true, true]); r.allow('c', 1002); expect(r.allow('d', 1003)).toBe(true); expect(r.hits.size).toBeLessThanOrEqual(3); });
});
