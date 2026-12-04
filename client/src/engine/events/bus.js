/** Minimal typed-by-convention event bus between the engine and the UI. */
export class EventBus {
  #map = new Map();
  on(type, fn) { if (!this.#map.has(type)) this.#map.set(type, new Set()); this.#map.get(type).add(fn); return () => this.#map.get(type)?.delete(fn); }
  emit(type, data) { for (const fn of this.#map.get(type) ?? []) { try { fn(data); } catch (e) { console.error(`event ${type}`, e); } } }
  clear() { this.#map.clear(); }
}
export const bus = new EventBus();
