// One question at a time. Each gets a worker of its own, so an old answer can never come late.
import type { Answer } from '../fit/solve.ts';
import type { Question, Told } from './question.ts';
import { startWorker } from './start.ts';

/** The answer when nobody waited for the end. */
export const STOPPED: Answer = { verdict: 'unknown', code: 'stopped', spare: null, route: [], narrow: [], poses: [] };

/** Seconds for the answer, and once more for everything that could help. */
const PATIENCE = 20;

/** `tell` hears everything that the worker finds out, until stop() is called or the time is up. */
export function ask(question: Question, tell: (told: Told) => void): { stop(): void } {
  let worker: Worker | undefined, clock = 0, over = false, answered = false;
  const stop = (): void => {
    over = true;
    window.clearTimeout(clock);
    worker?.terminate();
  };
  const giveUp = (): void => {
    if (over) return;
    stop();
    if (!answered) tell({ answer: STOPPED });
    tell({ finished: false });
  };
  const wait = (): void => {
    window.clearTimeout(clock);
    clock = window.setTimeout(giveUp, PATIENCE * 1000);
  };
  wait();
  startWorker().then(started => {
    worker = started;
    if (over) { stop(); return; }
    started.onerror = giveUp;
    started.onmessage = ({ data }: MessageEvent<Told>) => {
      if (over) return;
      if ('answer' in data) { answered = true; wait(); }
      if ('finished' in data) stop();
      tell(data);
    };
    started.postMessage(question);
  }).catch(giveUp);
  return { stop };
}
