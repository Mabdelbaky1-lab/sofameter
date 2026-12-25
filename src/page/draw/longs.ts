// One long size across several rooms: what the tape says, how thick the walls on its way are, and which size gets the rest.
import { addCheck, checkResult, giveRest, setCheck, snapCheck, typeWall, type CheckPart, type CheckResult } from '../../plan/checks.ts';
import { outlineBounds } from '../../plan/outline.ts';
import { LIMITS, type Plan, type PlanCheck, type Point } from '../../plan/types.ts';
import { roomName, type Lang } from '../../plan/words.ts';
import { home, page, take } from '../state.ts';
import { say } from '../texts.ts';
import { complain, desk, letGo, pickUp, selectedId } from './desk.ts';
import { takeMoving } from './sizes.ts';

/** The way of a tape that has no number yet, as if it said what the plan says. */
export function partsOf(plan: Plan, { from, to }: Pick<PlanCheck, 'from' | 'to'>, typedWalls: readonly number[] = []): CheckPart[] {
  const cm = Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]), { plan: next, id } = addCheck(plan, { from, to }, cm);
  return (id && checkResult(next, id, typedWalls)?.parts) || [];
}

/** Where a tape from a to b is held: at the two walls that look at each other, because nobody can point at one of the two sides of a wall
 *  that is 15 cm thick. Whoever pulls it more than `past` centimetres beyond a wall means the far side of it. */
export function tapeBetween(plan: Plan, a: Point, b: Point, past: number): Pick<PlanCheck, 'from' | 'to'> | null {
  const found = snapCheck(plan, a, b), parts = found ? partsOf(plan, found) : [], first = parts[0], last = parts[parts.length - 1];
  if (!found || !first) return null;
  const axis = found.from[1] === found.to[1] ? 0 : 1, way = Math.sign(found.to[axis] - found.from[axis]);
  const movedBy = ([x, y]: Point, cm: number): Point => (axis === 0 ? [x + cm, y] : [x, y + cm]);
  // an end with no room behind it that is thicker than the outer walls: it lies at another room, across the open air
  const leftOut = (part: CheckPart, beyond: number): number => (part.kind === 'wall' && (beyond <= past || (part.between.includes('') && part.cm > plan.walls.outer)) ? part.cm : 0);
  return {
    from: movedBy(found.from, way * leftOut(first, way * (found.from[axis] - a[axis]))),
    to: movedBy(found.to, -way * leftOut(last, way * (b[axis] - found.to[axis]))),
  };
}

/** For everybody who does not draw it: from one end of the home to the other, 0 across and 1 down. */
export function measureAll(axis: 0 | 1): void {
  const { plan } = home.getState(), all = outlineBounds(plan.rooms.flatMap(r => r.corners)), long = ({ from, to }: Pick<PlanCheck, 'from' | 'to'>): number => Math.abs(to[axis] - from[axis]);
  const tapes = plan.rooms.flatMap(({ corners }) => {
    const box = outlineBounds(corners), middle = Math.round((box[1 - axis] + box[3 - axis]) / 2), at = (s: number): Point => (axis === 0 ? [s, middle] : [middle, s]);
    return snapCheck(plan, at(all[axis]), at(all[axis + 2])) ?? [];
  });
  // of ways that are equally long the one through more rooms says more
  const [best] = tapes.sort((p, q) => long(q) - long(p) || partsOf(plan, q).length - partsOf(plan, p).length);
  if (!best) return;
  letGo();
  desk.setState({ tape: { ...best, fits: true, touch: false }, wanted: 'tape' });
}

/** What the tape says, for a new long size and for the selected one. */
export function typeTape(cm: number): boolean {
  const { plan } = home.getState(), { tape } = desk.getState(), edit = tape ? addCheck(plan, tape, cm) : setCheck(plan, selectedId()!, cm);
  if (!take(edit).ok) return false;
  if (!tape) return true;
  desk.setState({ tape: null }); pickUp(edit.id!);
  // so that a wrong number can be typed once more. The keyboard of a phone would cover the answer
  if (!page.getState().touch) desk.setState({ wanted: 'tape' });
  return true;
}

/** No wall is that thick: these are two of them, with open air between. */
export const isOpenAir = (part: CheckPart): boolean => part.kind === 'wall' && part.cm > LIMITS.wall[1];

export function giveTheRest(id: string): void {
  takeMoving(giveRest(home.getState().plan, id, desk.getState().typedWalls));
}

/** How thick a wall on the way is. As long as the card is open it counts as measured. */
export function thickenWall(id: string, part: number, cm: number): boolean {
  const { plan } = home.getState(), { typedWalls } = desk.getState(), wall = checkResult(plan, id, typedWalls)?.parts[part], edit = typeWall(plan, id, part, cm);
  if (wall?.cm !== cm && (edit.plan === plan || !takeMoving(edit))) {
    if (edit.hits) complain({ key: 'draw.wall.nofit', values: { room: roomName(plan, edit.hits.room, page.getState().settings.lang) }, tone: 'wrong' });
    return false;
  }
  desk.setState({ typedWalls: [...new Set([...typedWalls, part])] });
  return true;
}

/** A room in the middle of a sentence. Arabic names have their article already, and a name that somebody typed stays as it is. */
export function inSentence(plan: Plan, id: string, lang: Lang): string {
  const name = roomName(plan, id, lang);
  if (lang === 'ar' || plan.rooms.find(r => r.id === id)?.name) return name;
  const words = name[0].toLowerCase() + name.slice(1);
  return /\d$/.test(name) ? words : `the ${words}`;
}

/** "the width of the kitchen", "the wall between the hall and the bedroom" */
export function partName(plan: Plan, part: CheckPart, lang: Lang): string {
  if (part.kind === 'room') return say(lang, part.size === 'width' ? 'check.width' : 'check.length', { room: inSentence(plan, part.room, lang) });
  const [a, b] = part.between;
  return a && b ? say(lang, isOpenAir(part) ? 'draw.space.n' : 'check.wall', { a: inSentence(plan, a, lang), b: inSentence(plan, b, lang) }) : say(lang, 'draw.wall.outer');
}

const WHY = { drawn: 'check.why.drawn', wall: 'check.why.wall', longest: 'check.why.longest' } as const;
/** What to measure first, and why. */
export const whatFirst = (plan: Plan, { parts, order: [first], why = 'drawn' }: CheckResult, lang: Lang): string =>
  say(lang, 'check.first', { what: partName(plan, parts[first], lang), why: say(lang, WHY[isOpenAir(parts[first]) ? 'drawn' : why]) });
