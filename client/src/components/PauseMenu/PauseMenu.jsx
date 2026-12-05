import { useState } from 'react';
import { MSG } from '@tb/shared/protocol/messages.js';
import { app } from '../../stores/store.js';
import { Button } from '../ui.jsx';
import { VoiceChatPanel } from '../VoiceChat/VoiceChat.jsx';
import { QuickBar } from '../QuickBar/QuickBar.jsx';
import { Settings } from '../Settings/Settings.jsx';

export function PauseMenu({ game }) {
  const [view, setView] = useState('menu'), close = () => game.setPaused(false);
  return <div className="pause" role="dialog" aria-modal="true" aria-label="Paused">{view === 'settings' ? <div className="sheet"><Button kind="quiet" sound="back" onClick={() => setView('menu')}>Back</Button><Settings game={game} /></div> : <nav><h2>Paused</h2><p>Your partner can keep playing.</p><QuickBar game={game} inline /><Button kind="menu" autoFocus onClick={close}>Resume</Button><Button kind="menu" onClick={() => { game.net.send(MSG.RESTART); close(); }}>Restart from lantern</Button><Button kind="menu" onClick={() => setView('settings')}>Settings</Button><Button kind="menu" onClick={() => { game.net.send(MSG.LOBBY); app.set({ paused: false, modal: null }); }}>Return to lobby</Button><Button kind="menu" sound="back" onClick={() => game.net.leave()}>Save and leave</Button></nav>}{view === 'menu' && <VoiceChatPanel game={game} />}</div>;
}
