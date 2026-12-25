// The shapes of the signs on the plan: tapes, their labels, open doors, and what is too much of a size. No React, so that Node can test it.
import { doorLeaves, leafDirection } from '../../geometry/doors.ts';
import type { CheckResult } from '../../plan/checks.ts';
import type { Door } from '../../plan/home.ts';
import { edgesOf, runsAlongX } from '../../plan/outline.ts';
import { freeSize, heldBy } from '../../plan/typed.ts';
import type { Plan, PlanCheck, Point, Rect } from '../../plan/types.ts';
import type { Studio } from '../../scene/studio.ts';
import type { FlatView } from '../flat.ts';
import type { Corner, Place } from './places.ts';

/** How large the signs are, in pixels. */
export interface Look {
  /** The yellow line around a room, and the width of a tape. */
  line: number;
  tape: number;
  /** From a wall to the middle of its tape: above and below a room, on both sides of it, and inside. */
  above: number;
  beside: number;
  inside: number;
  /** The same for a rectangle in the hand: beside the corner that moves, and below it. */
  held: Point;
  /** Heights of letters: on a label, the name of a room, the area below it. */
  letters: number;
  name: number;
  area: number;
  handle: Point;
}
/** On a computer, on a phone, where the home is small, and in a low window: there the bar is so near that the tape above a room moves closer to it. */
export const LARGE: Look = { line: 3.5, tape: 20, above: 38, beside: 38, inside: 21, held: [32, 32], letters: 17, name: 21, area: 15.5, handle: [30, 10.8] };
export const SMALL: Look = { line: 2.5, tape: 11, above: 25, beside: 29, inside: 13, held: [18, 25], letters: 12.5, name: 14.5, area: 12, handle: [26, 9.36] };
export const LOW: Look = { ...SMALL, above: 18 };

/** `small`: the width of a phone that is held upright. One that is held sideways is not higher than 480 pixels. */
export const lookOf = (small: boolean, height: number): Look => (height <= (small ? 760 : 480) ? LOW : small ? SMALL : LARGE);

/** Where the plan lies in the window. Null while the camera is still on its way to the view from above. */
export function fromAbove(studio: Pick<Studio, 'mode' | 'screenOf'>): FlatView | null {
  const [origin, right, below] = ([[0, 0], [1000, 0], [0, 1000]] as Point[]).map(at => studio.screenOf(at));
  if (studio.mode !== 'plan' || !origin || !right || !below) return null;
  const isLevel = Math.abs(right[1] - origin[1]) < 0.5 && Math.abs(below[0] - origin[0]) < 0.5 && Math.abs(right[0] - origin[0] - (below[1] - origin[1])) < 0.5;
  return isLevel ? { left: origin[0], top: origin[1], scale: (right[0] - origin[0]) / 1000 } : null;
}

export const onView = ([x, y]: readonly [number, number], { left, top, scale }: FlatView): Point => [left + x * scale, top + y * scale];

/** The corners of a room, in pixels, and so many pixels further inside. */
export function insetOf(corners: Point[], view: FlatView, by: number): Point[] {
  const edges = edgesOf(corners);
  // seen along a side the room lies on the right
  return edges.map(({ a, dx, dy }, i) => { const before = edges.at(i - 1)!, [x, y] = onView(a, view); return [x - by * (dy + before.dy), y + by * (dx + before.dx)]; });
}

/** Marks nearer to each other than this many pixels are a grey surface. */
const CLOSEST = 5;

/** The marks of a tape that lies from left to right around y = 0, as two paths: thin ones every 10 and 50 cm, thick ones at every metre. */
export function marksOf(cm: number, scale: number, width: number): { thin: string; thick: string } {
  const line = (at: number, part: number): string => `M${round(at * scale)} ${width / 2}v-${round(width * part)}`;
  const every = (step: number, part: number, but: number): string => (step * scale < CLOSEST ? '' : range(step, cm, step).filter(at => at % but).map(at => line(at, part)).join(''));
  return { thin: every(10, 0.22, 50) + every(50, 0.4, 100), thick: range(100, cm, 100).map(at => line(at, 0.62)).join('') };
}
const range = (from: number, to: number, step: number): number[] => Array.from({ length: Math.max(0, Math.ceil((to - from) / step)) }, (_, i) => from + i * step);
const round = (px: number): number => Math.round(px * 100) / 100;

/** Widths of letters, in parts of their height: of signs that cannot be seen, from the narrowest letters to the widest ones, and of all others. */
const WIDTHS = [[/[\u2066-\u2069]/, 0], [/[اأإآ]/, 0.25], [/[ .,:;'’iljI|لنبتثيىئرز]/, 0.3], [/[rtf]/, 0.4], [/[وؤعغفقةهكء]/, 0.48], [/[سشطظ]/, 0.8], [/[mwMWصض]/, 0.9]] as const, USUAL = 0.57;
/** At the end of a word these letters are that much wider. */
const LAST = /[لنبتثيىئفقكسشصض](?!\p{L})/gu, WIDER = 0.45;

/** About how wide a text is, in heights of its letters. Good enough to keep labels apart without asking the browser. */
export const wide = (text: string): number => Array.from(text).reduce((sum, letter) => sum + (WIDTHS.find(([letters]) => letters.test(letter))?.[1] ?? USUAL), (text.match(LAST)?.length ?? 0) * WIDER);

/** Beside a corner that points inwards the tapes of both sides would cross outside, so they lie in the room. */
export function isInward(corners: Point[], side: number): boolean {
  const edges = edgesOf(corners), turn = (i: number): number => { const p = edges[(i + edges.length) % edges.length], q = edges[(i + 1) % edges.length]; return p.dx * q.dy - p.dy * q.dx; };
  return turn(side - 1) < 0 || turn(side) < 0;
}

/** A typed size that does not fit: `by` centimetres of it are too much. */
export interface TooLong { room: string; side: number; cm: number; by: number }

/** The part that is too much, at the wall that would have moved: the right or the lower one, or the other one when a typed size holds that. */
export function tooMuch(plan: Plan, { room, side, cm, by }: TooLong): Rect {
  const { corners } = plan.rooms.find(r => r.id === room)!, edges = edgesOf(corners), n = edges.length, edge = edges[side], more = cm - edge.length;
  const ends = [{ wall: (side + 1) % n, move: more }, { wall: (side + n - 1) % n, move: -more }];
  if (edge.dx + edge.dy < 0) { ends.reverse(); for (const end of ends) end.move = -end.move; }
  // rooms behind it move along, so only another typed size of this room can hold one of the two walls
  const alone: Plan = { ...plan, rooms: freeSize(plan, room, side).plan.rooms.filter(r => r.id === room) }, { wall, move } = ends.find(end => !heldBy(alone, room, end.wall).length) ?? ends[0];
  const { line, lo, hi } = edges[wall], to = line + move, strip = move > 0 ? [to - by, to] : [to, to + by];
  return runsAlongX(edges[wall].side) ? [lo, strip[0], hi, strip[1]] : [strip[0], lo, strip[1], hi];
}

/** The tape of one side, in pixels: its middle line, from left to right or from top to bottom, and where its wall is across that. */
export interface SideTape { side: number; cm: number; from: Point; to: Point; wall: number }

/** A rectangle has a tape above it and one on its left. A room with more corners has one along every side. */
export function tapesOf(corners: Point[], view: FlatView, look: Look): SideTape[] {
  const edges = edgesOf(corners), shown = edges.length === 4 ? edges.filter(e => e.side === 'north' || e.side === 'west') : edges;
  return shown.map(e => {
    const alongX = runsAlongX(e.side), out = e.side === 'south' || e.side === 'east' ? 1 : -1, away = out * (isInward(corners, e.index) ? -look.inside : alongX ? look.above : look.beside);
    const at = (s: number): Point => { const [x, y] = onView(alongX ? [s, e.line] : [e.line, s], view); return alongX ? [x, y + away] : [x + away, y]; };
    return { side: e.index, cm: e.length, from: at(e.lo), to: at(e.hi), wall: onView([e.line, e.line], view)[alongX ? 1 : 0] };
  });
}

/** The side whose tape or label is at this point of the window. `reach`: pixels beside it that still count. */
export function sideAt(tapes: readonly SideTape[], [x, y]: Point, look: Look, reach: number): number | null {
  const away = (tape: SideTape): number => {
    const { from, to } = tape, ends = Math.max(from[0] - x, x - to[0], from[1] - y, y - to[1], 0), across = from[1] === to[1] ? Math.abs(y - from[1]) : Math.abs(x - from[0]);
    const label = labelOf(tape, '0.00 m', look), onLabel = Math.abs(x - label.x) <= label.w / 2 + reach && Math.abs(y - label.y) <= label.h / 2 + reach;
    return ends <= reach && across <= look.tape / 2 + reach ? across : onLabel ? look.tape : Infinity;
  };
  const [near] = tapes.map(t => ({ side: t.side, away: away(t) })).sort((p, q) => p.away - q.away);
  return near && near.away < Infinity ? near.side : null;
}

/** A label, around its middle. */
export interface Label { text: string; x: number; y: number; w: number; h: number }
export const labelAt = (text: string, x: number, y: number, letters: number): Label => ({ text, x, y, w: (wide(text) + 1) * letters, h: 1.62 * letters });

/** The same label where no panel covers it. */
export function within<T extends Label>(label: T, [left, top, right, bottom]: Rect): T {
  const [x, y] = [label.w / 2 + 4, label.h / 2 + 4];
  return { ...label, x: Math.min(Math.max(label.x, left + x), right - x), y: Math.min(Math.max(label.y, top + y), bottom - y) };
}

/** Between two labels. */
const AIR = 2;

/** Labels that would lie on another one are moved on by `step`, once or twice. If that does not help, they are left out. The first ones in the list stay where they are. */
export function apart<T extends Label>(labels: readonly T[], [dx, dy]: Point = [0, 0]): T[] {
  return labels.reduce<T[]>((kept, label) => {
    const places = [0, 1, 2].map(i => ({ ...label, x: label.x + i * dx, y: label.y + i * dy }));
    const free = places.find(l => !kept.some(k => Math.abs(k.x - l.x) < (k.w + l.w) / 2 + AIR && Math.abs(k.y - l.y) < (k.h + l.h) / 2 + AIR));
    return free ? [...kept, free] : kept;
  }, []);
}

/** The flag of a size that does not fit: above its place, but below it on a phone, because there the name of the room is above. Beside a tape
 *  that runs down (`down`). Where a panel would cover it, it hangs on the other side, and always between the panels (`free`). */
export function flagAt(text: string, [x, y]: Point, look: Look, free: Rect, down = false): Label {
  const tag = labelAt(text, x, y, look.letters), side = !down && look !== LARGE ? 1 : -1, away = down ? look.tape / 2 + 10 + tag.w / 2 : look.letters * 2.8, axis = down ? 'x' : 'y';
  const places = [side, -side].map((way): Label => ({ ...tag, [axis]: tag[axis] + way * away }));
  return within(places.find(p => within(p, free)[axis] === p[axis]) ?? places[0], free);
}

/** The two tapes of a rectangle in the hand: beside the corner that moves, and never under a panel. */
export function tapesInHand([x0, y0, x1, y1]: Rect, corner: Point, view: FlatView, look: Look, [left, top, right, bottom]: Rect): SideTape[] {
  const [from, to, held] = ([[x0, y0], [x1, y1], corner] as const).map(at => onView(at, view)), [beside, below] = look.held, air = look.tape / 2 + 4;
  const x = corner[0] === x1 ? Math.min(to[0] + beside, right - air) : Math.max(from[0] - beside, left + air), y = corner[1] === y1 ? Math.min(to[1] + below, bottom - air) : Math.max(from[1] - below, top + air);
  return [
    { side: 0, cm: x1 - x0, from: [from[0], y], to: [to[0], y], wall: held[1] },
    { side: 1, cm: y1 - y0, from: [x, from[1]], to: [x, to[1]], wall: held[0] },
  ];
}

/** Around the corner that a finger holds. */
export const RING = 24;

/** The size of a rectangle stands above the finger, where the hand does not cover it. Where the bar or the small window (`hole`) would hide it, it stands beside the finger. */
export function aboveFinger(text: string, [x, y]: Point, [atX, atY]: Point, [left, top, right]: Rect, hole: Rect | null): Label {
  const label = labelAt(text, x, y - RING - 2, 16), air = 8, least = left + air + label.w / 2, most = right - air - label.w / 2;
  const above = { ...label, x: Math.min(Math.max(x, least), most) }, [x0, y0, x1, y1] = [above.x - label.w / 2 - air, above.y - label.h / 2 - air, above.x + label.w / 2 + air, above.y + label.h / 2 + air];
  if (y0 >= top && (!hole || x1 <= hole[0] || x0 >= hole[2] || y1 <= hole[1] || y0 >= hole[3])) return above;
  const away = RING + air + label.w / 2;
  return { ...label, x: atX - away > least ? atX - away : atX + away, y: Math.max(atY, top + air + label.h) };
}

/** In the middle of its tape. Beside a wall that runs down it would cover the handle of that wall, so it moves away as far as it has to. */
function labelOf({ from, to, wall }: SideTape, text: string, { letters, handle }: Look): Label {
  const label = labelAt(text, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, letters), away = from[0] - wall;
  return from[1] === to[1] ? label : { ...label, x: wall + Math.sign(away) * Math.max(Math.abs(away), handle[1] / 2 + 3 + label.w / 2) };
}

/** The labels of the tapes. `first`: the side whose label stays when two of them would lie on each other. After it the longer ones count.
 *  Beside the left wall of a home there may be too little room for the whole label on a narrow phone. Then its `short` text stands there. */
export function labelsOf(tapes: readonly SideTape[], look: Look, text: (cm: number, short: boolean) => string, first?: number): (Label & { side: number })[] {
  const sorted = [...tapes].sort((p, q) => Number(q.side === first) - Number(p.side === first) || q.cm - p.cm);
  return apart(sorted.map(tape => {
    const label = labelOf(tape, text(tape.cm, false), look), isCut = label.x < label.w / 2;
    return { ...(isCut ? labelOf(tape, text(tape.cm, true), look) : label), side: tape.side };
  }));
}

/** How far an opening is from the corner: a tape in the room along the wall, in pixels, and its label beside it. Null: it stands in the corner. */
export function gapOf({ axis, face, into, lo, hi, s0, s1 }: Place, corner: Corner, view: FlatView, look: Look, text: (cm: number) => string): { from: Point; to: Point; label: Label } | null {
  const [start, end] = corner === 'lo' ? [lo, s0] : [s1, hi], away = into * (look.tape / 2 + 8), beside = into * (look.tape / 2 + 5);
  if (end <= start) return null;
  const [from, to] = [start, end].map((s): Point => { const [x, y] = onView(axis === 0 ? [s, face] : [face, s], view); return axis === 0 ? [x, y + away] : [x + away, y]; });
  const label = labelAt(text(end - start), (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, look.letters);
  return { from, to, label: axis === 0 ? { ...label, y: label.y + beside + (into * label.h) / 2 } : { ...label, x: label.x + beside + (into * label.w) / 2 } };
}

/** The way of a door leaf, in pixels: the quarter of a circle, the same as a surface, and the box around it. */
export interface Swing { arc: string; surface: string; around: Rect }
export function swingsOf(door: Door, view: FlatView): Swing[] {
  return doorLeaves(door).map(leaf => {
    const { along, into, width } = leaf, open = leafDirection(leaf, 1), at = ([dx, dy]: readonly number[]): Point => onView([(leaf.hinge[0] + dx * width) * 100, (leaf.hinge[1] + dy * width) * 100], view);
    const hinge = at([0, 0]), shut = at(along), opened = at(open), r = round(width * 100 * view.scale), turn = along[0] * into[1] - along[1] * into[0] > 0 ? 1 : 0;
    const arc = `${shut.map(round).join(' ')}A${r} ${r} 0 0 ${turn} ${opened.map(round).join(' ')}`, corner = at([along[0] + into[0], along[1] + into[1]]);
    return { arc: `M${arc}`, surface: `M${hinge.map(round).join(' ')}L${arc}z`, around: [Math.min(hinge[0], corner[0]), Math.min(hinge[1], corner[1]), Math.max(hinge[0], corner[0]), Math.max(hinge[1], corner[1])] };
  });
}

/** Where a sliding door goes when it opens: an arrow beside it along the wall, to the end where the door stays. Null for all other doors. */
export function slideOf({ kind, axis, faceA, faceB, s0, s1, hinge, swingTo }: Door, view: FlatView): string | null {
  if (kind !== 'slide') return null;
  const face = swingTo > 0 ? faceB : faceA, [start, end] = hinge === 's0' ? [s1, s0] : [s0, s1], way = Math.sign(end - start);
  /** So many pixels back from an end, and to the side. */
  const at = (s: number, back: number, aside: number): string => {
    const [x, y] = onView(axis === 'x' ? [s * 100, face * 100] : [face * 100, s * 100], view), along = -way * back, out = swingTo * 12 + aside;
    return (axis === 'x' ? [x + along, y + out] : [x + out, y + along]).map(round).join(' ');
  };
  return `M${at(start, 0, 0)}L${at(end, 0, 0)}M${at(end, 6, -5)}L${at(end, 0, 0)}L${at(end, 6, 5)}`;
}

/** What is missing or too much, in pixels: a red strip, and the flag on a stick that stands in the middle of it. */
export interface Red { strip: Rect; at: Point; flag: Label }
export function redAt(strip: Rect, text: string, look: Look, free: Rect, down = false): Red {
  const at: Point = [(strip[0] + strip[2]) / 2, (strip[1] + strip[3]) / 2];
  return { strip, at, flag: flagAt(text, at, look, free, down) };
}

/** A long size on the plan, in pixels: its tape, from left to right or from top to bottom, and everything beside it. */
export interface LongSigns { from: Point; to: Point; labels: (Label & { isTyped: boolean })[]; red: Red | null }
type Ends = Pick<PlanCheck, 'from' | 'to'>;

function ends({ from, to }: Ends, view: FlatView): Ends {
  const [p, q] = [onView(from, view), onView(to, view)];
  return { from: [Math.min(p[0], q[0]), Math.min(p[1], q[1])], to: [Math.max(p[0], q[0]), Math.max(p[1], q[1])] };
}

/** With one label, on the tape. */
export function wholeTape(tape: Ends, text: string, isTyped: boolean, view: FlatView, look: Look): LongSigns {
  const { from, to } = ends(tape, view);
  return { from, to, labels: [{ ...labelAt(text, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, look.letters), isTyped }], red: null };
}

/** With a label beside the tape for every part on its way, and in red what is missing or too much at its end. */
export function partsOfTape(tape: Ends, { parts, state, off }: CheckResult, view: FlatView, look: Look, free: Rect, text: (cm: number, of: 'room' | 'wall' | 'rest') => string): LongSigns {
  const { from, to } = tape, axis = from[1] === to[1] ? 0 : 1, way = to[axis] < from[axis] ? -1 : 1, start = onView(from, view), line = start[1 - axis];
  let end = start[axis];
  const labels = parts.map(({ kind, cm, mark }) => {
    const middle = end + (way * cm * view.scale) / 2, label = labelAt(text(cm, kind), middle, middle, look.letters), beside = line + (look.tape + look.letters) / 2;
    end += way * cm * view.scale;
    return { ...label, ...(axis === 0 ? { y: beside + label.h / 2 } : { x: beside + label.w / 2 }), isTyped: mark === 'typed', kind };
  });
  // the sizes of rooms are more important than how thick a wall is, so they keep their places
  const step: Point = axis === 0 ? [0, look.letters * 1.84] : [look.letters * 4.6, 0], kept = apart(labels.sort((p, q) => Number(p.kind === 'wall') - Number(q.kind === 'wall')), step);
  const rest = end + way * off * view.scale, half = look.tape / 2 + 3, [low, high] = [Math.min(end, rest), Math.max(end, rest)], agrees = state === 'same' || state === 'near';
  const strip: Rect = axis === 0 ? [low, line - half, high, line + half] : [line - half, low, line + half, high];
  if (agrees) return { ...ends(tape, view), labels: kept, red: null };
  const red = redAt(strip, text(Math.abs(off), 'rest'), look, free, axis === 1), [flag = red.flag] = apart<Label>([...kept, red.flag], step).slice(kept.length);
  return { ...ends(tape, view), labels: kept, red: { ...red, flag: within(flag, free) } };
}
