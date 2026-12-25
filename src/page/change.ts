// Changes of the plan: they are taken over, or refused in words, and whatever goes along with them is named.
import type { PlanChange } from '../core/store.ts';
import type { Edit } from '../plan/edit.ts';
import { explain } from '../plan/messages.ts';
import type { Issue, Plan } from '../plan/types.ts';
import type { Lang } from '../plan/words.ts';
import { home, page, tell, tellUndo, type Message, type MessageButton } from './state.ts';
import { say } from './texts.ts';

const language = (): Lang => page.getState().settings.lang;

/** Problems in the reader's language: the first few, and how many more there are. */
export function sentences(issues: readonly Issue[], plan: Plan | null, most = 3): string[] {
  const more = issues.length - most, rest: Issue[] = more > 0 ? [{ code: 'more-problems', level: 'warning', ids: [], data: { count: more } }] : [];
  return [...issues.slice(0, most), ...rest].map(issue => explain(issue, plan, language()));
}

/**
 * The plan as it was when a gesture began. A wall, a tape or a room is always moved from there and never from the last pixel, so
 * that nothing stays behind when somebody pulls it out and back again: take(moveWall(planBefore(gesture), …), { gesture }).
 */
export function planBefore(gesture: string): Plan {
  const { plan, past } = home.getState(), last = past.at(-1);
  return last?.gesture === gesture ? last.snapshot.plan : plan;
}

/** What is said while something is dragged. The words come and go with the trouble, and they are said once and not at every pixel. */
let drag: { gesture: string; strays: number; message: Message | null } | null = null;

/**
 * Takes over a change of the plan. A refusal is said in words. `removed` is the name of what the person has removed: then a strip
 * with "Undo" appears. It also appears when a wall has taken doors or windows along.
 */
export function take(edit: Edit, { gesture, removed }: { gesture?: string; removed?: string } = {}): PlanChange {
  const { plan, misfits, editPlan } = home.getState();
  const going = gesture !== undefined && drag?.gesture === gesture ? drag : null, strays = going?.strays ?? misfits.length;
  const change = editPlan(edit, { gesture });
  const about = change.ok ? loss(plan, edit, change, strays, removed) : refusal(plan, edit, change.issues);
  const { message: shown } = page.getState(), mine = !!shown && shown === going?.message;
  let message = mine ? shown : null;
  if (!about) { if (mine) tell(null); message = null; }
  else if (!mine || !sameWords(shown, about)) {
    if (about.tone === 'said' && about.key !== 'furnish.outside') message = tellUndo(about, removed !== undefined);
    else { message = about; tell(about); }
  }
  drag = gesture === undefined ? null : { gesture, strays, message };
  return change;
}

const sameWords = (a: Message, b: Message): boolean => a.key === b.key && a.lines?.join() === b.lines?.join();

function refusal(before: Plan, { plan }: Edit, issues: readonly Issue[]): Message | null {
  const errors = issues.filter(i => i.level === 'error'), added = plan.rooms.length > before.rooms.length;
  // a home from a link refuses every change, and nothing is wrong with it
  if (!errors.length) return null;
  if (added && errors.some(i => i.code === 'rooms-overlap')) return { key: 'draw.overlap', tone: 'wrong' };
  if (errors.some(i => i.code === 'room-small')) return { key: 'draw.small', tone: 'wrong' };
  return { key: 'error.plan', lines: sentences(errors, plan, 1), tone: 'wrong' };
}

/** What a change has taken away besides what the person wanted. */
function loss(before: Plan, { plan, dropped }: Edit, { misfits }: PlanChange, strays: number, removed?: string): Message | null {
  const all: Pick<Message, 'key' | 'values'>[] = [], bring: MessageButton = { key: 'furnish.bring', run: bringIn }, outside = misfits.length > strays;
  if (removed !== undefined) all.push({ key: plan.rooms.length < before.rooms.length ? 'draw.removed' : 'draw.gone', values: { name: removed } });
  if (dropped.length) all.push({ key: 'draw.dropped', values: { n: dropped.length } });
  if (plan.rooms !== before.rooms && (plan.checks?.length ?? 0) < (before.checks?.length ?? 0)) all.push({ key: 'draw.dropped.check' });
  if (outside) all.push({ key: 'furnish.outside', values: { n: misfits.length } });
  const [first, ...more] = all, lines = more.map(({ key, values }) => say(language(), key, values));
  if (!first) return null;
  // nothing is gone, so the one button brings the pieces in, and "Undo" stays in the bar
  if (first.key === 'furnish.outside') return { ...first, tone: 'said', button: bring };
  return { ...first, tone: 'said', ...(lines.length ? { lines } : {}), ...(outside ? { second: bring } : {}) };
}

function bringIn(): void {
  const left = home.getState().bringInside();
  if (left.length) tell({ key: 'furnish.outside', values: { n: left.length }, tone: 'said' });
}

/** Takes back what a gesture has changed so far, as if it had never begun: the finger was lost, or a second one came. */
export function takeBack(gesture: string): void {
  if (home.getState().past.at(-1)?.gesture !== gesture) return;
  home.getState().undo();
  home.setState({ future: [] });
  if (drag?.gesture === gesture && drag.message === page.getState().message) tell(null);
}
