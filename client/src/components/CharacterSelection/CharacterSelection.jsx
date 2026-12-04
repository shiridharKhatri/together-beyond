import { useEffect, useRef } from 'react';
import { Flower2, Gauge, Snowflake, Sprout } from 'lucide-react';
import { CharacterStage } from '../../gameplay/characters/CharacterStage.js';

const INFO = { luna: { name: 'Luna', line: 'Finds what is hidden. Holds what will not hold still.', skills: [[Snowflake, 'Freezes water and lights crystals'], [Gauge, 'Reveals hidden runes and slows moving things']] }, sol: { name: 'Sol', line: 'Wakes what is sleeping. Mends what was left broken.', skills: [[Sprout, 'Grows bridges, vines and giant mushrooms'], [Flower2, 'Kindles ancient engines and standing stones']] } };
/** Live 3D previews rendered by the game's own renderer into the stage behind the page. */
export function CharacterSelection({ game, players, me, onChoose }) {
  const ref = useRef(null); useEffect(() => { const s = new CharacterStage(game); ref.current = s; return () => s.dispose(); }, [game]);
  useEffect(() => { ref.current?.highlight(Object.fromEntries(players.filter((p) => p.char).map((p) => [p.char, p.ready ? 2 : 1]))); }, [players]);
  return <div className="characters" role="group" aria-label="Choose your traveller">{Object.entries(INFO).map(([id, c]) => { const owner = players.find((p) => p.char === id), mine = owner?.id === me, taken = owner && !mine; return <button key={id} type="button" className={`char char-${id} ${mine ? 'mine' : ''}`} aria-pressed={!!mine} disabled={!!taken} onClick={() => onChoose(mine ? '' : id)}><span className="space" /><strong>{c.name}</strong><em>{c.line}</em><ul>{c.skills.map(([I, t]) => <li key={t}><I size={18} strokeWidth={1.75} aria-hidden="true" />{t}</li>)}</ul><span className="owner">{mine ? 'You' : taken ? owner.name : 'Choose'}{owner?.ready ? ', ready' : ''}</span></button>; })}</div>;
}
