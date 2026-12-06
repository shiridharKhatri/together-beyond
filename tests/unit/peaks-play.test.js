import { describe, expect, it } from 'vitest';
import { peaksScript } from '../../shared/sim/bot-peaks.js';
import { createSession, playChapter } from './helpers.js';

// Two scripted players climb the whole of Chapter 2 with real physics and nothing but button presses.
describe('Chapter 2 played through', () => {
  it('can be finished by two players using inputs alone', async () => {
    const { level, sim } = await createSession({ chapter: 'frozen-peaks' }), log = [];
    const { steps, events } = playChapter(level, sim, { script: peaksScript(level), maxTicksPerStep: 60 * 150, log: (s) => log.push(s) });
    if (process.env.TB_LOG) console.log(steps.map((s) => `${s.name}: ${s.seconds} s`).join('\n'));
    expect(events.some((e) => e.type === 'solved' && e.id === 'complete')).toBe(true);
  }, 600_000);
});
