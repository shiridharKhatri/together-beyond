import { useState } from 'react';
import { Maximize, Mic, MicOff, Minimize, Share } from 'lucide-react';
import { app, useStore } from '../../stores/store.js';
import { settings } from '../../stores/settings.js';
import { canFullscreen, homeScreenOnly, toggleFullscreen } from '../../engine/core/fullscreen.js';
import { keyName } from '../ui.jsx';
import '../../styles/quickbar.css';

const SAY = { off: 'Voice chat is off', asking: 'Waiting for microphone permission', waiting: 'Voice chat on, waiting for your partner', connecting: 'Voice chat connecting', live: 'Voice chat on' };
/** Full screen and voice chat, one press each, always in the same corner. */
export function QuickBar({ game, inline = false, icons = false }) {
  const full = useStore(app, (s) => s.fullscreen), c = useStore(app, (s) => s.chat), room = useStore(app, (s) => s.room), keys = useStore(settings, (s) => s.keys);
  const on = c && c.status !== 'off', chat = room && c && game?.chat, [how, setHow] = useState(false);
  return <div className={`quickbar ${inline ? 'inline' : ''} ${icons ? 'icons' : ''}`}>
    {chat && <button type="button" className={`quick voice ${on ? c.status : 'off'}`} aria-pressed={on} disabled={c.status === 'asking'} title={`${SAY[c.status] ?? ''}${on && c.muted ? ', muted' : ''}. Press ${keyName(keys.mic)} to turn it ${on ? 'off' : 'on'}`} onClick={() => (on ? game.chat.disable() : game.chat.enable())}>{on && !c.muted ? <Mic size={18} aria-hidden="true" /> : <MicOff size={18} aria-hidden="true" />}<span>{on ? (c.muted ? 'Voice on, muted' : 'Voice on') : 'Voice off'}</span><kbd>{keyName(keys.mic)}</kbd></button>}
    {canFullscreen() && <button type="button" className="quick" aria-pressed={!!full} title={full ? 'Leave full screen (Esc)' : `Full screen (${keyName(keys.fullscreen)})`} onClick={() => toggleFullscreen()}>{full ? <Minimize size={18} aria-hidden="true" /> : <Maximize size={18} aria-hidden="true" />}<span>{full ? 'Exit full screen' : 'Full screen'}</span><kbd>{full ? 'Esc' : keyName(keys.fullscreen)}</kbd></button>}
    {homeScreenOnly() && <button type="button" className="quick" aria-expanded={how} title="Full screen on iPhone and iPad" onClick={() => setHow(!how)}><Maximize size={18} aria-hidden="true" /><span>Full screen</span></button>}
    {how && <div className="quick-how" role="dialog" aria-label="Full screen on iPhone and iPad" onClick={() => setHow(false)}><p>Safari on iPhone and iPad cannot make a web page full screen. To play without the browser bars:</p><ol><li>Tap <Share size={16} aria-label="Share" /> in Safari</li><li>Choose <b>Add to Home Screen</b></li><li>Open Together Beyond from your Home Screen</li></ol><p className="quiet">Tap to close</p></div>}
  </div>;
}
