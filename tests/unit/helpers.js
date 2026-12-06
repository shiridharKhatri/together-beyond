import { getLevel } from '../../shared/level-data/index.js';
import { AdventureSim } from '../../shared/sim/adventure.js';
import { initPhysics } from '../../shared/sim/physics-world.js';
import { moverPos, moverS } from '../../shared/sim/movers.js';
import { Bot, makeView } from '../../shared/sim/bot.js';

export async function createSession(opts = {}) {
  await initPhysics();
  const level = getLevel(opts.chapter ?? 'forgotten-forest'), sim = new AdventureSim(level, { seed: 7, intro: false, ...opts });
  sim.addPlayer('A', 'luna'); sim.addPlayer('B', 'sol');
  return { level, sim };
}
export function feed(sim, id, frame) { const p = sim.players.get(id); sim.queueInput(id, { seq: p.lastSeq + p.queue.length + 1, tick: sim.tick + 1, mx: 0, mz: 0, buttons: 0, ax: 0, az: -1, ...frame }); }

/** Play the scripted chapter headlessly. Returns a log of steps with the in-game time each one took. */
export function playChapter(level, sim, { maxTicksPerStep = 60 * 60, script, log = () => {} } = {}) {
  const bots = { A: new Bot('luna', script), B: new Bot('sol', script) }, steps = [], events = [];
  let since = 0;
  while (bots.A.index < bots.A.script.length) {
    for (const [id, other] of [['A', 'B'], ['B', 'A']]) {
      const view = makeView(level, sim.players.get(id).sim, sim.players.get(other).sim, (k) => sim.puzzles.states.get(k), (k) => moverS(level.byId.get(k), sim.puzzles.states.get(k), sim.tick), { moverPos: (k) => moverPos(level.byId.get(k), sim.puzzles.states.get(k), sim.tick) });
      feed(sim, id, bots[id].think(view));
    }
    events.push(...sim.step()); since++;
    if (bots.A.done && bots.B.done) { steps.push({ name: bots.A.step.name, seconds: +(since / 60).toFixed(1) }); log(steps.at(-1)); bots.A.advance(); bots.B.advance(); since = 0; }
    if (since > maxTicksPerStep) {
      const d = (p) => { const s = sim.players.get(p).sim; return `${p} (${[s.x, s.y, s.z].map((v) => v.toFixed(2))}) g${s.grounded} m${s.mode} done=${bots[p].done}`; };
      throw Object.assign(new Error(`stuck in "${bots.A.step.name}": ${d('A')} | ${d('B')}`), { steps, events });
    }
  }
  return { steps, events };
}
