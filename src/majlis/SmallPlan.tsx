// The room from above, with a button on each of its four sides. Number 1 is at the top, and it goes on clockwise.
import type { CSSProperties } from 'react';
import type { FurnitureItem } from '../design/types.ts';
import { useLang, useSay } from '../page/ui.tsx';
import type { Room, WallFace } from '../plan/home.ts';
import { footprint } from '../plan/settle.ts';
import { SIDES, type Side } from '../plan/types.ts';
import { metres } from '../units.ts';
import { without } from './seats.ts';

interface SmallPlanProps {
  room: Room;
  /** What a screen reader says before the four walls. */
  label: string;
  chosen: readonly Side[];
  /** Metres of seats that each wall alone has room for. */
  lengths: Record<Side, number>;
  seats: readonly FurnitureItem[];
  /** Where seats would stand along the other walls. */
  free: readonly FurnitureItem[];
  onChoose(side: Side): void;
}

export function SmallPlan({ room: { bounds: [x0, y0, x1, y1], walls }, label, chosen, lengths, seats, free, onChoose }: SmallPlanProps) {
  const say = useSay(), lang = useLang();
  /** The walls end at the doors, and a window is a part of a wall that is drawn in another colour. */
  const lines = { wall: '', glass: '' };
  for (const wall of walls) {
    const openings = (type: 'door' | 'window') => wall.openings.filter(one => one.type === type).map(({ s0, s1 }): [number, number] => [s0, s1]);
    lines.wall += openings('door').reduce(without, wall.spans).map(span => line(wall, span)).join('');
    lines.glass += openings('window').map(span => line(wall, span)).join('');
  }
  return (
    <div className="walls" role="group" aria-label={label} style={{ '--wide': x1 - x0, '--deep': y1 - y0 } as CSSProperties}>
      <svg viewBox={[x0, y0, x1 - x0, y1 - y0].join(' ')} aria-hidden="true">
        <path className="free" d={free.map(outline).join('')} />
        <path className="taken" d={seats.map(outline).join('')} />
        <path className="wall" d={lines.wall} />
        <path className="glass" d={lines.glass} />
      </svg>
      {SIDES.map((side, i) => (
        <button key={side} type="button" className={side} disabled={!lengths[side]} aria-pressed={chosen.includes(side)} onClick={() => onChoose(side)}
          aria-label={[say('majlis.wall', { n: i + 1 }), ...lengths[side] ? [metres(lengths[side], lang)] : []].join(lang === 'ar' ? '، ' : ', ')} />
      ))}
    </div>
  );
}

function line({ a, b, length }: WallFace, [from, to]: [number, number]): string {
  const point = (s: number): string => [0, 1].map(k => a[k] + ((b[k] - a[k]) * s) / length).join(' ');
  return `M${point(from)}L${point(to)}`;
}

function outline(item: FurnitureItem): string {
  const [x0, y0, x1, y1] = footprint(item, 'floor');
  return `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
}
