import { describe, expect, it } from 'vitest';
import { BTN } from '../../shared/constants/game.js';
import { SIM_FIELDS } from '../../shared/sim/character.js';
import { PhysicsWorld } from '../../shared/sim/physics-world.js';
import { rng } from '../../shared/sim/noise.js';
import { decodeInputs } from '../../shared/protocol/messages.js';
import { Predictor, TickClock } from '../../client/src/engine/networking/Prediction.js';
import { createSession } from './helpers.js';

/** One predicting client against the real server simulation over a link with latency and jitter. */
async function link({ latency = 0, jitter = 0, seconds = 12, pilot, setup, stall = null }) {
  const { level, sim } = await createSession(); setup?.(sim); const r = rng(3), toServer = [], toClient = [], delay = () => latency + r() * jitter;
  const local = new Map([...sim.puzzles.states].map(([k, v]) => [k, { ...v }])), world = new PhysicsWorld(level, local), clock = new TickClock(); let now = 0, order = 0;
  const send = (q, v) => { const at = Math.max(now + delay(), q.at(-1)?.at ?? 0); q.push({ at, v, n: order++ }); }, client = new Predictor(world, (b) => send(toServer, b)); let maxError = 0, due = 0;
  for (let t = 0; t < seconds * 60; t++) {
    now = t * 1000 / 60; while (toServer[0]?.at <= now) for (const f of decodeInputs(toServer.shift().v)) sim.queueInput('A', f); const stalled = stall && t >= stall[0] && t < stall[1]; if (!stalled) sim.step();
    if (t % 3 === 0 && !stalled) { const p = sim.players.get('A'); send(toClient, { ack: [p.lastSeq, sim.tick, p.generation, p.queue.length, ...SIM_FIELDS.map((k) => p.sim[k])], states: [...sim.puzzles.states].map(([k, v]) => [k, { ...v }]) }); }
    while (toClient[0]?.at <= now) { const m = toClient.shift().v; for (const [k, v] of m.states) Object.assign(local.get(k), v); clock.sync(m.ack[1], latency * 2 + jitter, m.ack[3]); client.reconcile(m.ack); }
    due += clock.pace ?? 1; while (due >= 1) { due--; if (clock.ready && client.generation >= 0) client.step(pilot(t, client.sim), clock.next()); } maxError = Math.max(maxError, client.stats.lastError);
  }
  return { client, sim, maxError, acks: seconds * 20 };
}
const wander = (t) => { const a = Math.floor(t / 45) * 2.1; return { mx: Math.sin(a), mz: Math.cos(a), buttons: (t % 70 < 12 ? BTN.JUMP : 0) | (t % 200 > 120 ? BTN.SPRINT : 0), ax: 0, az: -1 }; };

describe('prediction and reconciliation', () => {
  for (const [latency, jitter] of [[0, 0], [40, 10], [120, 40]]) it(`never mispredicts solo movement at ${latency} ms +${jitter} ms jitter`, async () => {
    const r = await link({ latency, jitter, pilot: wander }); expect(r.maxError).toBeLessThan(0.002); expect(r.client.stats.corrections).toBeLessThan(r.acks * 0.03);
    expect(Math.hypot(r.client.sim.x + 14, r.client.sim.z - 196)).toBeGreaterThan(1); // it actually went somewhere
  });
  it('recovers from a server stall without keeping the extra lag', async () => { const r = await link({ latency: 30, jitter: 8, seconds: 16, stall: [240, 330], pilot: wander }), p = r.sim.players.get('A'); expect(p.queue.length, 'input backlog').toBeLessThan(6); expect(r.client.seq - p.lastSeq, 'inputs in flight').toBeLessThan(12); expect(r.client.stats.lastError).toBeLessThan(0.002); });
  it('rides a moving platform without fighting the server', async () => {
    const r = await link({ latency: 60, jitter: 15, seconds: 14, setup: (s) => { const p = s.players.get('A').sim, f = s.level.byId.get('ferry'); Object.assign(p, { x: f.a[0], y: f.a[1] + 0.3, z: f.a[2] }); const m = s.puzzles.states.get('gorgeMachine'); m.on = true; }, pilot: (t) => ({ mx: t % 120 < 20 ? 0.6 : t % 120 > 60 && t % 120 < 80 ? -0.6 : 0, mz: 0, buttons: 0, ax: 0, az: -1 }) });
    expect(r.maxError).toBeLessThan(0.25); const p = r.sim.players.get('A').sim; expect(r.sim.world.movers[p.ground]?.def.id).toBe('ferry');
  });
});

it('accepts the first movement after a late reconnect', async () => {
  const { sim, level } = await createSession();
  const p = sim.players.get('A');
  p.lastSeq = 270;
  const world = new PhysicsWorld(level, sim.puzzles.states);
  const predictor = new Predictor(world, bytes => {
    for (const input of decodeInputs(bytes)) sim.queueInput('A', input);
  });
  try {
    predictor.reconcile([270, sim.tick, p.generation, 0, ...SIM_FIELDS.map(k => p.sim[k])]);
    predictor.step(wander(1), sim.tick + 1);
    predictor.flush();
    sim.step();
    expect(p.lastSeq).toBe(271);
  } finally { world.dispose(); sim.dispose(); }
});

it('consumes current input after a 270-frame burst', async () => {
  const { sim } = await createSession();
  try {
    const p = sim.players.get('A');
    for (let seq = 1; seq <= 270; seq++) sim.queueInput('A', { ...wander(seq), seq, tick: seq });
    expect(p.queue.length).toBeLessThanOrEqual(30);
    expect(p.queue.at(-1).seq).toBe(270);
    for (let i = 0; i < 30; i++) sim.step();
    expect(p.lastSeq).toBe(270);
  } finally { sim.dispose(); }
});

it('bounds unacknowledged commands throughout a 4.5 second outage', async () => {
  const {sim, level} = await createSession();
  const world = new PhysicsWorld(level, sim.puzzles.states);
  const client = new Predictor(world, () => {});
  try {
    const state = sim.players.get('A').sim;
    const ack = seq => [seq, sim.tick, 0, 0, ...SIM_FIELDS.map(k => state[k])];
    client.reconcile(ack(270));
    for (let i = 0; i < 270; i++) client.step(wander(i), i + 1);
    expect(client.seq - 270).toBeLessThanOrEqual(48);
    expect(client.history.length).toBeLessThanOrEqual(48);
    const last = client.seq;
    client.reconcile(ack(last));
    client.step(wander(0), 271);
    expect(client.seq).toBe(last + 1);
  } finally { world.dispose(); sim.dispose(); }
});
