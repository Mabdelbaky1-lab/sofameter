// What can still help when the piece gets stuck, or when it is tight: lift doors off their hinges, take the legs off, tip it
// over. Nothing here is a guess. Every idea is looked at like the question itself, and it brings along the question to ask next.
import type { Carry } from './from-plan.ts';
import { fromPlan } from './from-plan.ts';
import type { Plan } from './plan-grid.ts';
import type { Answer } from './solve.ts';
import { COMFORT, fits } from './solve.ts';
import { POSES } from './types.ts';

export interface Idea {
  /** Ids of the doors to lift off their hinges, as few as possible. */
  leafOff: string[];
  /** The legs come off, and that has to make the piece so many centimetres lower, or more. 0: they stay on. */
  lower: number;
  /** It is tipped over on the way, although `poses` did not allow it. */
  tipped: boolean;
  /** The same question with this idea, for fromPlan and solve. */
  carry: Carry;
}

/** Longer legs are rare, in centimetres. */
const LEGS = 20;

/** Empty: nothing has to help, or nothing of this does. For "stuck" the ideas get it in, for "tight" they give enough room. */
export function ideas(plan: Plan, carry: Carry, answer: Answer): Idea[] {
  const run = ideaSteps(plan, carry, answer);
  for (;;) { const step = run.next(); if (step.done) return step.value; }
}

/** The same work in small steps, for a worker. Gives the progress from 0 to 1. */
export function* ideaSteps(plan: Plan, carry: Carry, answer: Answer): Generator<number, Idea[]> {
  const made = fromPlan(plan, carry), found: Idea[] = [], { height } = carry.piece;
  if ((answer.verdict !== 'stuck' && answer.verdict !== 'tight') || 'fault' in made) return found;
  const size = answer.verdict === 'stuck' ? 0 : COMFORT;

  // the doors on the way and beside it that have a leaf. Those at the narrow places are the last ones that we try without
  const near = new Set(made.assumptions.flatMap(one => ('doors' in one ? one.doors : 'door' in one ? [one.door] : [])));
  const narrow = new Set([...answer.narrow, answer.stuckAt].map(place => place?.name));
  const leaves = plan.doors.filter(door => door.kind === 'swing' && near.has(door.id) && !carry.doors?.[door.id]?.leafOff)
    .map(door => door.id).sort((a, b) => Number(narrow.has(`door:${a}`)) - Number(narrow.has(`door:${b}`)));

  const idea = (leafOff: string[], lower: number, tipped = false): Idea => ({
    leafOff, lower, tipped,
    carry: {
      ...carry, ...(lower && { heightWithoutLegs: height - lower }), ...(tipped && { poses: [...POSES] }),
      doors: { ...carry.doors, ...Object.fromEntries(leafOff.map(id => [id, { ...carry.doors?.[id], leafOff: true }])) },
    },
  });
  let asked = 0;
  const works = function* (...parts: Parameters<typeof idea>): Generator<number, boolean> {
    const made = fromPlan(plan, idea(...parts).carry), run = 'problem' in made ? fits(made.problem, size) : undefined;
    asked++;
    for (let step = run?.next(); step; step = run!.next()) { if (step.done) return step.value; yield asked / (asked + 5); }
    return false;
  };
  const fewest = function* (lower: number): Generator<number, string[]> {
    let need = leaves;
    for (const id of leaves) { const rest = need.filter(other => other !== id); if (yield* works(rest, lower)) need = rest; }
    return need;
  };
  /** How much lower it has to be, or 0 if even without legs it does not work. */
  const least = function* (leafOff: string[]): Generator<number, number> {
    if (!(yield* works(leafOff, LEGS))) return 0;
    let no = 0, yes = LEGS;
    while (yes - no > 1) { const lower = (no + yes) >> 1; if (yield* works(leafOff, lower)) yes = lower; else no = lower; }
    return yes;
  };

  if (leaves.length && (yield* works(leaves, 0))) found.push(idea(yield* fewest(0), 0));
  if (carry.heightWithoutLegs === undefined && height > LEGS) {
    const alone = yield* least([]), both = !alone && !found.length && leaves.length ? yield* least(leaves) : 0;
    if (alone) found.push(idea([], alone));
    if (both) found.push(idea(yield* fewest(both), both));
  }
  if (carry.poses && carry.poses.length < POSES.length && (yield* works([], 0, true))) found.push(idea([], 0, true));
  return found;
}
