import { useSyncExternalStore } from 'react';

/** Tiny external store. The engine writes to it a few times a second at most; React only reads slices. */
export function createStore(initial) {
  let state = initial; const subs = new Set();
  return {
    get: () => state,
    set(patch) { const p = typeof patch === 'function' ? patch(state) : patch; let changed = false; for (const k in p) if (!Object.is(state[k], p[k])) { changed = true; break; } if (!changed) return; state = { ...state, ...p }; subs.forEach((f) => f()); },
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); },
  };
}
export const useStore = (store, pick = (s) => s) => useSyncExternalStore(store.subscribe, () => pick(store.get()));

export const app = createStore({
  screen: 'boot', // boot | menu | lobby | loading | playing
  error: null, notice: null, modal: null, paused: false, backend: '', loading: { done: 0, total: 1, label: '' },
  room: null, me: '', chat: null, net: { status: 'offline', rtt: 0, waiting: false },
});
export const hud = createStore({ objective: null, hint: '', prompts: [], abilities: null, checkpoint: 0, memories: 0, memoriesTotal: 0, subtitle: null, toast: null, partner: null, cinematic: null, coop: 0, carrying: false, perf: null, memory: null, emoteOpen: false, partnerMenu: null, partnerAsk: null, partnerNow: null, objectivesOpen: false });
