import { audio } from '../engine/audio/AudioManager.js';

/** Text-first menu button; the whole interface is built from this and plain form controls. */
export function Button({ children, icon: Icon, kind = 'line', sound = 'click', onClick, ...rest }) {
  return <button type="button" className={`btn btn-${kind}`} onPointerEnter={() => audio.ctx && audio.play('ui/hover', { volume: 0.25, jitter: 0 })} onClick={(e) => { audio.ui(sound); onClick?.(e); }} {...rest}>{Icon && <Icon size={20} strokeWidth={1.75} aria-hidden="true" />}<span>{children}</span></button>;
}
export const Emblem = ({ size = 64 }) => <svg className="emblem" width={size} height={size * 0.66} viewBox="0 0 96 64" aria-hidden="true"><circle cx="35" cy="32" r="25" fill="none" stroke="var(--luna)" strokeWidth="3" /><circle cx="61" cy="32" r="25" fill="none" stroke="var(--sol)" strokeWidth="3" /><path d="M48 10.6a25 25 0 0 1 0 42.8a25 25 0 0 1 0-42.8Z" fill="var(--paper)" fillOpacity=".9" /></svg>;
const NAMES = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R Shift', ControlLeft: 'Ctrl', AltLeft: 'Alt', Tab: 'Tab', Escape: 'Esc', Enter: 'Enter', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`' };
export const keyName = (code) => NAMES[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
export const PAD = { jump: 'A', interact: 'X', coop: 'Y', decline: 'B', ability: 'RT', ability2: 'LT', sprint: 'LB', pause: 'Menu', objectives: 'View', ping: 'D↑', emotes: 'D↓' };
