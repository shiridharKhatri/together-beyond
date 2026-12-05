import { app } from '../../stores/store.js';
import { settings } from '../../stores/settings.js';

/** Full screen for the whole page. Esc (handled by the browser) always returns to the normal window. */
const d = document, el = () => d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
export const canFullscreen = () => !!(d.fullscreenEnabled || d.webkitFullscreenEnabled);
export function toggleFullscreen() {
  if (el()) return (d.exitFullscreen ?? d.webkitExitFullscreen)?.call(d)?.catch?.(() => {});
  const root = d.documentElement, go = root.requestFullscreen ?? root.webkitRequestFullscreen; return go?.call(root, { navigationUI: 'hide' })?.catch?.(() => {});
}
/** Keeps app.fullscreen in step, and lets the full-screen key work on every screen. Call once. */
export function watchFullscreen() {
  const sync = () => app.set({ fullscreen: !!el() }); sync(); for (const e of ['fullscreenchange', 'webkitfullscreenchange']) d.addEventListener(e, sync);
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && el()) { toggleFullscreen(); return; } if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,textarea,select') || e.code !== settings.get().keys.fullscreen) return; e.preventDefault(); toggleFullscreen(); });
}
