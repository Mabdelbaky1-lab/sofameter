// The sofa of the first visit. The first picture may not wait for a calculation, so its way lies ready in first.json: tools/first-way.mjs
// writes it, and first.test.ts makes sure that it still belongs to the home.
import type { Design } from '../design/types.ts';
import { fromPlan } from '../fit/from-plan.ts';
import { solve, type NarrowPlace } from '../fit/solve.ts';
import type { Piece, Pose, Position } from '../fit/types.ts';
import { contentId } from '../ids.ts';
import { homeOf } from '../plan/derive.ts';
import { entryDoors } from '../plan/entry.ts';
import type { Plan } from '../plan/types.ts';
import { openSample, SAMPLES } from '../samples/index.ts';
import { cm } from '../units.ts';
import { carryOf } from './question.ts';
import type { GetInQuestion } from './types.ts';
import { signAt, wayOf } from './way.ts';

const SOFA = 'sofa-3', ROOM = 'living';

export interface FirstWay {
  /** A check sum of everything the way was calculated from. */
  home: string;
  /** The kind of the piece: the names of single pieces are new whenever a home is opened. */
  item: string;
  piece: Piece;
  poses: Pose[];
  spare: number;
  narrow: NarrowPlace[];
  route: Position[];
  /** The second of the film at which the first picture stands: the middle of the sofa is in the doorway. */
  from: number;
  /** Where the sign with the number belongs: in the doorway. */
  at: { x: number; y: number };
}

/** What is asked on the first visit: the sofa of the living room, through the most likely door, with the clear width from the plan. Null: something is missing. */
export function firstQuestion({ plan, design }: { plan: Plan; design: Design }) {
  const item = design.furniture.find(({ catalogId }) => catalogId === SOFA), [door] = entryDoors(plan);
  if (!item || !door) return null;
  const [width, height, depth] = item.size.map(cm), question: GetInQuestion = { item: item.id, name: null, size: { width, depth, height }, room: ROOM };
  const made = fromPlan(plan, carryOf(plan, question, { door: door.id, upright: false, outside: {}, leafOff: [] }));
  return 'problem' in made ? { ...made, question, door: door.id, sum: contentId('', JSON.stringify([plan, made.problem.piece])) } : null;
}

/** Calculates the way in the home of the first visit. */
export function firstWay(): FirstWay {
  const { plan, designs: [design] } = openSample(SAMPLES[0].id), asked = firstQuestion({ plan, design });
  if (!asked) throw new Error('The home of the first visit has no sofa, or no door that leads outside.');
  const { problem: { piece }, door, sum } = asked, answer = solve(asked.problem);
  if (answer.verdict !== 'passes') throw new Error(`The sofa of the first visit does not get in: ${answer.verdict}, ${answer.spare} cm.`);
  const gate = wayOf(answer, piece, true)!.marks.find(({ place }) => place.name === `door:${door}`)!, [x, y] = signAt(gate.place, homeOf(plan));
  return {
    home: sum, item: SOFA, piece, poses: answer.poses, spare: answer.spare!, narrow: answer.narrow.map(short), route: answer.route.map(short),
    from: hundredths(gate.at), at: { x: hundredths(x), y: hundredths(y) },
  };
}

/** A tenth of a millimetre is enough, and then every computer writes the same numbers. */
const hundredths = (v: number): number => Math.round(v * 100) / 100;
const short = <P extends Position>(place: P): P => ({ ...place, x: hundredths(place.x), y: hundredths(place.y), angle: hundredths(place.angle) });
