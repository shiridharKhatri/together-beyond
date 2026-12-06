import { useState } from 'react';
import { ArrowLeft, Check, Copy } from 'lucide-react';
import { MSG } from '@tb/shared/protocol/messages.js';
import { CHAPTERS } from '@tb/shared/level-data/index.js';
import { app, useStore } from '../../stores/store.js';
import { Button } from '../ui.jsx';
import { VoiceChatPanel } from '../VoiceChat/VoiceChat.jsx';
import { QuickBar } from '../QuickBar/QuickBar.jsx';
import { CharacterSelection } from '../CharacterSelection/CharacterSelection.jsx';

export function Lobby({ game }) {
  const { room, me, notice, net } = useStore(app), [copied, setCopied] = useState(false); if (!room) return null; const mine = room.players.find((p) => p.id === me), other = room.players.find((p) => p.id !== me), host = room.host === me, link = `${location.origin}/play/${room.code}`, both = room.players.length === 2 && room.players.every((p) => p.ready && p.char && p.connected);
  const copy = async () => { try { await navigator.clipboard.writeText(link); } catch { const i = document.getElementById('invite'); i.select(); document.execCommand('copy'); } setCopied(true); setTimeout(() => setCopied(false), 2200); };
  return (
    <main className="lobby">
      <header><Button kind="quiet" icon={ArrowLeft} sound="back" onClick={() => game.net.leave()}>Leave</Button><div className="invite"><label htmlFor="invite">{other ? 'Room' : 'Send this link to your partner'}</label><input id="invite" readOnly value={link} onFocus={(e) => e.target.select()} /><Button icon={copied ? Check : Copy} onClick={copy}>{copied ? 'Copied' : 'Copy link'}</Button><output className="code" aria-label="Room code">{room.code}</output></div><QuickBar game={game} inline /></header>
      <CharacterSelection game={game} players={room.players} me={me} onChoose={(c) => game.net.send(MSG.CHOOSE, c)} />
      {other && <details className="lobby-voice"><summary>Voice chat</summary><VoiceChatPanel game={game} /></details>}
      <div className="lobby-chapter">{host ? <label><span>Chapter</span><select value={room.chapter} onChange={(e) => game.net.send(MSG.CHAPTER, e.target.value)}>{CHAPTERS.filter((c) => c.data).map((c) => <option key={c.id} value={c.id}>{c.number}. {c.title}</option>)}</select></label> : <p><span>Chapter</span> {CHAPTERS.find((c) => c.id === room.chapter)?.title}</p>}</div>
      <footer>
        <p role="status">{notice ?? (net.status === 'reconnecting' ? 'Reconnecting' : !other ? 'Waiting for your partner to open the link.' : !other.connected ? `${other.name} lost connection. Holding their place.` : !mine?.char ? 'Choose a traveller.' : !other.char ? `${other.name} is choosing.` : both ? (host ? 'Ready when you are.' : `Waiting for ${other.name} to start.`) : mine.ready ? `Waiting for ${other.name} to be ready.` : `${other.name} is here.`)}{room.resumed && ` Continuing from lantern ${room.checkpoint}.`}</p>
        <div><Button kind={mine?.ready ? 'line' : 'primary'} sound="ready" disabled={!mine?.char} aria-pressed={!!mine?.ready} onClick={() => { app.set({ notice: null }); game.net.send(MSG.READY, !mine.ready); }}>{mine?.ready ? 'Not ready' : 'Ready'}</Button>{host && <Button kind="primary" sound="confirm" disabled={!both} onClick={() => game.net.send(MSG.START)}>Start adventure</Button>}</div>
      </footer>
    </main>
  );
}
