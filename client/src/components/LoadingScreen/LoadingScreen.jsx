import { useEffect, useState } from 'react';
import { app, useStore } from '../../stores/store.js';
import { Emblem } from '../ui.jsx';

const TIPS = ['If your partner is standing still, they may be holding something open for you.', 'Press G to mark a place your partner should look at.', 'Every bridge one of you opens, the other can use.', 'Luna can freeze stepping stones on still ponds.', 'Nothing can be broken for good. If a puzzle gets muddled, restart from the lantern.'];
export function LoadingScreen() {
  const { loading } = useStore(app), [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length)); useEffect(() => { const t = setInterval(() => setTip((i) => (i + 1) % TIPS.length), 5200); return () => clearInterval(t); }, []); const k = Math.min(1, loading.done / loading.total), mb = (v) => (v / 1e6).toFixed(1), downloading = loading.total > 1 && k < 1;
  return <div className="loading"><Emblem size={96} /><p className="stage-name" role="status">{downloading ? `Downloading ${mb(loading.done)} of ${mb(loading.total)} MB` : loading.stage && loading.stage !== 'Downloading' ? loading.stage : loading.label || 'Unpacking'}</p><div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(k * 100)}><i style={{ transform: `scaleX(${loading.total > 1 ? k : 0})` }} /></div><p className="tip">{TIPS[tip]}</p></div>;
}
