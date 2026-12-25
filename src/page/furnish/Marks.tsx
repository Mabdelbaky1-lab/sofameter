// Shows what marks.ts has worked out: the 3D picture draws its tapes and lines by itself. Where there is no 3D they lie on the drawing.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FurnitureItem } from '../../design/types.ts';
import { doorLeaves } from '../../geometry/doors.ts';
import type { PageStudio, XY } from '../../scene/page.ts';
import type { Studio } from '../../scene/studio.ts';
import { fitFlat, outlineOf, type FlatView } from '../flat.ts';
import { useFree } from '../hooks.ts';
import { useHome, usePage } from '../state.ts';
import { Pin, Sign, useLang } from '../ui.tsx';
import { useDesk } from './desk.ts';
import type { FlagSign, Marks as AllMarks } from './marks.ts';
import { troubleWith } from './trouble.ts';

interface MarksProps { marks: AllMarks; ghost: Ghost | null }
/** A new piece that hangs on the pointer, and whether it fits there. */
interface Ghost { item: FurnitureItem; fits: boolean }

/** `studio`: null as long as there is no 3D picture. */
export function Marks({ studio, marks }: { studio: Studio | null; marks: AllMarks }) {
  const lang = useLang(), held = useDesk(d => d.held), home = useHome(s => s.home), design = useHome(s => s.design), item = held && 'item' in held ? held.at : null;
  const ghost = useMemo(() => item && { item, fits: !troubleWith(item, { home, design }, lang) }, [item, home, design, lang]);
  return studio ? <InPicture studio={studio} marks={marks} ghost={ghost} /> : <OnDrawing marks={marks} ghost={ghost} />;
}

/** The class can do more than the contract says: this shows in red the floor that the leaves of a door need. */
const swings = (studio: Studio, doors: readonly string[]): void => { (studio as { setSwings?(doors: readonly string[]): void }).setSwings?.(doors); };

function InPicture({ studio, marks, ghost }: MarksProps & { studio: Studio }) {
  useEffect(() => { studio.setTapes(marks.tapes); studio.setOutlines(marks.outlines); swings(studio, marks.swings); }, [studio, marks]);
  useEffect(() => { studio.setGhost(ghost?.item ?? null, ghost ? !ghost.fits : false); }, [studio, ghost]);
  useEffect(() => () => { studio.setTapes([]); studio.setOutlines([]); swings(studio, []); studio.setGhost(null); }, [studio]);
  return <Flags stage={studio} signs={marks.signs} />;
}

function OnDrawing({ marks, ghost }: MarksProps) {
  const free = useFree(), home = useHome(s => s.home), design = useHome(s => s.design), held = usePage(s => s.held), latest = useRef<FlatView | null>(null);
  // the drawing stands still while something in it is held, so the marks do as well
  if (!held) latest.current = free && fitFlat(home, free);
  const view = latest.current, stage = useMemo(() => view && stageOf(view), [view?.left, view?.top, view?.scale]);
  if (!view || !stage) return null;

  const at = (point: XY): string => stage.screenOf(point).join(), line = (points: readonly XY[]): string => points.map(at).join(' ');
  const outline = ghost && outlineOf({ kind: 'furniture', id: ghost.item.id }, { home, design: { ...design, furniture: [ghost.item] } });
  return (
    <div className="on-drawing">
      <svg className="over" aria-hidden="true">
        {marks.swings.flatMap(id => doorLeaves(home.doorsById.get(id)!)).map(({ hinge, along, into, width }, i) => {
          const end = (way: readonly [number, number]): XY => [(hinge[0] + way[0] * width) * 100, (hinge[1] + way[1] * width) * 100], round = width * 100 * view.scale;
          const clockwise = along[0] * into[1] - along[1] * into[0] > 0 ? 1 : 0;
          return <path key={i} className="blocked" d={`M${at([hinge[0] * 100, hinge[1] * 100])}L${at(end(along))}A${round} ${round} 0 0 ${clockwise} ${at(end(into))}Z`} />;
        })}
        {marks.outlines.map(({ at: [x, y], size: [w, d], angle, tone }, i) => (
          <rect key={i} className={tone === 'wrong' ? 'blocked' : 'strip'} x={-w / 2} y={-d / 2} width={w} height={d} transform={`translate(${at([x, y])}) scale(${view.scale}) rotate(${-angle})`} />
        ))}
        {marks.tapes.map(({ from, to }, i) => {
          const [[x0, y0], [x1, y1]] = [stage.screenOf(from), stage.screenOf(to)], every = 10 * view.scale;
          return <g key={i} strokeWidth={TAPE * view.scale}><path className="tape" d={`M${x0},${y0}L${x1},${y1}`} /><path className="ticks" d={`M${x0},${y0}L${x1},${y1}`} strokeDasharray={`1 ${every - 1}`} /></g>;
        })}
        {outline && <polygon className={ghost.fits ? 'ghost' : 'ghost blocked'} points={line(outline)} />}
      </svg>
      <Flags stage={stage} signs={marks.signs} />
    </div>
  );
}

/** Centimetres: as wide as in the 3D picture. */
const TAPE = 20;

const stageOf = ({ left, top, scale }: FlatView): { screenOf(at: XY): [number, number]; onDrawn: PageStudio['onDrawn'] } =>
  ({ screenOf: ([x, y]) => [left + x * scale, top + y * scale], onDrawn: () => () => undefined });

/** The flags. The card says the same in words, so they are only for the eyes. */
function Flags({ stage, signs }: { stage: Pick<PageStudio, 'screenOf' | 'onDrawn'>; signs: readonly FlagSign[] }) {
  const lower = useLower(stage, signs);
  return <div aria-hidden="true">{signs.map(({ at, height, words, tone }, i) => <Pin key={i} stage={stage} at={at} height={height} below={i === lower}><Sign tone={tone === 'no' ? 'no' : 'size'}>{words}</Sign></Pin>)}</div>;
}

/** Pixels between two places before one of them counts as lower. */
const LOWER = 24;

/** Of two flags the one that stands lower on the screen hangs down, so that neither covers the piece between them. */
function useLower(stage: Pick<PageStudio, 'screenOf' | 'onDrawn'>, signs: readonly FlagSign[]): number {
  const [lower, setLower] = useState(-1);
  useEffect(() => {
    const look = (): void => {
      const [a, b] = signs.map(s => stage.screenOf(s.at, s.height)?.[1]), by = a !== undefined && b !== undefined ? b - a : 0;
      setLower(by > LOWER ? 1 : by < -LOWER ? 0 : -1);
    };
    look();
    return stage.onDrawn(look);
  }, [stage, signs]);
  return lower;
}
