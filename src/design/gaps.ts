// How much room is left beside a piece of furniture.
import type { Door, Home } from '../plan/home.ts';
import { runsAlongX } from '../plan/outline.ts';
import { SIDES, type Side } from '../plan/types.ts';
import { rectsOverlap, type Collider } from '../geometry/collision.ts';
import { TOUCH, boxOf, fixtureBox, tucks, upright, wallsOf } from './place.ts';
import type { FurnitureItem } from './types.ts';

export interface Gap {
  /** The side of the piece it starts at, on the plan. */
  side: Side;
  /** Plan centimetres. The line starts where the way is shortest: in the middle of the side when it is the same everywhere. */
  from: [number, number];
  to: [number, number];
  /** Whole centimetres, rounded down. */
  cm: number;
  /** What stands at the other end. A closed door belongs to the wall. */
  at: { kind: 'wall' | 'item' | 'fixture'; id: string | null };
}

interface Thing { box: Collider; at: Gap['at'] }
/** The corners of a box as one side of the piece sees them: first along that side, then away from it. Centimetres. */
type View = [number, number][];
/** The shortest way to a thing, and the stretch of the side where it is that short. */
interface Way { cm: number; from: number; to: number; at: Gap['at'] }

const WALL: Gap['at'] = { kind: 'wall', id: null };
/** A rug lies under what stands on it, and a curtain gives way. */
const SOFT = ['rug', 'curtain'];
/** Places are whole centimetres. So a piece at a wall may reach into the wall by half of one, and into its neighbour by a whole one. */
const BESIDE = 1;
const NOISE = 1e-6;

/** The free way on all four sides, up to the next wall, fixture or piece at the same height. It is the shortest one over the whole width
 *  of that side, because the real piece touches there first. Rugs, curtains and what hangs above the piece do not count. A piece that is
 *  turned a little is measured from its outermost corners. A side with nothing before it has no gap. */
export function gapsOf(item: FurnitureItem, items: readonly FurnitureItem[], home: Home): Gap[] {
  const me = boxOf(item), things = thingsAround(item, me, items, home), touched = things.filter(t => rectsOverlap(me, t.box)), inWall = touched.some(t => t.at === WALL);
  return SIDES.flatMap(side => {
    // a wall is one thing, also where a door or a corner cuts it into parts
    const mine = seen(me, side), ways = things.flatMap(t => wayTo(mine, t, side, t.at === WALL ? inWall : touched.includes(t)) ?? []);
    if (!ways.length) return [];
    const cm = Math.min(...ways.map(w => w.cm)), shortest = ways.filter(w => w.cm < cm + NOISE), t = tapeAt(shortest, reach(mine)), start = across(mine, t)[1];
    return [{ side, from: onPlan(t, start, side), to: onPlan(t, start + cm, side), cm: Math.floor(cm + NOISE), at: shortest.find(w => w.from < t + NOISE && t < w.to + NOISE)!.at }];
  });
}

/** Everything that stops a piece when it is pushed. */
function thingsAround(item: FurnitureItem, me: Collider, items: readonly FurnitureItem[], home: Home): Thing[] {
  const shut = home.doors.filter(d => d.kind !== 'open' || d.exterior || me.y1 > d.height), walls = [...wallsOf(home), ...shut.map(doorway)].map(box => ({ box, at: WALL }));
  if (SOFT.includes(item.catalogId)) return walls;
  const others = items.filter(o => o.id !== item.id && !SOFT.includes(o.catalogId)).map(o => ({ item: o, box: boxOf(o), at: { kind: 'item' as const, id: o.id } }));
  // a chair that is partly under a table goes on below the top: neither the table nor what stands on it is in its way
  const under = others.filter(o => tucks(item, o.item) && rectsOverlap(me, o.box)), top = Math.min(me.y1, ...under.map(o => o.box.y1));
  const fixtures = home.fixtures.map(f => ({ box: fixtureBox(f), at: { kind: 'fixture' as const, id: f.id } }));
  return [...walls, ...[...fixtures, ...others.filter(o => !under.includes(o))].filter(({ box }) => me.y0 < box.y1 - TOUCH && top > box.y0 + TOUCH)];
}

const doorway = (d: Door): Collider => upright(d.id, 'door', d.axis === 'x' ? [d.s0, d.faceA, d.s1, d.faceB] : [d.faceA, d.s0, d.faceB, d.s1], d.height);

/** The way to a thing that lies before a side, or null. What already touches the piece is only before it when it is not just beside it. */
function wayTo(mine: View, { box, at }: Thing, side: Side, overlaps: boolean): Way | null {
  const other = seen(box, side), [a, b] = reach(mine), [c, d] = reach(other), slack = overlaps ? BESIDE : 0, lo = Math.max(a + slack, c), hi = Math.min(b - slack, d);
  if (hi - lo < NOISE) return null;
  // between two corners both outlines are straight, so the shortest way starts or ends at a corner
  const places = [lo, ...[...mine, ...other].map(p => p[0]).filter(t => t > lo && t < hi), hi].map(t => ({ t, end: across(mine, t)[1], next: across(other, t) }));
  if (places.every(p => p.next[1] < p.end + NOISE)) return null;
  const cm = Math.max(0, Math.min(...places.map(p => p.next[0] - p.end))), shortest = places.filter(p => p.next[0] - p.end < cm + NOISE).map(p => p.t);
  return { cm, from: Math.min(...shortest), to: Math.max(...shortest), at };
}

/** Where the tape lies: in the middle of the longest stretch that has the shortest way. Two parts of a wall side by side are one stretch. */
function tapeAt(ways: readonly Way[], [a, b]: [number, number]): number {
  const stretches: [number, number][] = [];
  for (const { from, to } of [...ways].sort((p, q) => p.from - q.from)) {
    const last = stretches[stretches.length - 1];
    if (last && from < last[1] + NOISE) last[1] = Math.max(last[1], to); else stretches.push([from, to]);
  }
  const off = (s: [number, number]) => Math.abs(s[0] + s[1] - a - b);
  const [best] = stretches.sort((p, q) => Math.round((q[1] - q[0] - p[1] + p[0]) * 100) || off(p) - off(q));
  return (best[0] + best[1]) / 2;
}

/** 1 where "away from the side" means larger numbers on the plan. */
const away = (side: Side): 1 | -1 => (side === 'south' || side === 'east' ? 1 : -1);

function seen(c: Collider, side: Side): View {
  const cos = Math.cos(c.angle), sin = Math.sin(c.angle);
  return [[c.hx, c.hz], [c.hx, -c.hz], [-c.hx, -c.hz], [-c.hx, c.hz]].map(([along, front]) => {
    const x = (c.cx + along * cos + front * sin) * 100, y = (c.cz - along * sin + front * cos) * 100;
    return runsAlongX(side) ? [x, y * away(side)] : [y, x * away(side)];
  });
}

function onPlan(t: number, u: number, side: Side): [number, number] {
  const [along, out] = [t, u * away(side)].map(v => Math.round(v * 100) / 100 || 0);
  return runsAlongX(side) ? [along, out] : [out, along];
}

/** How far a shape reaches along the side. */
const reach = (v: View): [number, number] => [Math.min(...v.map(p => p[0])), Math.max(...v.map(p => p[0]))];

/** Where a line that runs away from the side at t enters a shape and leaves it. */
function across(v: View, t: number): [number, number] {
  const cuts = v.flatMap(([t0, u0], i) => {
    const [t1, u1] = v[(i + 1) % v.length];
    if (t < Math.min(t0, t1) - NOISE || t > Math.max(t0, t1) + NOISE) return [];
    return Math.abs(t1 - t0) < NOISE ? [u0, u1] : [u0 + (u1 - u0) * Math.max(0, Math.min(1, (t - t0) / (t1 - t0)))];
  });
  return [Math.min(...cuts), Math.max(...cuts)];
}

/** The two gaps the page shows, on opposite sides: along the last movement; without one, along the longer side of the piece. */
export function shownGaps(gaps: readonly Gap[], moved: 'x' | 'y' | null): Gap[] {
  const pair = (...sides: Side[]) => sides.flatMap(side => gaps.filter(g => g.side === side)), x = pair('west', 'east'), y = pair('north', 'south');
  const apart = (p: Gap[], k: 0 | 1) => (p.length === 2 ? p[1].from[k] - p[0].from[k] : 0);
  return (moved ?? (apart(x, 0) >= apart(y, 1) ? 'x' : 'y')) === 'x' ? x : y;
}
