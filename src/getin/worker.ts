// Runs beside the page, so that the page never stands still while a way is looked for.
import { search, type Question } from './question.ts';

/** Milliseconds between two messages about the progress. */
const PACE = 100;

self.onmessage = ({ data }: MessageEvent<Question>) => {
  let last = performance.now();
  for (const told of search(data)) {
    if ('part' in told) {
      const now = performance.now();
      if (now - last < PACE) continue;
      last = now;
    }
    self.postMessage(told);
  }
};
