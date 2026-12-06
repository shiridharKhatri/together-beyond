import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { CODE_LENGTH, cleanName, normalizeCode } from '@tb/shared/protocol/messages.js';
import { CHAPTERS, getLevel } from '@tb/shared/level-data/index.js';
import { app, useStore } from '../../stores/store.js';
import { adventures, settings } from '../../stores/settings.js';
import { Button, Emblem } from '../ui.jsx';
import { Settings } from '../Settings/Settings.jsx';
import { ChapterSelection } from '../ChapterSelection/ChapterSelection.jsx';
import { Credits } from './Credits.jsx';

export function MainMenu({ game }) {
  const { notice, invite } = useStore(app), [view, setView] = useState('home'), [busy, setBusy] = useState(''), [error, setError] = useState(''), name = useStore(settings, (s) => s.name), [code, setCode] = useState(''), [chapter, setChapter] = useState('forgotten-forest'), saved = adventures.list().filter((a) => !a.completed || a.checkpoint);
  useEffect(() => { if (invite) { setCode(normalizeCode(invite)); setView('join'); } }, [invite]);
  const go = (v) => { setError(''); app.set({ notice: null }); setView(v); };
  const attempt = async (label, fn) => { setBusy(label); setError(''); try { await fn(); app.set({ invite: null }); } catch (e) { setError(e.message); } finally { setBusy(''); } };
  const who = () => ({ name: cleanName(name) }), back = <Button kind="quiet" icon={ArrowLeft} sound="back" onClick={() => go('home')}>Back</Button>;
  const nameField = <label className="field"><span>Your name</span><input value={name} maxLength={18} placeholder="Traveller" autoComplete="nickname" onChange={(e) => settings.set({ name: e.target.value })} /></label>;
  if (view === 'settings') return <main className="menu wide">{back}<Settings game={game} /></main>;
  return (
    <main className={`menu ${view === 'chapters' || view === 'credits' ? 'wide' : ''}`}>
      {view === 'home' && <>
        <header className="title"><Emblem size={84} /><h1>Together<br /><em>Beyond</em></h1><p>An adventure for two. Share a link and go.</p></header>
        <nav aria-label="Main menu">
          <Button kind="menu" onClick={() => go('play')}>Play Together</Button>{saved.length > 0 && <Button kind="menu" onClick={() => go('continue')}>Continue Adventure</Button>}<Button kind="menu" onClick={() => go('chapters')}>Chapters</Button><Button kind="menu" onClick={() => go('settings')}>Settings</Button><Button kind="menu" onClick={() => go('credits')}>Credits</Button>
        </nav></>}
      {view === 'play' && <section className="panel">{back}<h2>Play Together</h2><p>One of you makes a room and sends the link. The other opens it.</p><p className="chosen">{CHAPTERS.find((c) => c.id === chapter)?.title}. You can change the chapter in the room.</p>{nameField}<Button kind="primary" disabled={!!busy} onClick={() => attempt('create', () => game.net.create({ ...who(), chapter }))}>{busy === 'create' ? 'Making a room' : 'Create a room'}</Button><Button onClick={() => go('join')}>I have a code</Button></section>}
      {view === 'join' && <form className="panel" onSubmit={(e) => { e.preventDefault(); attempt('join', () => game.net.join(code, who())); }}>{back}<h2>{invite ? 'You have been invited' : 'Join a room'}</h2>{nameField}<label className="field"><span>Room code</span><input className="code" value={code} autoFocus={!invite} maxLength={CODE_LENGTH + 2} placeholder="ABC234" autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setCode(normalizeCode(e.target.value))} /></label><button type="submit" className="btn btn-primary" disabled={!!busy || code.length !== CODE_LENGTH}><span>{busy ? 'Joining' : 'Join'}</span></button></form>}
      {view === 'continue' && <section className="panel">{back}<h2>Continue</h2><p>Open a saved adventure, then invite your partner again with the new link.</p><ul className="saves">{saved.map((a) => <li key={a.id}><button type="button" disabled={!!busy} onClick={() => attempt(a.id, () => game.net.create({ ...who(), char: a.char, resume: a.id }))}><strong>{a.partner ? `With ${a.partner}` : 'Adventure'}</strong><span>{(() => { const c = CHAPTERS.find((x) => x.id === (a.chapter ?? 'forgotten-forest')); return a.completed ? `Chapter ${c?.number ?? 1} complete` : `${c?.title ?? 'The Forgotten Forest'}, lantern ${a.checkpoint} of ${c?.data ? getLevel(c.id).checkpoints.length - 1 : '?'}`; })()}</span><time>{new Date(a.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</time></button></li>)}</ul></section>}
      {view === 'chapters' && <section>{back}<ChapterSelection onPlay={(id) => { setChapter(id); go('play'); }} /></section>}
      {view === 'credits' && <section>{back}<Credits /></section>}
      {(error || notice) && <p className="message" role="alert">{error || notice}</p>}
    </main>
  );
}
