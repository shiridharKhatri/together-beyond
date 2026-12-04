import { MSG } from '@tb/shared/protocol/messages.js';
import { app, hud, useStore } from '../../stores/store.js';
import { Button, Emblem } from '../ui.jsx';

export function ChapterComplete({ game }) { const { memories, memoriesTotal } = useStore(hud), { room } = useStore(app); return <div className="pause complete" role="dialog" aria-modal="true" aria-labelledby="done"><div><Emblem size={96} /><h2 id="done">The Forest Remembers</h2><p>{room?.players.map((p) => p.name).join(' and ')}, you finished Chapter 1 together.</p><p>{memories === memoriesTotal ? 'You found every memory.' : `You found ${memories} of ${memoriesTotal} memories.`}</p><Button kind="primary" onClick={() => { app.set({ modal: null }); game.net.send(MSG.LOBBY); }}>Return to lobby</Button><Button onClick={() => { app.set({ modal: null }); game.input.lock(); }}>Stay a while</Button></div></div>; }
