import { ArraySchema, MapSchema, Schema, type } from '@colyseus/schema';

/** What defineTypes() did, without its deprecation warning: the same `type` annotation per field, so the wire format is unchanged. */
const defineTypes = (C, fields) => { for (const f in fields) type(fields[f])(C.prototype, f); return C; };

export class PlayerState extends Schema {
  constructor() { super(); Object.assign(this, { name: '', char: '', ready: false, connected: true, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fx: 0, fz: -1, mode: 0, grounded: true, ground: -1, carrying: false, gen: 0, rtt: 0, surface: 'terrain' }); }
}
defineTypes(PlayerState, { name: 'string', char: 'string', ready: 'boolean', connected: 'boolean', x: 'float32', y: 'float32', z: 'float32', vx: 'float32', vy: 'float32', vz: 'float32', fx: 'float32', fz: 'float32', mode: 'uint8', grounded: 'boolean', ground: 'int8', carrying: 'boolean', gen: 'uint16', rtt: 'uint16', surface: 'string' });

export class EntityState extends Schema {
  constructor() { super(); Object.assign(this, { on: false, t0: 0, until: 0, phase0: 0, rate: 0, tick0: 0, n: 0, x: 0, y: 0, z: 0, holder: '', order: '' }); }
}
defineTypes(EntityState, { on: 'boolean', t0: 'uint32', until: 'uint32', phase0: 'float64', rate: 'float64', tick0: 'uint32', n: 'uint16', x: 'float32', y: 'float32', z: 'float32', holder: 'string', order: 'string' });

export class FloeState extends Schema { constructor() { super(); Object.assign(this, { x: 0, y: 0, z: 0, until: 0 }); } }
defineTypes(FloeState, { x: 'float64', y: 'float64', z: 'float64', until: 'uint32' });

/** What the two of them are doing together. Coordinates are 64-bit because clients simulate from them. */
export class PairState extends Schema { constructor() { super(); Object.assign(this, { kind: '', phase: '', a: '', b: '', lead: '', t0: 0, x: 0, y: 0, z: 0, yaw: 0, tx: 0, ty: 0, tz: 0, v: 0 }); } }
defineTypes(PairState, { kind: 'string', phase: 'string', a: 'string', b: 'string', lead: 'string', t0: 'uint32', x: 'float64', y: 'float64', z: 'float64', yaw: 'float64', tx: 'float64', ty: 'float64', tz: 'float64', v: 'uint8' });

export class AdventureState extends Schema {
  constructor() {
    super();
    Object.assign(this, { phase: 'lobby', chapter: 'forgotten-forest', tick: 0, seed: 0, checkpoint: 0, objective: 0, host: '', waiting: false, resumed: false, completed: false, cinematic: '', cinematicStart: 0, cinematicEnd: 0, startedAt: 0,
      players: new MapSchema(), entities: new MapSchema(), floes: new ArraySchema(), pair: new PairState() });
  }
}
defineTypes(AdventureState, { phase: 'string', chapter: 'string', tick: 'uint32', seed: 'uint32', checkpoint: 'uint8', objective: 'uint8', host: 'string', waiting: 'boolean', resumed: 'boolean', completed: 'boolean', cinematic: 'string', cinematicStart: 'uint32', cinematicEnd: 'uint32', startedAt: 'uint32',
  players: { map: PlayerState }, entities: { map: EntityState }, floes: [FloeState], pair: PairState });
