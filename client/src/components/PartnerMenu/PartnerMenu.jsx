import { useEffect, useRef, useState } from 'react';
import { Armchair, Backpack, Flower2, Hand, HandHeart, HandGrab, Heart, HeartHandshake, MountainSnow, Music, PartyPopper } from 'lucide-react';
import { PARTNER, PARTNER_KINDS, PARTNER_WHY } from '@tb/shared/constants/partner.js';
import { audio } from '../../engine/audio/AudioManager.js';
import { settings } from '../../stores/settings.js';
import { hud, useStore } from '../../stores/store.js';
import { PAD, keyName } from '../ui.jsx';

const ICONS = { hands: HeartHandshake, hug: Heart, kiss: Flower2, dance: Music, highfive: Hand, celebrate: PartyPopper, sit: Armchair, piggyback: Backpack, carry: HandHeart, climb: MountainSnow, catch: HandGrab };
const N = PARTNER_KINDS.length, STEP = (Math.PI * 2) / N, R0 = 108, R1 = 208, GAP = 3, at = (r, a) => [Math.sin(a) * r, -Math.cos(a) * r];
/** One segment of the ring, with parallel gaps rather than radial ones. */
const wedge = (i, grow = 0) => { const a = i * STEP, inner = STEP / 2 - GAP / R0, outer = STEP / 2 - GAP / (R1 + grow), p = [at(R0, a - inner), at(R1 + grow, a - outer), at(R1 + grow, a + outer), at(R0, a + inner)].map((q) => q.map((v) => v.toFixed(1)).join(' ')); return `M${p[0]}L${p[1]}A${R1 + grow} ${R1 + grow} 0 0 1 ${p[2]}L${p[3]}A${R0} ${R0} 0 0 0 ${p[0]}Z`; };
const Key = ({ action, pad }) => { const keys = useStore(settings, (s) => s.keys); return <kbd>{pad ? PAD[action] : keyName(keys[action])}</kbd>; };

export function PartnerMenu({ game, pad }) {
  const menu = useStore(hud, (h) => h.partnerMenu), ask = useStore(hud, (h) => h.partnerAsk), now = useStore(hud, (h) => h.partnerNow);
  return <>{menu && <Wheel key="wheel" game={game} menu={menu} pad={pad} />}{ask && !menu && <Ask game={game} ask={ask} pad={pad} />}{now && !menu && !ask && <p className="together" key={now.kind + now.hint}><span>{now.label}</span>{now.action && <><Key action={now.action} pad={pad} /> {now.hint}</>}{!now.action && now.hint && <em>{now.hint}</em>}</p>}</>;
}
function Wheel({ game, menu, pad }) {
  const ref = useRef(null), [pick, setPick] = useState(-1), kind = PARTNER_KINDS[pick], why = kind && menu.why[kind], latest = useRef(pick); latest.current = pick;
  const hover = (i) => { if (i === latest.current) return; latest.current = i; setPick(i); if (i >= 0 && audio.ctx) audio.play('ui/hover', { volume: 0.25, jitter: 0 }); }, choose = (i) => { if (i < 0 || menu.why[PARTNER_KINDS[i]]) return; audio.ui('click'); game.askPartner(PARTNER_KINDS[i]); };
  useEffect(() => {
    const opened = performance.now(), key = keyName, keys = settings.get().keys;
    const down = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.code] ?? (e.code === keys.right ? 1 : e.code === keys.left ? -1 : 0); if (d) { e.preventDefault(); hover((latest.current + d + (latest.current < 0 && d < 0 ? 1 : 0) + N) % N); } else if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); e.stopPropagation(); choose(latest.current); } };
    const up = (e) => { if (e.code === keys.coop && performance.now() - opened > 260 && latest.current >= 0) choose(latest.current); }; // hold, point, let go
    const stick = setInterval(() => { const s = game.input.menuStick(); if (s.angle !== null) hover(((Math.round(s.angle / STEP) % N) + N) % N); if (s.confirm) choose(latest.current); if (s.back) game.closePartnerMenu(); }, 33);
    addEventListener('keydown', down, true); addEventListener('keyup', up, true); ref.current?.focus(); return () => { removeEventListener('keydown', down, true); removeEventListener('keyup', up, true); clearInterval(stick); void key; };
  }, []);
  const move = (e) => { const b = e.currentTarget.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2, r = Math.hypot(x, y) / (b.width / 480); hover(r < 46 ? -1 : Math.round(Math.atan2(x, -y) / STEP + N) % N); };
  return (
    <div className="partner-menu" role="dialog" aria-label={`Together with ${menu.name}`} tabIndex={-1} ref={ref} onPointerDown={(e) => { if (e.target === e.currentTarget) game.closePartnerMenu(); }}>
      <div className={`ring ${menu.char}`} onPointerMove={move} onClick={() => choose(latest.current)}>
        <svg viewBox="-240 -240 480 480" aria-hidden="true">
          <defs><linearGradient id="pm-edge" x1="0" x2="1"><stop offset=".08" stopColor="var(--luna)" /><stop offset=".5" stopColor="var(--paper)" /><stop offset=".92" stopColor="var(--sol)" /></linearGradient><radialGradient id="pm-core"><stop offset="0" stopColor="#1d332e" stopOpacity=".96" /><stop offset="1" stopColor="#0c1614" stopOpacity=".92" /></radialGradient></defs>
          <circle r="224" fill="none" stroke="url(#pm-edge)" strokeWidth="1.5" opacity=".55" />{PARTNER_KINDS.map((k, i) => <path key={k} d={wedge(i, i === pick ? 14 : 0)} className={`wedge ${i === pick ? 'pick' : ''} ${menu.why[k] ? 'off' : ''}`} />)}
          <circle r="98" fill="url(#pm-core)" stroke="url(#pm-edge)" strokeWidth="2.5" />
        </svg>
        {PARTNER_KINDS.map((k, i) => { const Icon = ICONS[k], [x, y] = at((R0 + R1) / 2 + (i === pick ? 7 : 0), i * STEP); return <button type="button" key={k} data-kind={k} className={`${i === pick ? 'pick' : ''} ${menu.why[k] ? 'off' : ''}`} aria-disabled={!!menu.why[k]} aria-label={PARTNER[k].label + (menu.why[k] ? `. ${PARTNER_WHY[menu.why[k]]}` : '')} style={{ left: `${50 + x / 4.8}%`, top: `${50 + y / 4.8}%` }} onFocus={() => hover(i)} onClick={(e) => { e.stopPropagation(); choose(i); }}><Icon size={30} strokeWidth={1.6} aria-hidden="true" /></button>; })}
        <div className="core" aria-live="polite"><strong>{kind ? PARTNER[kind].label : menu.name}</strong><span>{why ? PARTNER_WHY[why] : kind ? `Ask ${menu.name}` : 'What shall we do?'}</span></div>
      </div>
      <p className="keys">{pad ? <><kbd>A</kbd> Ask <kbd>B</kbd> Close</> : <><kbd>Click</kbd> Ask <Key action="coop" /> Close</>}</p>
    </div>
  );
}
function Ask({ game, ask, pad }) {
  const Icon = ICONS[ask.kind];
  return (
    <section className={`partner-ask ${ask.char}`} role="alertdialog" aria-label={ask.mine ? 'Waiting for an answer' : 'Your partner is asking'} key={ask.kind + ask.mine}>
      <i className="seal"><Icon size={34} strokeWidth={1.6} aria-hidden="true" /></i><p>{ask.mine ? <>Waiting for <strong>{ask.name}</strong><span>{PARTNER[ask.kind].label}</span></> : <><strong>{ask.name}</strong> {PARTNER[ask.kind].ask}</>}</p>
      <div>{!ask.mine && <button type="button" className="yes" onClick={() => game.answerPartner(true)}><Key action="coop" pad={pad} /> Accept</button>}<button type="button" onClick={() => (ask.mine ? game.stopPartner() : game.answerPartner(false))}>{pad ? <kbd>B</kbd> : <Key action="decline" />} {ask.mine ? 'Never mind' : 'Not now'}</button></div><b className="time" style={{ animationDuration: `${ask.seconds}s` }} />
    </section>
  );
}
