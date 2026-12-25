// What is drawn on the plan: names, tapes, handles, the way of a door. All of it in pixels of the window, so that it is sharp and can be
// read in every size. It only shows things. What a mouse or a finger does with them is in hand.ts, and whoever does not see the plan
// finds everything on the sheets.
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { checkResult } from '../../plan/checks.ts';
import { homeOf } from '../../plan/derive.ts';
import type { Door, Window } from '../../plan/home.ts';
import { edgesOf } from '../../plan/outline.ts';
import type { PlanRoom, Point, Rect } from '../../plan/types.ts';
import { roomName } from '../../plan/words.ts';
import type { Studio } from '../../scene/studio.ts';
import { sizeField, sizeText, squareMetres } from '../../units.ts';
import type { FlatView } from '../flat.ts';
import { smallUnit, useHome, usePage } from '../state.ts';
import { useLang } from '../ui.tsx';
import { desk, useDesk, useSelectedId } from './desk.ts';
import { betweenPanels } from './edge.ts';
import { nameIn } from './names.ts';
import { FIRST_ROOM, nearCorner, placeOn, withOpening, type OpeningKind, type Place } from './places.ts';
import { hasHandle } from './pull.ts';
import { LARGE, RING, aboveFinger, fromAbove, gapOf, insetOf, labelsOf, lookOf, marksOf, onView, partsOfTape, redAt, slideOf, swingsOf, tapesInHand, tapesOf, tooMuch, wholeTape, within, type Label, type LongSigns, type Look, type Red, type SideTape } from './shapes.ts';

/** Where the plan lies in the window, in every picture anew. */
export function usePlanView(studio: Studio): FlatView | null {
  const latest = useRef<FlatView | null>(null);
  return useSyncExternalStore(useCallback(changed => studio.onDrawn(changed), [studio]), () => {
    const now = fromAbove(studio), before = latest.current;
    // the same object as long as nothing has moved, so that nothing is drawn again
    if (!now || !before || Math.abs(now.left - before.left) + Math.abs(now.top - before.top) + 1000 * Math.abs(now.scale - before.scale) > 0.01) latest.current = now;
    return latest.current;
  });
}

/** What every sign has to know. `live`: below it is the 3D picture. The flat drawing already has door leaves, and a line around what is selected. */
interface On { view: FlatView; look: Look; live: boolean }

/** Rooms with fewer square metres have smaller names. */
const SMALL_ROOM = 12;

export function Overlay({ view, live }: { view: FlatView; live: boolean }) {
  const small = usePage(s => s.small), look = lookOf(small, window.innerHeight), on: On = { view, look, live };
  useLayoutEffect(() => { desk.setState({ view, look }); }, [view, look]);
  useLayoutEffect(() => () => { desk.setState({ view: null }); }, []);
  const plan = useHome(s => s.plan), home = useHome(s => s.home), id = useSelectedId();
  const drawn = useDesk(d => d.drawn), spot = useDesk(d => d.spot), pulledFrom = useDesk(d => d.pulledFrom), hole = useDesk(d => d.hole), clip = useId();
  const room = plan.rooms.find(r => r.id === id), opening = home.doors.find(d => d.id === id) ?? home.windows.find(w => w.id === id);
  const swings = home.doors.map(door => ({ door, ways: swingsOf(door, view) })), sides = useSideTapes(on, room), gap = useGap(on, opening ? placeOn(plan, opening.id) : null), excess = useExcess(on, room), longs = useLongSigns(on, id);
  // the names of the rooms give way to open doors, and to all of these
  const signs: Rect[] = [
    ...[...sides.tapes, ...(gap ? [gap] : []), ...longs].map(t => boxOf(t, look)),
    ...[...sides.labels, ...(gap ? [gap.label] : []), ...longs.flatMap(l => l.labels), ...[excess, ...longs.map(l => l.red)].flatMap(red => red?.flag ?? [])].map(aroundLabel),
  ];
  return (
    <>
      {hole && <clipPath id={clip}><path clipRule="evenodd" d={`M0 0H9999V9999H0zM${hole[0]} ${hole[1]}H${hole[2]}V${hole[3]}H${hole[0]}z`} /></clipPath>}
      <g clipPath={hole ? `url(#${clip})` : undefined}>
        {!plan.rooms.length && !drawn && <FirstPlace view={view} />}
        {live && swings.filter(s => s.door.id !== id).flatMap(s => s.ways.map(way => <path key={way.arc} className="door-way" strokeWidth={look === LARGE ? 1.5 : 1.1} strokeDasharray={look === LARGE ? '4.5 3.6' : '3.3 2.6'} d={way.arc} />))}
        <Names on={on} doors={swings.flatMap(s => s.ways.map(w => w.around))} signs={signs} />
        {pulledFrom && plan.rooms.filter(r => r.id !== id).map(r => <ChangedSides key={r.id} on={on} room={r} before={pulledFrom.rooms.find(b => b.id === r.id)} />)}
        {room && <RoomSigns on={on} room={room} sides={sides} />}
        {excess && <InRed look={look} red={excess} className="too-much" />}
        {opening && <OpeningSigns on={on} opening={opening} gap={gap} />}
        {spot && <Promised on={on} />}
        {longs.map(long => <LongSize key={long.id} on={on} {...long} />)}
        {drawn && <Drawn on={on} />}
      </g>
    </>
  );
}

// --- the parts -----------------------------------------------------------------------------------------------------------

/** A yellow tape from left to right or from top to bottom. */
function Tape({ on: { view, look }, from, to, pale }: { on: On; from: Point; to: Point; pale?: boolean }) {
  const long = to[0] - from[0] + (to[1] - from[1]), half = look.tape / 2, { thin, thick } = marksOf(long / view.scale, view.scale, look.tape);
  return (
    <g className={pale ? 'tape pale' : 'tape'} transform={`translate(${from.join(' ')})${from[1] === to[1] ? '' : ' rotate(90)'}`}>
      <rect y={-half} width={long} height={look.tape} />
      <path strokeWidth="1" d={thin} /><path strokeWidth="1.6" d={thick} /><path strokeWidth="3" d={`M1.5 ${-half}v${look.tape}M${long - 1.5} ${-half}v${look.tape}`} />
    </g>
  );
}

/** A size on a label. typed: a full line. guess: nobody has measured it, or it was only drawn. wrong: so much is too much or missing. */
function Tag({ label: { text, x, y, w, h }, kind = 'typed' }: { label: Label; kind?: 'typed' | 'guess' | 'wrong' }) {
  const lang = useLang(), letters = h / 1.62;
  return (
    <g className={`tag ${kind}`}>
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx="2" />
      <text x={x} y={y + letters * 0.35} fontSize={letters} direction={lang === 'ar' ? 'rtl' : undefined}>{text}</text>
    </g>
  );
}

const Handle = ({ look, at: [x, y], alongX }: { look: Look; at: Point; alongX: boolean }) => {
  const [w, h] = alongX ? look.handle : [look.handle[1], look.handle[0]];
  return <rect className="handle" x={x - w / 2} y={y - h / 2} width={w} height={h} rx={look.handle[1] / 2} />;
};

const InRed = ({ look, red: { strip: [x0, y0, x1, y1], at: [x, y], flag }, className }: { look: Look; red: Red; className: string }) => (
  <>
    <rect className={className} x={x0} y={y0} width={x1 - x0} height={y1 - y0} />
    <path className="stick" d={`M${x} ${y}L${flag.x} ${flag.y}`} /><circle className="dot" cx={x} cy={y} r={look.letters * 0.22} />
    <Tag label={flag} kind="wrong" />
  </>
);

const rectOn = ([x0, y0, x1, y1]: Rect, view: FlatView): { x: number; y: number; width: number; height: number } => {
  const [x, y] = onView([x0, y0], view);
  return { x, y, width: (x1 - x0) * view.scale, height: (y1 - y0) * view.scale };
};
/** What a tape and a label cover, for the names that have to stand beside them. */
const aroundLabel = ({ x, y, w, h }: Label): Rect => [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
const boxOf = ({ from, to }: Pick<SideTape, 'from' | 'to'>, { tape }: Look): Rect => [from[0] - tape / 2, from[1] - tape / 2, to[0] + tape / 2, to[1] + tape / 2];

// --- rooms ----------------------------------------------------------------------------------------------------------------

const FirstPlace = ({ view }: { view: FlatView }) => <rect className="first-place" {...rectOn(FIRST_ROOM, view)} />;

function Names({ on: { view, look }, doors, signs }: { on: On; doors: readonly Rect[]; signs: readonly Rect[] }) {
  const lang = useLang(), plan = useHome(s => s.plan), home = useHome(s => s.home);
  return home.rooms.map(room => {
    const name = roomName(plan, room.id, lang), area = squareMetres(room.area, lang), [x0, y0, x1, y1] = room.labelRect.map(m => m * 100);
    const at = nameIn([...onView([x0, y0], view), ...onView([x1, y1], view)], name, area, { name: look.name * (room.area < SMALL_ROOM ? 0.88 : 1), area: look.area }, doors, signs);
    if (!at) return null;
    return (
      <g key={room.id} transform={`translate(${at.x} ${at.y})${at.turned ? ' rotate(-90)' : ''}`}>
        <text y={at.size * (at.area ? -0.35 : 0.35)} fontSize={at.size}>{name}</text>
        {at.area && <text className="soft" y={at.size * 0.9} fontSize={look.area} direction={lang === 'ar' ? 'rtl' : undefined}>{area}</text>}
      </g>
    );
  });
}

interface Sides { tapes: readonly SideTape[]; labels: readonly (Label & { side: number })[] }
/** The tapes along the sides of a room. The label of the side that was chosen counts more than the other ones. */
function useSideTapes({ view, look }: On, room: PlanRoom | undefined): Sides {
  const lang = useLang(), unit = usePage(s => s.settings.units), side = useDesk(d => d.side) ?? 0, tapes = room ? tapesOf(room.corners, view, look) : [];
  return { tapes, labels: labelsOf(tapes, look, (cm, short) => (short ? sizeField(cm, unit) : sizeText(cm, unit, lang)), room && room.corners.length > 4 ? side : undefined) };
}

const SideTapes = ({ on, tapes, labels }: Sides & { on: On }) => <>{tapes.map(t => <Tape key={t.side} on={on} from={t.from} to={t.to} />)}{labels.map(l => <Tag key={l.side} label={l} />)}</>;

function RoomSigns({ on, room: { corners }, sides }: { on: On; room: PlanRoom; sides: Sides }) {
  const { view, look, live } = on, edges = edgesOf(corners), hasCorner = edges.length > 4, chosen = useDesk(d => d.side) ?? 0, stays = useDesk(d => d.stays);
  const wall = (side: number): string => `M${onView(edges[side].a, view)}L${onView(edges[side].b, view)}`;
  return (
    <>
      {live && <polygon className="around" strokeWidth={look.line} points={insetOf(corners, view, look.line / 2).join(' ')} />}
      {hasCorner && <path className="held-wall" strokeWidth={look.line * 2.5} d={wall(chosen)} />}
      {stays !== null && <path className="held-wall" strokeWidth={look.line * 2.5} d={wall(stays)} />}
      <SideTapes on={on} {...sides} />
      {edges.filter(e => hasHandle(e.length, 1 / view.scale)).map(e => <Handle key={e.index} look={look} at={onView([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], view)} alongX={e.dy === 0} />)}
    </>
  );
}

/** Another room that becomes smaller or larger while a wall is pulled: only the sizes that change. */
function ChangedSides({ on, room, before }: { on: On; room: PlanRoom; before?: PlanRoom }) {
  const old = before?.corners.length === room.corners.length ? edgesOf(before.corners) : null, { tapes, labels } = useSideTapes(on, room), hasChanged = ({ side }: { side: number }): boolean => !!old && old[side].length !== edgesOf(room.corners)[side].length;
  return <SideTapes on={on} tapes={tapes.filter(hasChanged)} labels={labels.filter(hasChanged)} />;
}

/** The part of a typed size that runs into another room. */
function useExcess({ view, look }: On, room: PlanRoom | undefined): Red | null {
  const lang = useLang(), plan = useHome(s => s.plan), tooLong = useDesk(d => d.tooLong);
  if (!room || tooLong?.room !== room.id || tooLong.plan !== plan) return null;
  const [x0, y0, x1, y1] = tooMuch(plan, tooLong);
  return redAt([...onView([x0, y0], view), ...onView([x1, y1], view)], sizeText(tooLong.by, 'cm', lang), look, betweenPanels());
}

/** The rectangle in the hand. On another room it is red, and as long as it is too small for a room its line is broken. */
function Drawn({ on }: { on: On }) {
  const { view, look } = on, lang = useLang(), unit = usePage(s => s.settings.units), hole = useDesk(d => d.hole), { rect, corner, touch, free, small, held } = useDesk(d => d.drawn)!;
  const place = rectOn(rect, view), finger = onView(corner, view), between = betweenPanels(), tapes = tapesInHand(rect, corner, view, look, between);
  const labels = touch && look !== LARGE ? [] : labelsOf(tapes, look, cm => sizeText(cm, unit, lang)).map(l => within(l, between));
  const both = `${sizeField(tapes[0].cm, unit)} × ${sizeText(tapes[1].cm, unit, lang)}`, top: Point = [place.x + place.width / 2, Math.min(place.y, finger[1] - RING)];
  return (
    <>
      <rect className={`drawn${free ? '' : ' wrong'}${small ? ' small' : ''}`} strokeWidth={look.line} {...place} />
      <SideTapes on={on} tapes={tapes} labels={labels} />
      {touch && held && <><circle className="ring" cx={finger[0]} cy={finger[1]} r={RING} /><Tag label={aboveFinger(both, top, finger, between, hole)} /></>}
    </>
  );
}

// --- doors, windows and openings -------------------------------------------------------------------------------------------

/** Yellow in its wall, with its way, a handle to slide it, and the tape from the corner that it is measured from. */
function OpeningSigns({ on, opening, gap, pale }: { on: On; opening: Door | Window; gap: ReturnType<typeof gapOf>; pale?: boolean }) {
  const { view, look } = on, { axis, faceA, faceB, s0, s1 } = opening, isDoor = 'kind' in opening, alongX = axis === 'x', out = 3;
  const { x, y, width, height } = rectOn((alongX ? [s0, faceA, s1, faceB] : [faceA, s0, faceB, s1]).map(m => m * 100) as Rect, view);
  const swings = isDoor ? swingsOf(opening, view) : [], slide = isDoor && slideOf(opening, view), handle: Look = look === LARGE ? look : { ...look, handle: [22, 7.9] }, middle: Point = [x + width / 2, y + height / 2];
  const ends: Point[] = isDoor && opening.kind !== 'open' ? [] : alongX ? [[x, middle[1]], [x + width, middle[1]]] : [[middle[0], y], [middle[0], y + height]];
  return (
    <g className={pale ? 'pale' : undefined}>
      {swings.map(s => <path key={s.arc} className="swing" d={s.surface} />)}
      {[...swings.map(s => s.arc), ...(slide ? [slide] : [])].map(way => <path key={way} className="door-way full" strokeWidth={look === LARGE ? 2 : 1.4} d={way} />)}
      <rect className="gap" {...(alongX ? { x, y: y - out, width, height: height + 2 * out } : { x: x - out, y, width: width + 2 * out, height })} />
      {gap && <><Tape on={on} from={gap.from} to={gap.to} /><Tag label={gap.label} /></>}
      {!pale && ends.map(([cx, cy]) => <circle key={`${cx} ${cy}`} className="handle" cx={cx} cy={cy} r={handle.handle[1] * 0.6} />)}
      {!pale && <Handle look={handle} at={middle} alongX={alongX} />}
    </g>
  );
}

/** The tape from the corner to an opening. */
function useGap({ view, look }: On, place: Place | null): ReturnType<typeof gapOf> {
  const lang = useLang(), unit = usePage(smallUnit), corner = useDesk(d => d.corner);
  return place && gapOf(place, corner ?? nearCorner(place), view, look, cm => sizeText(cm, unit, lang));
}

/** What a click would build here, with its distance from the corner. */
function Promised({ on }: { on: On }) {
  const plan = useHome(s => s.plan), tool = useDesk(d => d.tool), spot = useDesk(d => d.spot)!;
  const [opening, place] = useMemo(() => {
    const { plan: next, id = '' } = withOpening(plan, tool as OpeningKind, spot), home = homeOf(next);
    return [home.doorsById.get(id) ?? home.windowsById.get(id), placeOn(next, id)] as const;
  }, [plan, tool, spot]), gap = useGap(on, place);
  return opening ? <OpeningSigns on={on} opening={opening} gap={gap} pale /> : null;
}

// --- long sizes -------------------------------------------------------------------------------------------------------------

/** What the tool "Check" shows: the tape that is just being pulled, the long size that is selected with all its parts, or else all of them. */
function useLongSigns({ view, look }: On, id: string | null): (LongSigns & { id: string; pale?: boolean })[] {
  const lang = useLang(), units = { room: usePage(s => s.settings.units), wall: usePage(smallUnit), rest: 'cm' } as const, plan = useHome(s => s.plan);
  const tool = useDesk(d => d.tool), tape = useDesk(d => d.tape), typedWalls = useDesk(d => d.typedWalls), text = (cm: number, of: keyof typeof units): string => sizeText(cm, units[of], lang);
  if (tape) return [{ id: 'new', pale: !tape.fits, ...wholeTape(tape, text(Math.abs(tape.to[0] - tape.from[0]) + Math.abs(tape.to[1] - tape.from[1]), 'room'), false, view, look) }];
  if (tool !== 'check') return [];
  const checks = plan.checks ?? [], chosen = checks.find(c => c.id === id), result = chosen && checkResult(plan, chosen.id, typedWalls);
  return result ? [{ id: chosen.id, ...partsOfTape(chosen, result, view, look, betweenPanels(), text) }] : checks.map(c => ({ id: c.id, ...wholeTape(c, text(c.cm, 'room'), true, view, look) }));
}

const LongSize = ({ on, from, to, labels, red, pale }: { on: On; pale?: boolean } & LongSigns) => (
  <>
    <Tape on={on} from={from} to={to} pale={pale} />
    {labels.map(l => <Tag key={`${l.x} ${l.y}`} label={l} kind={l.isTyped ? 'typed' : 'guess'} />)}
    {red && <InRed look={on.look} red={red} className="missing" />}
  </>
);
