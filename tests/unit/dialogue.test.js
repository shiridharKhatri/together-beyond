import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { MODE } from '../../shared/constants/game.js';
import { PARTNER_KINDS } from '../../shared/constants/partner.js';
import { DialogueHost } from '../../shared/dialogue/host.js';
import { CHATS, LINES, allLines, ruleOf } from '../../shared/dialogue/lines.js';
import { SECONDS } from '../../shared/dialogue/timing.js';
import { getLevel } from '../../shared/level-data/index.js';
import { createSession, feed } from './helpers.js';

const voices = path.resolve(import.meta.dirname, '../../client/public/assets/audio/voice'), table = new Map(['forgotten-forest', 'frozen-peaks'].flatMap((c) => [...allLines(getLevel(c))])), index = JSON.parse(fs.readFileSync(path.join(voices, 'index.json'), 'utf8'));

describe('the script and its recordings', () => {
  it('every line is recorded, and packs hold exactly what the index says', () => {
    expect(Object.keys(index).sort()).toEqual([...table.keys()].sort()); const ends = {}; for (const [id, [g, at, size, secs, mouth]] of Object.entries(index)) { expect(at, id).toBe(ends[g] ?? 0); ends[g] = at + size; expect(SECONDS[id], id).toBe(secs); expect(secs, id).toBeGreaterThan(0.15); expect(secs, id).toBeLessThan(8); expect(Math.abs(mouth.length / 2 / 25 - secs), id).toBeLessThan(0.12); }
    for (const [g, size] of Object.entries(ends)) { const b = fs.readFileSync(path.join(voices, `${g}.pack`)); expect(b.length, g).toBe(size); for (const [id, e] of Object.entries(index)) if (e[0] === g) expect((b[e[1]] === 0xff && (b[e[1] + 1] & 0xe0) === 0xe0) || b.subarray(e[1], e[1] + 3).toString() === 'ID3', `${id} starts with an MP3 frame`).toBe(true); }
  });
  it('mouths really move while someone speaks', () => { let moving = 0; for (const e of Object.values(index)) if (Math.max(...[...e[4]].filter((_, i) => i % 2 === 0).map((c) => c.charCodeAt(0) - 65)) >= 4) moving++; expect(moving / Object.keys(index).length).toBeGreaterThan(0.97); });
  it('both characters can answer every partner request, and common moments have several takes', () => { for (const k of PARTNER_KINDS) for (const w of ['luna', 'sol']) expect(LINES[`ask_${k}`]?.[w]?.length, `${k} ${w}`).toBeGreaterThan(1); for (const t of ['jump', 'leap', 'idle', 'solved', 'hug', 'laugh', 'yes', 'bounce']) for (const w of ['luna', 'sol']) expect(LINES[t][w].length, `${t} ${w}`).toBeGreaterThan(2); for (const t of Object.keys(LINES)) expect(ruleOf(t), t).toBeTruthy(); });
});

describe('who speaks when', () => {
  let sim, host, log; const step = (n = 1, a = {}, b = {}) => { for (let i = 0; i < n; i++) { feed(sim, 'A', a); feed(sim, 'B', b); log.push(...sim.step()); } }, said = () => log.filter((e) => e.type === 'voice').map((e) => e.id);
  beforeEach(async () => { ({ sim } = await createSession()); host = sim.dialogue; log = []; for (const id of sim.level.entities.filter((e) => e.type === 'story').map((e) => e.id)) sim.puzzles.states.get(id).on = true; step(5); log = []; host.hush(); });
  it('a take is not repeated until the others have been heard, and never twice running', () => { const n = LINES.idle.luna.length, seen = Array.from({ length: n * 4 }, () => host.take('idle', 'luna')); for (let i = 0; i < seen.length; i += n) expect(new Set(seen.slice(i, i + n)).size).toBe(n); seen.forEach((s, i) => { if (i) expect(s).not.toBe(seen[i - 1]); }); });
  it('important lines cut in, equals wait their turn, and small talk gives way', () => { expect(host.say('idle', 'luna')).toBeTruthy(); step(3); expect(host.say('jump', 'sol', { force: true }), 'higher than chatter').toBeTruthy(); step(1); expect(log.filter((e) => e.type === 'voice').at(-1).cut).toBe(true); host.hush(); expect(host.say('respawn', 'luna')).toBeTruthy(); expect(host.say('idle', 'sol'), 'dropped').toBe(null); expect(host.say('solved', 'sol', { force: true }), 'queued').toBeTruthy(); step(1); const before = said().length; step(400); expect(said().length).toBe(before + 1); });
  it('rests between uses of the same trigger', () => { expect(host.say('lever', 'luna')).toBeTruthy(); step(60 * 4); expect(host.say('lever', 'sol')).toBe(null); step(60 * 6); expect(host.say('lever', 'sol')).toBeTruthy(); });
  it('a story scene silences chatter and is told in order without overlap', () => { host.say('idle', 'sol'); step(2); host.hear({ type: 'story', id: 'storyMeet' }); step(1); expect(log.filter((e) => e.type === 'voice').at(-1).cut, 'cuts the chatter off').toBe(true); step(60 * 14); const v = log.filter((e) => e.type === 'voice' && e.id.startsWith('story')); expect(v.map((e) => e.id)).toEqual(['story.storyMeet.0', 'story.storyMeet.1', 'story.storyMeet.2']); for (let i = 1; i < v.length; i++) expect(v[i].tick - v[i - 1].tick).toBeGreaterThanOrEqual(SECONDS[v[i - 1].id] * 60); expect(v.map((e) => sim.players.get(e.by).char)).toEqual(['sol', 'luna', 'sol']); });
  it('asking and answering a partner is spoken by the right people', () => { const [a, b] = ['A', 'B'].map((i) => sim.players.get(i)); Object.assign(b.sim, { x: a.sim.x + 1.4, y: a.sim.y, z: a.sim.z }); step(20); expect(sim.partner.ask('A', 'hug')).toBe(''); step(80); sim.partner.answer('B', true); step(60 * 9); const ids = said(); expect(ids[0]).toMatch(/^ask_hug\.l/); expect(ids[1]).toMatch(/^yes\.s/); expect(ids.some((i) => /^hug\./.test(i))).toBe(true); });
  it('offers a hint when nothing has happened for a while, and stays quiet otherwise', () => { step(60 * 95); expect(said().some((i) => i.startsWith('hint'))).toBe(false); step(60 * 25); expect(said().some((i) => i.startsWith(`hint${sim.puzzles.objective}.`))).toBe(true); const quiet = said().length; expect(quiet, 'two minutes of standing still').toBeLessThan(14); });
  it('notices swimming, climbing and falling', () => { const a = sim.players.get('A'); a.sim.mode = MODE.SWIM; host.watch(a, sim.tick); step(1); expect(said().at(-1)).toMatch(/^swimIn\.l/); host.hush(); host.state.clear(); a.sim.mode = MODE.WALK; host.watch(a, sim.tick); Object.assign(a.sim, { grounded: false, vy: -18 }); host.watch(a, sim.tick); step(1); expect(said().some((i) => /^falling\.l/.test(i))).toBe(true); });
  it('a story scene waits for an unrelated cut scene, but plays over its own', () => { sim.startCinematic('gorge'); log = []; host.hear({ type: 'story', id: 'storyMeet' }); step(30); expect(said()).toEqual([]); for (const i of ['A', 'B']) sim.voteSkip(i); step(5); expect(said()[0]).toBe('story.storyMeet.0'); host.hush(); sim.startCinematic('falls'); host.hear({ type: 'story', id: 'storyFalls' }); step(2); expect(said().at(-1)).toBe('story.storyFalls.0'); });
  it('says nothing during a cut scene and forgets its plans when hushed', () => { host.say('solved', 'luna', { after: 1, force: true }); host.hush(); step(120); expect(said()).toEqual([]); sim.startCinematic('gorge'); log = []; step(60); expect(said()).toEqual([]); });
  it('the whole chapter stays conversational, not constant', () => { expect(Object.values(CHATS).every((c) => c.lines.length >= 2)).toBe(true); expect(new DialogueHost(sim, 3).table.size).toBe(allLines(getLevel('forgotten-forest')).size); });
});
