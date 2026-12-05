import { Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react';
import { app, useStore } from '../../stores/store.js';
import { Button } from '../ui.jsx';

const SAY = { asking: 'Waiting for your permission', waiting: 'Your microphone is on. Waiting for your partner to turn theirs on', connecting: 'Connecting', live: 'You can hear each other' };
/** The whole of voice chat in one panel: what it does, on, mute, off. Used in the lobby and the pause menu. */
export function VoiceChatPanel({ game }) {
  const c = useStore(app, (s) => s.chat), room = useStore(app, (s) => s.room), partner = room?.players.find((p) => p.id !== game.net.room?.sessionId)?.name ?? 'your partner'; if (!c || !room) return null; const on = c.status !== 'off' && c.status !== 'asking';
  return <section className="voice-chat" aria-label="Voice chat"><h3><Volume2 size={19} aria-hidden="true" /> Talk to each other</h3>
    {!on ? <><p>{c.partner === 'on' ? `${partner} has voice chat on. ` : ''}Your browser will ask for the microphone. Sound goes straight to {partner}, not through the game server, and is never recorded. To connect directly, the two browsers look each other up through a public address service, and your partner's device can see your network address.</p><Button icon={Mic} disabled={c.status === 'asking'} onClick={() => game.chat.enable()}>{c.status === 'asking' ? 'Waiting for permission' : 'Turn on my microphone'}</Button></>
      : <><p role="status">{SAY[c.status].replace('your partner', partner)}{c.status === 'live' && c.partnerMuted ? `. ${partner} is muted` : ''}.</p><div className="row-buttons"><Button icon={c.muted ? MicOff : Mic} aria-pressed={c.muted} onClick={() => game.chat.mute()}>{c.muted ? 'Unmute' : 'Mute'}</Button><Button icon={PhoneOff} onClick={() => game.chat.disable()}>Turn off</Button></div></>}
    {c.error && <p className="bad" role="alert">{c.error}</p>}</section>;
}
export function MicBadge() { const c = useStore(app, (s) => s.chat); if (!c || c.status === 'off' || c.status === 'asking') return null; const I = c.muted ? MicOff : Mic; return <span className={`mic ${c.muted ? 'bad' : c.status}`} title={c.muted ? 'You are muted' : SAY[c.status]}><I size={17} aria-label={c.muted ? 'Microphone muted' : 'Microphone on'} /></span>; }
