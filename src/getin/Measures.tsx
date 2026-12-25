// What has to be measured at home before an answer can be trusted: the clear width of a door, the place in front of it, and the ceiling.
import { useEffect, useState } from 'react';
import type { Names } from '../fit/words.ts';
import { setDoor, setHome, setRoom, type Edit } from '../plan/edit.ts';
import type { Home } from '../plan/home.ts';
import { openingFor, widenDoor } from '../plan/typed.ts';
import { LIMITS, type Plan } from '../plan/types.ts';
import { Button, SizeField, useSay } from '../page/ui.tsx';
import { cm } from '../units.ts';
import { lowestCeiling, type ceilingThatCounts, type Choice } from './question.ts';

interface ClearWidthProps {
  plan: Plan;
  home: Home;
  door: string;
  name: string;
  /** What the answer counts on, and whether somebody measured it. */
  clear: number;
  measured: boolean;
  /** This number decides, and nobody measured it. */
  marked: boolean;
  onEdit(edit: Edit): void;
}

/** What is typed goes into the plan, so it is there for every other piece, too. */
export function ClearWidth({ plan, home, door, name, clear, measured, marked, onEdit }: ClearWidthProps) {
  const say = useSay(), { width, kind } = home.doorsById.get(door)!, opening = cm(width);
  /** A number that is wider than the opening in the plan. It stays in the field, and the plan stays as it is until somebody presses the button. */
  const [wide, setWide] = useState<number | null>(null), wider = wide === null ? null : widenDoor(plan, door, wide);
  useEffect(() => setWide(null), [clear, opening]);

  const type = (typed: number): void => {
    setWide(typed > opening ? typed : null);
    if (typed <= opening) onEdit(setDoor(plan, door, { clearWidth: typed }));
  };
  const note = wide !== null ? say('door.clear.wide', { n: opening }) : measured ? say('way.measured') : `${say('way.guess', { n: clear })} ${say('way.how')}`;
  return (
    <div className={marked ? 'leg marked' : 'leg'} data-door={door}>
      <SizeField label={say('way.door', { door: name })} cm={wide ?? (measured ? clear : null)} min={LIMITS.clearWidth[0]} max={LIMITS.clearWidth[1]} note={note} onChange={type} />
      {wide !== null && wider && <Button kind="outline" onClick={() => onEdit(wider)}>{say('door.clear.widen', { n: openingFor(kind, wide) })}</Button>}
    </div>
  );
}

/** Centimetres: less is no place to stand, and the calculation looks at no more. */
const PLACE = [30, 1000] as const;

/** The free place in front of the door, for example the landing in a block of flats. */
export function Landing({ outside, help, onChange }: { outside: Choice['outside']; help: string | null; onChange(outside: Choice['outside']): void }) {
  const say = useSay(), field = (side: 'width' | 'depth', label: string) => (
    <SizeField label={label} cm={outside[side] ?? null} min={PLACE[0]} max={PLACE[1]} onChange={typed => onChange({ ...outside, [side]: typed })} />
  );
  return (
    <div className="landing">
      <h3>{say('way.outside')}</h3>
      <div className="two">{field('width', say('way.outside.along'))}{field('depth', say('way.outside.away'))}</div>
      {help && <p className="tip">{help}</p>}
    </div>
  );
}

interface CeilingProps {
  plan: Plan;
  home: Home;
  names: Names;
  /** The ceiling that counts for this answer. */
  over: ReturnType<typeof ceilingThatCounts>;
  onEdit(edit: Edit): void;
}

/** Once the ceiling counted it stays in the card: with a lower one the way is another one, and the answer no longer says why. */
export function Ceiling({ plan, home, names, over, onEdit }: CeilingProps) {
  const say = useSay(), [kept, setKept] = useState(over);
  useEffect(() => { if (over) setKept(over); }, [over]);
  if (!kept) return null;
  const own = plan.rooms.find(({ id, ceiling }) => id === kept.room && ceiling !== undefined);
  return (
    <div className="ceiling">
      <p className="tip">{say(kept.stands ? 'way.ceiling' : 'way.ceiling.tip')}</p>
      <SizeField label={say('menu.height')} cm={own?.ceiling ?? plan.ceiling} min={lowestCeiling(plan, home, own?.id)} max={LIMITS.ceiling[1]} note={own && names[`room:${own.id}`]}
        onChange={ceiling => onEdit(own ? setRoom(plan, own.id, { ceiling }) : setHome(plan, { ceiling }))} />
    </div>
  );
}
