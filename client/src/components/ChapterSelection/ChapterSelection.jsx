import { CHAPTERS } from '@tb/shared/level-data/index.js';
import { Button } from '../ui.jsx';

export const ChapterSelection = ({ onPlay }) => <div className="chapters"><h2>Chapters</h2><ol>{CHAPTERS.map((c) => <li key={c.id} className={c.data ? '' : 'locked'}><span className="num">{c.number}</span><div><h3>{c.title}</h3><p>{c.blurb}</p></div>{c.data && <Button onClick={() => onPlay(c.id)}>Play</Button>}</li>)}</ol></div>;
