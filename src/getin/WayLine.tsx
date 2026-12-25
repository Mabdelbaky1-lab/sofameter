// "Front door to Living room": a button that opens the doors and rooms to choose from.
import { useState, type RefObject } from 'react';
import type { Names } from '../fit/words.ts';
import { Icon, useSay } from '../page/ui.tsx';

interface WayLineProps {
  /** The doors that lead outside, and the rooms. */
  doors: readonly string[];
  rooms: readonly string[];
  door: string | undefined;
  room: string;
  names: Names;
  button: RefObject<HTMLButtonElement>;
  onDoor(door: string): void;
  onRoom(room: string): void;
}

export function WayLine({ doors, rooms, door, room, names, button, onDoor, onRoom }: WayLineProps) {
  const say = useSay(), [open, setOpen] = useState(false);
  // undo can take a door or a room away while the card is open
  const a: string | undefined = names[`door:${door}`], b: string | undefined = names[`room:${room}`], way = a && b ? say('way.route', { a, b }) : a ?? b;
  // the lists are gone then, and the focus with them
  const close = (): void => { setOpen(false); button.current?.focus(); };
  const choice = (title: string, kind: 'door' | 'room', ids: readonly string[], chosen: string | undefined, choose: (id: string) => void) => (
    <div role="group" aria-label={title}>
      <h3>{title}</h3>
      <div className="kinds">{ids.map(id => <button key={id} type="button" aria-pressed={id === chosen} onClick={() => { choose(id); close(); }}>{names[`${kind}:${id}`]}</button>)}</div>
    </div>
  );
  return (
    <div className="which" onKeyDown={e => { if (open && e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <button ref={button} type="button" aria-expanded={open} onClick={() => setOpen(!open)}><span>{way}</span><Icon name="down" /></button>
      {open && doors.length > 1 && choice(say('way.which'), 'door', doors, door, onDoor)}
      {open && choice(say('draw.name'), 'room', rooms, room, onRoom)}
    </div>
  );
}
