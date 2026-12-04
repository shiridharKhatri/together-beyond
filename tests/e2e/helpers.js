import { chromium, expect } from '@playwright/test';

export const poll = (page, fn, arg, timeout = 30_000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
export const state = (page) => page.evaluate(() => { const { app, hud, game } = window.__tb, s = game.session, p = s?.predictor.sim, r = s && [...s.remote.values()][0]?.out; return { screen: app.get().screen, room: app.get().room, net: app.get().net, hud: { objective: hud.get().objective, memories: hud.get().memories }, me: p && { x: p.x, y: p.y, z: p.z, frozen: p.frozen }, partner: r && r.x !== undefined && { x: r.x, y: r.y, z: r.z }, stats: s?.predictor.stats, checkpoint: s?.state.checkpoint }; });

/** Open the game as one player in its own browser process, recording any page error. */
export async function player(browserType, { name, preset = 'low', baseURL, launchOptions, path = '/', renderer = 'auto' }) {
  const browser = await (browserType ?? chromium).launch(launchOptions), context = await browser.newContext({ viewport: { width: 1280, height: 720 }, baseURL }), page = await context.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|Failed to load resource|net::/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(([n, p, r]) => { if (!localStorage.getItem('tb.settings')) localStorage.setItem('tb.settings', JSON.stringify({ version: 1, name: n, preset: p, graphics: { pixels: 6e5, shadow: 1024, vegetation: 0.35, viewDistance: 0.6, particles: 0.4, aa: 'none', bloom: false, water: 'simple', shafts: false, shadowRadius: 34, detail: 0 }, dynamicResolution: false, renderer: r })); }, [name, preset, renderer]);
  await page.goto(path); await poll(page, () => ['menu', 'lobby', 'playing'].includes(window.__tb?.app.get().screen), null, 120_000); return { page, errors, browser, context, close: () => browser.close() };
}
export async function createRoom(page) { await page.getByRole('button', { name: 'Play Together' }).click(); await page.getByRole('button', { name: 'Create a room' }).click(); await poll(page, () => window.__tb.app.get().room); return page.evaluate(() => window.__tb.app.get().room.code); }
export const ready = (page) => page.getByRole('button', { name: 'Ready', exact: true });
export async function startAdventure(a, b) {
  await a.locator('.char-luna').click(); await b.locator('.char-sol').click(); await expect(ready(a)).toBeEnabled(); await expect(ready(b)).toBeEnabled(); await ready(a).click(); await ready(b).click();
  await expect(a.getByRole('button', { name: 'Start adventure' })).toBeEnabled(); await a.getByRole('button', { name: 'Start adventure' }).click(); for (const p of [a, b]) await poll(p, () => window.__tb.app.get().screen === 'playing' && window.__tb.game.session?.predictor.generation >= 0);
}
export async function skipCinematic(...pages) { for (const p of pages) { await poll(p, () => window.__tb.hud.get().cinematic); await p.locator('.skip').click(); } for (const p of pages) await poll(p, () => !window.__tb.hud.get().cinematic && !window.__tb.game.session.predictor.sim.frozen); }
/** Let the scripted co-op player press the buttons, through the same input path a person uses. */
export const drive = (page, char, from = 0) => page.evaluate(async ([char, from, root]) => { const { Bot } = await import(/* @vite-ignore */ `/@fs${root}/shared/sim/bot.js`), bot = (window.__bot = new Bot(char)); bot.index = from; window.__tb.game.driver = (v) => bot.think(v); }, [char, from, process.cwd()]);
export async function playSteps(a, b, { onStep = async () => {}, until = 99, stepTimeout = 45_000 } = {}) {
  for (let n = 0; n < until; n++) { const name = await a.evaluate(() => window.__bot.step?.name); if (!name) return; try { for (const p of [a, b]) await poll(p, () => window.__bot.done, null, stepTimeout); } catch (e) {
      const where = await Promise.all([a, b].map((p) => p.evaluate(() => { const g = window.__tb.game, s = g.session, m = s.predictor.sim, st = s.state.entities; return { char: s.char, at: [m.x, m.y, m.z].map((v) => +v.toFixed(2)), mode: m.mode, grounded: m.grounded, carrying: m.carrying, frozen: m.frozen, done: window.__bot.done, net: window.__tb.app.get().net, cinematic: s.state.cinematic, stone: (({ x, y, z, holder }) => ({ x, y, z, holder }))(st.get('hearthstone')), on: [...st].filter(([, v]) => v.on).map(([k]) => k), stats: s.predictor.stats }; })));
      throw new Error(`stalled in "${name}": ${JSON.stringify(where, null, 1)}\n${e.message}`);
    } await onStep(name); for (const p of [a, b]) await p.evaluate(() => window.__bot.advance()); }
}
