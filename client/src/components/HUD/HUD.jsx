import { Hand, MapPin, Signal, SignalLow, SignalZero, Sparkle } from 'lucide-react';
import { EMOTES, QUICK_MESSAGES } from '@tb/shared/constants/game.js';
import { app, hud, useStore } from '../../stores/store.js';
import { settings } from '../../stores/settings.js';
import { Button, PAD, keyName } from '../ui.jsx';
import { QuickBar } from '../QuickBar/QuickBar.jsx';
import { GameHud } from '../GameHud/GameHud.jsx';
import { PartnerMenu } from '../PartnerMenu/PartnerMenu.jsx';

const Key = ({ action, pad }) => { const keys = useStore(settings, (s) => s.keys); return <kbd>{pad ? PAD[action] : keyName(keys[action])}</kbd>; };
const Marker = ({ id, cls, children }) => <div id={`marker-${id}`} className={`marker ${cls}`}><i className="arrow" />{children}<b /></div>;

export function HUD({ game }) {
  const h = useStore(hud), { net, room, paused } = useStore(app), cfg = useStore(settings), pad = game.input.device === 'gamepad';
  const Net = net.status !== 'online' ? SignalZero : net.rtt > 180 ? SignalLow : Signal;
  return (
    <div className={`hud ${h.cinematic ? 'cinema' : ''} ${paused ? 'dim' : ''}`}>
      <div className="letterbox top" /><div className="letterbox bottom" />
      <Marker id="partner" cls={h.partner?.char ?? ''}><span>{h.partner?.name}</span></Marker><Marker id="goal" cls="goal"><Sparkle size={18} aria-hidden="true" /></Marker>{(h.marks ?? []).map((m) => <Marker key={m.by} id={`mark-${m.by}`} cls={`mark ${m.char}`}><MapPin size={26} aria-hidden="true" /></Marker>)}
      {!h.cinematic && <>
        <section className="objective" aria-live="polite"><h2>{h.objective}</h2>{(h.objectivesOpen || cfg.hints !== false) && <p>{h.hint}</p>}</section>
        <aside className="status"><QuickBar game={game} inline icons /><span title="Memories found"><Sparkle size={16} aria-hidden="true" /> {h.memories} / {h.memoriesTotal}</span><span className={net.rtt > 180 || net.status !== 'online' ? 'bad' : ''} title={`${net.rtt} ms`}><Net size={17} aria-label={`Connection ${net.rtt} milliseconds`} /></span></aside>
        {h.abilities && <div className={`abilities ${h.abilities.char}`}>{[['ability', h.abilities.primary, h.abilities.slots.primary, h.abilities.does?.[0]], ['ability2', h.abilities.secondary, h.abilities.slots.secondary, h.abilities.does?.[1]]].map(([a, n, t, d]) => <div key={a} data-power={n} className={t ? (t.on ? 'active' : t.ready ? 'ready' : 'blocked') : ''}><Key action={a} pad={pad} /><span>{n}<small>{t?.verb ?? d}</small></span></div>)}</div>}
        <ul className="timers">{(h.timers ?? []).map((t) => <li key={t.id} className={t.owner}><i style={{ '--k': t.left / t.total }} />{t.verb}<b>{t.left}</b></li>)}</ul>
        <div className="prompts" aria-live="polite">{h.prompts.map((p) => <p key={p.action + p.text} className={`${p.dim ? 'blocked' : ''} ${p.quiet ? 'quiet' : ''}`}><Key action={p.action} pad={pad} /> {p.text}</p>)}{h.coop > 0 && <div className="coop"><i style={{ transform: `scaleX(${h.coop})` }} /></div>}</div></>}
      {!h.cinematic && <PartnerMenu game={game} pad={pad} />}
      {h.subtitle && cfg.subtitles && <p className={`subtitle ${h.subtitle.who ?? 'narrator'} ${h.subtitle.aside ? 'aside' : ''}`} key={h.subtitle.text}>{h.subtitle.name && <strong>{h.subtitle.name}</strong>} {h.subtitle.text}</p>}
      <GameHud />
      {h.toast && <p className={`toast ${h.toast.kind}`} key={h.toast.id} role="status">{h.toast.text}</p>}{h.memory && <p className="memory" role="status" key={h.memory}>{h.memory}</p>}{h.chat && <p className={`chat ${h.chat.char}`} key={h.chat.id} role="status"><strong>{h.chat.name}</strong> {h.chat.text}</p>}
      {h.cinematic && <button type="button" className="skip" onClick={() => game.skip()}><Key action="jump" pad={pad} /> {h.cinematic.voted ? `Skip voted (${h.cinematic.votes || 1} of 2)` : h.cinematic.votes ? 'Your partner wants to skip' : 'Skip'}</button>}
      {h.emoteOpen && <div className="wheel" role="dialog" aria-label="Say something"><div>{QUICK_MESSAGES.map((m, i) => <Button key={m} onClick={() => game.say(i)}>{m}</Button>)}</div><div>{EMOTES.map((e) => <Button key={e} icon={Hand} onClick={() => game.emote(e)}>{e[0].toUpperCase() + e.slice(1)}</Button>)}</div></div>}
      {(net.waiting || net.status === 'reconnecting') && <div className="waiting" role="alertdialog" aria-label="Paused"><h2>{net.status === 'reconnecting' ? 'Reconnecting' : 'Waiting for your partner'}</h2><p>{net.status === 'reconnecting' ? 'Your place is held. This usually takes a few seconds.' : 'The world is holding still. They can return with the same link.'}</p>{net.waiting && <output className="code">{room?.code}</output>}<Button onClick={() => game.net.leave()}>Save and leave</Button></div>}
      {h.perf && <dl className="perf">{Object.entries(h.perf).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
    </div>
  );
}
