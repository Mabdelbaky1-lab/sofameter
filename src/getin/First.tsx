// The sofa of the first visit: it goes on from the still picture, through the gate and into the living room. Sign, words and buttons belong to the page.
import { useEffect, useMemo, useRef } from 'react';
import type { Answer } from '../fit/solve.ts';
import { outlinesOf, showWay } from './film.ts';
import stored from './first.json' with { type: 'json' };
import { firstQuestion, type FirstWay } from './first-way.ts';
import type { FirstProps } from './types.ts';
import { inSteps, wayOf, type Showing } from './way.ts';

const first = stored as FirstWay;

export default function First({ stage, calm, ready, stopped, shown, onShown, onEnd }: FirstProps) {
  const film = useRef<Showing | null>(null), tell = useRef({ onShown, onEnd });
  tell.current = { onShown, onEnd };
  /** The first time it goes on from the still picture. Somebody who asks for it once more sees the whole way. */
  const from = useRef(ready ? 0 : first.from);
  /** The sofa stands in its place, and the page knows it. */
  const there = useRef(false);
  const asked = useMemo(() => {
    const question = shown && firstQuestion(shown);
    return question?.sum === first.home ? { ...question, design: shown!.design } : null;
  }, [shown?.plan, shown?.design]);

  useEffect(() => {
    const end = (): void => { film.current?.end(); film.current = null; from.current = 0; };
    const arrive = (): void => {
      end();
      if (there.current) return;
      there.current = true;
      tell.current.onShown?.();
      tell.current.onEnd();
    };
    if (!asked || stopped) { arrive(); return undefined; }
    there.current = false;
    const answer: Answer = { verdict: 'passes', ...first }, made = { ...asked, answer }, whole = wayOf(answer, first.piece, true)!;
    film.current = showWay(stage, asked.design, asked.question, made, calm && !from.current ? inSteps(whole) : whole, { second: () => undefined, end: arrive }, true);
    // of all its stops the first picture shows only what is still ahead: the next tight place, and where the sofa will stand
    const ahead = whole.marks.filter(({ at }) => at > first.from).map(({ place }) => place);
    stage.setOutlines(outlinesOf({ ...made, answer: { ...answer, route: ahead } }, asked.design.furniture.find(({ id }) => id === asked.question.item)));
    film.current.to(from.current);
    const heard = stage.onDrawn(() => { heard(); tell.current.onShown?.(); });
    return () => { heard(); end(); };
  }, [stage, asked, calm, stopped]);
  // with less movement nothing starts by itself
  useEffect(() => { if (ready && (!calm || !from.current)) film.current?.play(from.current); }, [stage, asked, calm, stopped, ready]);
  return null;
}
