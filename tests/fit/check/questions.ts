// questions.ts: the questions for the two time measurements (time.ts and phone.ts), from small to large.
import { fromPlan, type Carry } from '../../../src/fit/from-plan.ts';
import type { Plan, PlanDoor, Point, Side } from '../../../src/fit/plan-grid.ts';
import type { Problem } from '../../../src/fit/types.ts';
import { pillars } from '../homes.ts';
import { furnished } from '../random.ts';
import { HOMES, PIECES, planOf } from './samples.ts';

export interface Question { problem: Problem; plan?: Plan; carry?: Carry }

function asked(plan: Plan, carry: Carry): Question[] {
  const made = fromPlan(plan, carry);
  return 'problem' in made ? [{ problem: made.problem, plan, carry }] : [];
}

/** Rooms of 4 x 4 m in rows, with a door in every wall between two of them. */
export function manyRooms(across: number, down: number): Plan {
  const box = (x: number, y: number): Point[] => [[x, y], [x + 400, y], [x + 400, y + 400], [x, y + 400]];
  const swing = (id: string, from: Point, to: Point, opens: Side): PlanDoor => ({ id, kind: 'swing', from, to, height: 210, hinge: 'from', opens });
  const rooms: Plan['rooms'] = [], doors = [swing('front', [150, 0], [250, 0], 'south')];
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
    const x = 410 * i, y = 410 * j;
    rooms.push({ id: `${i}-${j}`, use: 'living', corners: box(x, y) });
    if (i) doors.push(swing(`west ${i}-${j}`, [x, y + 100], [x, y + 190], 'east'));
    if (j) doors.push(swing(`north ${i}-${j}`, [x + 100, y], [x + 190, y], 'south'));
  }
  return { ceiling: 270, walls: { outer: 20 }, rooms, doors, windows: [], fixtures: [] };
}

export const questions = (): Record<string, Question[]> => ({
  'sample homes of the planner': HOMES.flatMap((home) => {
    const plan = planOf(home);
    return plan.rooms.flatMap(({ id }) => Object.values(PIECES).flatMap((piece) => asked(plan, { frontDoor: 'front', room: id, piece })));
  }),
  'invented flats, 12 x 12 m, ten rooms, furnished': Array.from({ length: 100 }, (_, seed) => ({ problem: furnished(seed) })),
  '60 rooms, 41 x 25 m': ['9-5', '5-3', '0-5'].flatMap((room) => Object.values(PIECES).flatMap((piece) => asked(manyRooms(10, 6), { frontDoor: 'front', room, piece }))),
  'a hall with 81 pillars, nobody has one': [{ problem: pillars(9) }],
});
