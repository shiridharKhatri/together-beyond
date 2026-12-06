import { hud, useStore } from '../../stores/store.js';
import '../../styles/gamehud.css';

/** Chapter 2's games: a big countdown, then gates or hares against the clock. Filled in by HudFeed.games(). */
export function GameHud() {
  const g = useStore(hud, (s) => s.game); if (!g) return null;
  return <>
    {g.big && <p className="game-big" key={g.big} aria-live="assertive">{g.big}</p>}
    <section className={`game-panel ${g.kind}`} aria-label={g.title}><h3>{g.title}</h3>{g.lines.map((l) => <p key={l}>{l}</p>)}{g.time != null && <p className={`game-time ${g.time <= 10 ? 'low' : ''}`}>{Math.floor(g.time / 60)}:{String(g.time % 60).padStart(2, '0')}</p>}</section>
  </>;
}
