// samples.ts: the three sample homes of the planner (copied into samples/) with four pieces: what is the answer for every room?
//
//   node samples.ts            a table, and whether every route holds (play.ts)
//   node samples.ts <home>     only this home, with all sentences
import { readFileSync } from 'node:fs';
import { fromPlan, type Assumption, type Carry } from '../../../src/fit/from-plan.ts';
import type { Plan } from '../../../src/fit/plan-grid.ts';
import { solve, type Answer } from '../../../src/fit/solve.ts';
import { explain } from '../../../src/fit/words.ts';
import type { Piece, Problem } from '../../../src/fit/types.ts';
import { play } from './play.ts';

export const HOMES = ['studio', 'family', 'house'] as const;
export const PIECES: Record<string, Piece> = {
  sofa: { length: 220, depth: 95, height: 85 },
  bed: { length: 200, depth: 180, height: 40 },
  wardrobe: { length: 200, depth: 60, height: 220 },
  fridge: { length: 75, depth: 75, height: 185 },
};

export const planOf = (home: string): Plan => JSON.parse(readFileSync(new URL(`../../../src/samples/${home}.home.json`, import.meta.url), 'utf8'));
/** In the sample homes doors and rooms have no names: their ids are good enough. */
export const namesOf = (plan: Plan): Record<string, string> => Object.fromEntries([...plan.rooms.map(({ id }) => [`room:${id}`, id]), ...plan.doors.map(({ id }) => [`door:${id}`, id])]);

export function carried(plan: Plan, piece: Piece, room: string, more: Partial<Carry> = {}): { problem: Problem; assumptions: Assumption[]; answer: Answer; ms: number } {
  const made = fromPlan(plan, { frontDoor: 'front', room, piece, ...more });
  if ('fault' in made) throw new Error(`${room}: ${made.fault}`);
  const t0 = performance.now(), answer = solve(made.problem);
  return { ...made, answer, ms: performance.now() - t0 };
}

if (process.argv[1]?.endsWith('samples.ts')) {
  const [only] = process.argv.slice(2), times: number[] = [];
  let bad = 0, all = 0;
  for (const home of HOMES) {
    if (only && only !== home) continue;
    const plan = planOf(home), names = namesOf(plan);
    console.log(`\n${home}`);
    for (const room of plan.rooms) {
      const cells = Object.entries(PIECES).map(([name, piece]) => {
        const { problem, answer, ms, assumptions } = carried(plan, piece, room.id), { verdict, code, spare, poses, route, narrow, stuckAt } = answer;
        const arrives = spare !== null && spare >= 0, faults = route.length > 1 || arrives ? play(problem, route, arrives ? spare : 0, arrives).faults : [];
        times.push(ms); all++;
        if (faults.length) { bad++; console.log('  WRONG', home, room.id, name, faults); }
        const place = (stuckAt ?? narrow[0])?.name ?? '';
        if (only) {
          const { headline, places, notes, counted } = explain(answer, piece, 'en', names, assumptions);
          console.log(`  ${name} to ${room.id}: ${headline} ${places.join(' ')} ${notes.join(' ')}\n      ${counted.join(' ')}`.replace(/[\u2068\u2069]/g, ''));
        }
        const number = code === 'too-tall' ? `${narrow[0].spare} high` : spare ?? code;
        return `${verdict} ${number}${poses.length > 1 ? ` (${poses.filter((p) => p !== 'flat').join(', ')})` : ''} ${place.replace(/^(room|door):/, '')}`;
      });
      if (!only) console.log(`  ${room.id.padEnd(13)}${cells.map((c) => c.padEnd(42)).join('')}`);
    }
  }
  times.sort((a, b) => a - b);
  console.log(`\n${all} answers, ${bad} routes with a fault; half of them within ${times[times.length >> 1].toFixed(0)} ms, the slowest ${times[times.length - 1].toFixed(0)} ms`);
  process.exitCode = bad ? 1 : 0;
}
