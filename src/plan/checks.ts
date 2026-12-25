// One long size, measured across several rooms, checks all the short ones on its way.
import type { Edit } from './edit.ts';
import type { SizeName, TypedEdit } from './typed.ts';
import type { Plan, Point } from './types.ts';

export type CheckPart =
  | { kind: 'room'; room: string; size: SizeName; cm: number; mark: 'typed' | 'drawn' }
  /** How thick a wall is: a guess, until somebody types it while the card of this check is open. The file does not keep that mark. */
  | { kind: 'wall'; between: [string, string]; cm: number; mark: 'typed' | 'guess' };

export interface CheckResult {
  /** From one end to the other. */
  parts: CheckPart[];
  plan: number;
  tape: number;
  /** tape - plan. Above 0: centimetres are missing in the plan. */
  off: number;
  /** Rounding alone can make so much: half a centimetre for every part and for the long size itself. */
  normal: number;
  state: 'same' | 'near' | 'short' | 'long';
  /** For short and long: places in `parts`, the one to measure first in front. */
  order: number[];
  why?: 'drawn' | 'wall' | 'longest';
  /** Who gets the rest. Only when one place is left to blame: the only room size on the way that was never typed; or, when all of them
   *  are typed, the only wall that is a guess, as long as it stays between 5 and 60 cm. */
  give?: { part: number; by: number };
}

/** The walls a drawn line means: both ends jump onto the wall faces. Null when it crosses no room. */
export function snapCheck(plan: Plan, a: Point, b: Point): { from: Point; to: Point } | null {
  void plan; void a; void b;
  return null; // STEP 1 ONLY
}
export function addCheck(plan: Plan, ends: { from: Point; to: Point }, cm: number): Edit {
  void ends; void cm;
  return { plan, dropped: [] }; // STEP 1 ONLY
}
export function setCheck(plan: Plan, id: string, cm: number): Edit {
  return { plan: { ...plan, checks: plan.checks?.map(c => (c.id === id ? { ...c, cm } : c)) }, id, dropped: [] };
}
/** Null when there is no such check. `typedWalls`: the walls whose thickness was typed while the card is open, as places in `parts`. */
export function checkResult(plan: Plan, id: string, typedWalls: readonly number[] = []): CheckResult | null {
  void plan; void id; void typedWalls;
  return null; // STEP 1 ONLY
}
/** Changes the one place that `give` names, so that plan and tape agree. A room size stays "only drawn". */
export function giveRest(plan: Plan, id: string, typedWalls: readonly number[] = []): TypedEdit {
  void id; void typedWalls;
  return { plan, dropped: [], moved: [] }; // STEP 1 ONLY
}
/** Types how thick the wall at place `part` of a check is, 5 to 60 cm. Everything behind it, seen from `from`, moves along as a whole. */
export function typeWall(plan: Plan, id: string, part: number, cm: number): TypedEdit {
  void id; void part; void cm;
  return { plan, dropped: [], moved: [] }; // STEP 1 ONLY
}
