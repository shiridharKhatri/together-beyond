import { BTN } from '@tb/shared/constants/game.js';
import { settings } from '../../stores/settings.js';

/** Radial dead zone with a rescaled edge, so small tilts are not lost and diagonals are not faster. */
export function applyDeadzone(x, y, dz) { const m = Math.hypot(x, y); if (m <= dz) return [0, 0]; const k = Math.min(1, (m - dz) / (1 - dz)) / m; return [x * k, y * k]; }

/** Keyboard, mouse and gamepad merged into one action state. Everything is released on focus loss. */
export class Input {
  constructor(el, bus) {
    Object.assign(this, { el, bus, down: new Set(), look: [0, 0], enabled: false, device: 'keyboard', padPrev: [], wheel: 0, override: null, touched: 0 }); const on = (t, e, f, o) => { t.addEventListener(e, f, o); this.off.push(() => t.removeEventListener(e, f, o)); }; this.off = [];
    on(window, 'keydown', (e) => { if (e.target.closest?.('input,textarea,select')) return; this.device = 'keyboard'; const a = this.action(e.code); if (!a) return; if (this.enabled && (a !== 'pause' || !document.pointerLockElement)) e.preventDefault(); if (e.repeat) return; this.down.add(e.code); bus.emit('action', a); });
    on(window, 'keyup', (e) => this.down.delete(e.code)); on(window, 'blur', () => this.release()); on(document, 'visibilitychange', () => document.hidden && this.release());
    on(el, 'mousedown', (e) => { if (!this.enabled) return; if (!document.pointerLockElement) this.lock(); else { const a = e.button === 0 ? 'ability' : e.button === 2 ? 'ability2' : null; if (a) { this.mouse = a === 'ability' ? BTN.ABILITY : BTN.ABILITY2; bus.emit('action', a); } } }); on(window, 'mouseup', () => { this.mouse = 0; }); on(el, 'contextmenu', (e) => e.preventDefault());
    on(document, 'mousemove', (e) => { if (!document.pointerLockElement || !this.enabled) return; const k = 0.0023 * settings.get().sensitivity; this.look[0] += Math.max(-250, Math.min(250, e.movementX)) * k; this.look[1] += Math.max(-250, Math.min(250, e.movementY)) * k * (settings.get().invertY ? -1 : 1); });
    on(el, 'wheel', (e) => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true }); on(document, 'pointerlockchange', () => { const locked = !!document.pointerLockElement; if (!locked) { this.release(); if (this.enabled && !this.intentional) bus.emit('action', 'pause'); } this.intentional = false; });
    on(window, 'gamepadconnected', (e) => bus.emit('gamepad', { connected: true, id: e.gamepad.id })); on(window, 'gamepaddisconnected', () => { this.device = 'keyboard'; bus.emit('gamepad', { connected: false }); });
  }
  lock() { try { this.el.requestPointerLock({ unadjustedMovement: true })?.catch?.(() => this.el.requestPointerLock()?.catch?.(() => {})); } catch { /* some browsers refuse outside a gesture */ } }
  unlock() { if (document.pointerLockElement) { this.intentional = true; document.exitPointerLock(); } }
  setEnabled(v) { if (v === this.enabled) return; this.enabled = v; this.release(); if (!v) this.unlock(); }
  release() { this.down.clear(); this.mouse = 0; this.look[0] = this.look[1] = 0; }
  action(code) { const k = settings.get().keys; for (const a in k) if (k[a] === code) return a; return null; }
  held(a) { return this.down.has(settings.get().keys[a]); }

  /** Read devices once per frame. Returns {mx, my, buttons, look}. */
  poll(dt) {
    const s = settings.get(); let mx = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0), my = (this.held('forward') ? 1 : 0) - (this.held('back') ? 1 : 0), b = this.mouse || 0;
    if (this.held('jump')) b |= BTN.JUMP; if (this.held('sprint')) b |= BTN.SPRINT; if (this.held('interact')) b |= BTN.INTERACT; if (this.held('ability')) b |= BTN.ABILITY; if (this.held('ability2')) b |= BTN.ABILITY2; if (this.held('coop')) b |= BTN.COOP;
    const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected && p.mapping === 'standard');
    if (pad && document.hasFocus()) {
      const [lx, ly] = applyDeadzone(pad.axes[0], pad.axes[1], s.deadzone), [rx, ry] = applyDeadzone(pad.axes[2], pad.axes[3], s.deadzone), P = (i) => pad.buttons[i]?.pressed || pad.buttons[i]?.value > 0.5; if (lx || ly || rx || ry || pad.buttons.some((x) => x.pressed)) this.device = 'gamepad';
      if (lx || ly) { mx = lx; my = -ly; } const curve = (v) => v * Math.abs(v); this.look[0] += curve(rx) * 3.4 * dt * s.padSensitivity; this.look[1] += curve(ry) * 2.4 * dt * s.padSensitivity * (s.invertY ? -1 : 1);
      if (P(0)) b |= BTN.JUMP; if (P(2)) b |= BTN.INTERACT; if (P(7)) b |= BTN.ABILITY; if (P(6)) b |= BTN.ABILITY2; if (P(3)) b |= BTN.COOP; if (P(10) || P(4)) b |= BTN.SPRINT;
      const edge = { 9: 'pause', 8: 'objectives', 12: 'ping', 13: 'emotes', 1: 'back', 3: 'coop' }; for (const i in edge) { const v = P(+i); if (v && !this.padPrev[i]) this.bus.emit('action', edge[i]); this.padPrev[i] = v; }
    }
    if (!this.enabled) { mx = my = b = 0; } const look = [this.look[0], this.look[1]], wheel = this.wheel; this.look[0] = this.look[1] = this.wheel = 0; return { mx, my, buttons: b, look, wheel };
  }
  /** Left stick as a compass angle for radial menus, plus confirm and back presses. */
  menuStick() {
    const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected && p.mapping === 'standard'), m = this.menuPrev ??= {}; if (!pad) return { angle: null, confirm: false, back: false }; const [x, y] = pad.axes, edge = (i) => { const v = !!pad.buttons[i]?.pressed, hit = v && m[i] === false; m[i] = v; return hit; };
    return { angle: Math.hypot(x, y) > 0.55 ? Math.atan2(x, -y) : null, confirm: edge(0), back: edge(1) };
  }
  dispose() { this.off.forEach((f) => f()); this.unlock(); }
}
