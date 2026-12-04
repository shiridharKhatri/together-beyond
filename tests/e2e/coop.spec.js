import { expect, test } from '@playwright/test';
import { createRoom, drive, player, playSteps, poll, ready, skipCinematic, startAdventure, state } from './helpers.js';

const opts = (info) => ({ baseURL: info.project.use.baseURL, launchOptions: { ...info.project.use.launchOptions, channel: 'chromium' } }), shot = (p, n) => p.screenshot({ path: `test-results/shots/${n}.png` });
async function pair(info, via = 'link') { const a = await player(null, { name: 'Ana', ...opts(info), ...(process.env.TB_PROFILE_PLAY && info.title.startsWith('Chapter 1') ? { preset: 'ultra', viewport: { width: 1920, height: 1080 } } : {}) }), code = await createRoom(a.page); let b; if (via === 'link') { b = await player(null, { name: 'Ben', path: `/play/${code}`, ...opts(info) }); await expect(b.page.getByRole('heading', { name: 'You have been invited' })).toBeVisible(); } else { b = await player(null, { name: 'Ben', ...opts(info) }); await b.page.getByRole('button', { name: 'Play Together' }).click(); await b.page.getByRole('button', { name: 'I have a code' }).click(); await b.page.getByLabel('Room code').fill(code.toLowerCase()); } await b.page.getByRole('button', { name: 'Join', exact: true }).click(); await poll(a.page, () => window.__tb.app.get().room.players.length === 2); return { a, b, code, close: () => Promise.all([a.close(), b.close()]) }; }

test('private room: join by code, capacity, character choice and ready rules', async ({}, info) => {
  const g = await pair(info, 'code'), A = g.a.page, B = g.b.page; let c; try {
    c = await player(null, { name: 'Cleo', path: `/play/${g.code}`, ...opts(info) }); await c.page.getByRole('button', { name: 'Join', exact: true }).click(); await expect(c.page.getByRole('alert')).toContainText('already has two');
    await expect(ready(A)).toBeDisabled(); await A.locator('.char-luna').click(); await expect(B.locator('.char-luna')).toBeDisabled(); await expect(B.getByRole('button', { name: 'Start adventure' })).toHaveCount(0); await ready(A).click(); await expect(A.getByRole('button', { name: 'Start adventure' })).toBeDisabled(); await shot(A, 'character-selection'); await A.waitForTimeout(800); await B.locator('.char-sol').click(); await ready(B).click(); await expect(A.getByRole('button', { name: 'Start adventure' })).toBeEnabled(); await shot(A, 'lobby'); expect([...g.a.errors, ...g.b.errors]).toEqual([]);
  } finally { await Promise.all([g.close(), c?.close()]); }
});

test('two players move independently, see each other, pause, emote and reconnect', async ({}, info) => {
  const g = await pair(info), A = g.a.page, B = g.b.page; try {
    await startAdventure(A, B); await skipCinematic(A, B); const a0 = (await state(A)).me, b0 = (await state(B)).me; expect(Math.abs(a0.x - b0.x)).toBeGreaterThan(20);
    await A.locator('canvas').click(); await A.keyboard.down('KeyW'); await A.waitForTimeout(1500); await A.keyboard.up('KeyW'); await A.waitForTimeout(600); const a1 = await state(A), b1 = await state(B); expect(Math.hypot(a1.me.x - a0.x, a1.me.z - a0.z), 'W moves Ana').toBeGreaterThan(4); expect(Math.hypot(b1.me.x - b0.x, b1.me.z - b0.z), 'Ben stays put').toBeLessThan(0.05); expect(Math.hypot(b1.partner.x - a1.me.x, b1.partner.z - a1.me.z), "Ben's view of Ana").toBeLessThan(0.15); expect(Math.hypot(a1.partner.x - b1.me.x, a1.partner.z - b1.me.z)).toBeLessThan(0.15); expect(a1.stats.lastError).toBeLessThan(0.01); await shot(A, 'forest-entrance');
    await A.keyboard.down('KeyD'); await A.evaluate(() => window.dispatchEvent(new Event('blur'))); await A.waitForTimeout(700); const still = await state(A); await A.waitForTimeout(400); expect(Math.hypot((await state(A)).me.x - still.me.x), 'keys release on focus loss').toBeLessThan(0.02); await A.keyboard.up('KeyD');
    await A.evaluate(() => window.__tb.game.say(0)); await expect(B.locator('.chat')).toContainText('Over here!');
    await A.evaluate(() => window.__tb.game.setPaused(true)); await expect(A.getByRole('dialog', { name: 'Paused' })).toBeVisible(); await expect(B.locator('.waiting')).toHaveCount(0); await shot(A, 'pause'); await A.getByRole('button', { name: 'Resume' }).click(); await expect(A.getByRole('dialog', { name: 'Paused' })).toHaveCount(0);
    await B.reload(); await expect(A.locator('.waiting')).toContainText('Waiting for your partner'); await poll(B, () => window.__tb?.app.get().screen === 'playing' && window.__tb.game.session?.predictor.generation >= 0, null, 60_000); await expect(A.locator('.waiting')).toHaveCount(0); const b2 = await state(B); expect(Math.hypot(b2.me.x - b1.me.x, b2.me.z - b1.me.z), 'back where they were').toBeLessThan(0.3);
    await B.evaluate(() => window.__tb.game.net.room.connection.close()); await poll(A, () => window.__tb.app.get().net.waiting); await poll(B, () => window.__tb.app.get().net.status === 'online', null, 30_000); await poll(A, () => !window.__tb.app.get().net.waiting, null, 30_000); expect([...g.a.errors, ...g.b.errors]).toEqual([]);
  } finally { await g.close(); }
});

test('solves the first puzzles together, recovers at a checkpoint, saves, and continues later', async ({}, info) => {
  const g = await pair(info), A = g.a.page, B = g.b.page; let b2; try {
    await startAdventure(A, B); await skipCinematic(A, B); await drive(A, 'luna'); await drive(B, 'sol'); await playSteps(A, B, { until: 4 }); expect((await state(A)).checkpoint).toBeGreaterThanOrEqual(1); await shot(A, 'cooperative-puzzle'); await poll(A, () => window.__tb.game.session.state.checkpoint >= 2, null, 20_000); for (const p of [A, B]) await p.evaluate(() => { window.__tb.game.driver = null; });
    await A.evaluate(() => { window.__tb.game.driver = () => ({ mx: 0, mz: -1, buttons: 0, ax: 0, az: -1 }); }); await poll(A, () => window.__tb.game.session.predictor.generation > 0, null, 30_000); await A.evaluate(() => { window.__tb.game.driver = null; }); await A.waitForTimeout(500); const s = await state(A); expect(Math.abs(s.me.z - 94), 'swept away by the river, returned to the lantern').toBeLessThan(4);
    await A.evaluate(() => window.__tb.game.setPaused(true)); await A.getByRole('button', { name: 'Save and leave' }).click(); await poll(A, () => window.__tb.app.get().screen === 'menu'); await B.evaluate(() => window.__tb.game.net.leave()); await A.waitForTimeout(800); await A.getByRole('button', { name: 'Continue Adventure' }).click(); await A.locator('.saves button').first().click(); await poll(A, () => window.__tb.app.get().room?.resumed); const code = await A.evaluate(() => window.__tb.app.get().room.code); await B.goto(`/play/${code}`); await poll(B, () => window.__tb?.app.get().screen === 'menu', null, 60_000); await B.getByRole('button', { name: 'Join', exact: true }).click(); await poll(B, () => window.__tb.app.get().room); if (!(await A.evaluate(() => window.__tb.app.get().room.players[0].char))) await A.locator('.char-luna').click(); await B.locator('.char-sol').click(); await ready(A).click(); await ready(B).click(); await A.getByRole('button', { name: 'Start adventure' }).click(); await poll(A, () => window.__tb.game.session?.predictor.generation >= 0); const r = await state(A); expect(r.checkpoint).toBe(2); expect(r.me.z).toBeLessThan(97); expect(r.hud.objective ?? (await A.waitForTimeout(400), (await state(A)).hud.objective)).toContain('river');
  } finally { await Promise.all([g.close(), b2?.close()]); }
});

test('Chapter 1 can be played from the first step to the ending', async ({}, info) => {
  test.setTimeout(600_000); const g = await pair(info), A = g.a.page, B = g.b.page, names = { 'gorge approach': 'waterfall', river: 'river-crossing', 'rune wall': 'ancient-ruins', waterfall: 'cave', glade: 'glade' }; try {
    await startAdventure(A, B); await skipCinematic(A, B); await drive(A, 'luna'); await drive(B, 'sol');
    if (process.env.TB_PROFILE_PLAY) await A.evaluate(() => {
      const game = window.__tb.game;
      const frames = [], frame = game.perf.frame.bind(game.perf);
      const report = window.__routeProfile = { frames, maxQueue: 0, maxHistory: 0 };
      game.perf.frame = (ms, cpu, draw) => { frames.push(ms); frame(ms, cpu, draw); };
      const ack = game.onAck.bind(game);
      game.onAck = a => {
        report.maxQueue = Math.max(report.maxQueue, a[3]);
        report.maxHistory = Math.max(report.maxHistory, game.session.predictor.history.length);
        ack(a);
      };
    });
    await playSteps(A, B, { onStep: async (n) => { if (names[n]) await shot(A, names[n]); } });
    await poll(A, () => window.__tb.app.get().modal === 'complete', null, 60_000); await expect(A.getByRole('heading', { name: 'The Forest Remembers', exact: true })).toBeVisible(); await expect(B.getByRole('heading', { name: 'The Forest Remembers', exact: true })).toBeVisible(); await shot(A, 'chapter-ending');
    if (process.env.TB_PROFILE_PLAY) {
      const profile = await A.evaluate(() => {
        const {frames, maxQueue, maxHistory} = window.__routeProfile;
        frames.sort((a,b) => a-b);
        return { internal: window.__tb.game.renderer.internal, frames: frames.length,
          fps: 1000 * frames.length / frames.reduce((a,b) => a+b, 0),
          p95: frames[Math.floor(frames.length*.95)], p99: frames[Math.floor(frames.length*.99)],
          overBudgetPercent: 100 * frames.filter(ms => ms > 17).length / frames.length, maxQueue, maxHistory };
      });
      console.log('Full chapter profile', JSON.stringify(profile));
    } expect((await state(A)).room.completed).toBe(true); const st = (await state(A)).stats; info.annotations.push({ type: 'prediction', description: JSON.stringify(st) }); await A.getByRole('button', { name: 'Return to lobby' }).click(); for (const p of [A, B]) await poll(p, () => window.__tb.app.get().screen === 'lobby'); expect([...g.a.errors, ...g.b.errors]).toEqual([]);
  } finally { await g.close(); }
});
