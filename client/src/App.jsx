import { useEffect, useRef } from 'react';
import { Game } from './gameplay/Game.js';
import { app, hud, useStore } from './stores/store.js';
import { settings } from './stores/settings.js';
import { MainMenu } from './components/MainMenu/MainMenu.jsx';
import { Lobby } from './components/Lobby/Lobby.jsx';
import { LoadingScreen } from './components/LoadingScreen/LoadingScreen.jsx';
import { HUD } from './components/HUD/HUD.jsx';
import { PauseMenu } from './components/PauseMenu/PauseMenu.jsx';
import { ChapterComplete } from './components/PauseMenu/ChapterComplete.jsx';
import { ErrorScreen } from './components/LoadingScreen/ErrorScreen.jsx';
import { QuickBar } from './components/QuickBar/QuickBar.jsx';
import { watchFullscreen } from './engine/core/fullscreen.js';

let game = null;
export function App() {
  const canvas = useRef(null), s = useStore(app), cfg = useStore(settings);
  useEffect(() => { // one engine for the life of the page, independent of React re-renders
    if (game) return; game = new Game(canvas.current); watchFullscreen(); if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) window.__tb = { game, app, hud, settings };
    const q = new URLSearchParams(location.search), tool = import.meta.env.DEV && (q.has('editor') ? 'startEditor' : q.has('gallery') ? 'startGallery' : null);
    game.boot().then(async () => { if (tool) { app.set({ screen: 'tool' }); (await import('./engine/core/DevTools.js'))[tool](game); } }).catch((e) => { console.error(e); app.set({ error: { title: 'The adventure could not start', detail: e.message, retry: 'boot' } }); });
  }, []);
  return (
    <div className={`root ${cfg.reducedMotion ? 'calm' : ''} ${cfg.highContrast ? 'contrast' : ''}`} style={{ '--text-scale': cfg.textScale }}>
      <canvas ref={canvas} className="stage" tabIndex={-1} aria-label="Game view" />
      {s.screen === 'boot' && !s.error && <LoadingScreen />}
      {s.screen === 'menu' && <MainMenu game={game} />}
      {s.screen === 'lobby' && <Lobby game={game} />}
      {s.screen === 'playing' && <HUD game={game} />}
      {s.modal === 'pause' && <PauseMenu game={game} />}
      {s.modal === 'complete' && <ChapterComplete game={game} />}
      {(s.screen === 'menu' || (s.screen === 'playing' && s.modal === 'complete')) && <QuickBar game={game} />}
      {s.applying && <p className="applying" role="status">{typeof s.applying === 'string' ? s.applying : 'Applying graphics settings'}</p>}
      {s.error && <ErrorScreen error={s.error} retry={() => { if (s.error.retry === 'reload') location.reload(); else { app.set({ error: null }); game.boot().catch((e) => app.set({ error: { title: 'Still no luck', detail: e.message, retry: 'reload' } })); } }} />}
    </div>
  );
}
