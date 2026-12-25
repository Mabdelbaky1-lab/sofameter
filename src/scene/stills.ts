// The still pictures of the first visit. They are made by the app itself: node tools/stills.mjs
import type { StillName } from './first.ts';

/** The address of a still picture. null when there is none (the one-file version has none): then the mat stands there until the
 *  live picture is ready. */
export function stillOf(name: StillName, time: 'day' | 'evening'): string | null {
  void name; void time;
  return null; // STEP 1 ONLY
}
