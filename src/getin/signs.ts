// What the page says about an answer besides its own sentences: on the signs in the picture, in the rows of help, and under a no.
import type { Answer, NarrowPlace } from '../fit/solve.ts';
import type { Piece } from '../fit/types.ts';
import { WORDS, explain, poseText } from '../fit/words.ts';
import { say, type TextKey } from '../page/texts.ts';
import type { Home } from '../plan/home.ts';
import type { Lang } from '../plan/words.ts';
import { signAt } from './way.ts';

/** A sign in the picture. Without `n` it says in words why there is no honest number. */
export interface Sign { at: [number, number]; text: TextKey; n?: number; wrong: boolean }

/** What stands beside one narrow place. */
export const signFor = (place: NarrowPlace, home: Home): Sign => ({ at: signAt(place, home), text: place.spare < 0 ? 'way.miss' : 'way.spare', n: Math.abs(place.spare), wrong: place.spare < 0 });

/** The number of the headline at the place it belongs to, and where the piece gets stuck before it comes there, the number of that place. */
export function signsOf({ spare, code, narrow: [tightest], stuckAt }: Answer, home: Home): Sign[] {
  if (!tightest) return [];
  const where = stuckAt && stuckAt.name !== tightest.name ? [signFor(stuckAt, home)] : [];
  if (spare !== null) return [{ ...signFor({ ...tightest, spare }, home), ...(code === 'at-most' && { text: 'way.miss.most' as const }) }, ...where];
  return [{ at: signAt(stuckAt ?? tightest, home), text: code === 'too-tall' ? 'way.miss.tall' : 'way.miss.long', wrong: true }];
}

/** What then happens, at the end of a row of help. Where there is no honest number, or nothing is left, it is the whole sentence of the answer. */
export function thenOf(answer: Answer, piece: Piece, lang: Lang): string {
  const { verdict, code, spare } = answer;
  if (!spare || code === 'at-most') return explain(answer, piece, lang).headline;
  return say(lang, verdict === 'passes' ? 'way.then.yes' : verdict === 'tight' ? 'way.then.tight' : 'way.then.no', { n: Math.abs(spare) });
}

/** How the piece was held where it got stuck. "Carry it on its back" would sound as if that helped. Null: it was carried as it stands. */
export function heldOf({ poses }: Answer, piece: Piece, lang: Lang): string | null {
  const how = poses.filter(pose => pose !== 'flat').map(pose => poseText(pose, piece, lang)).join(WORDS[lang].then);
  return how ? say(lang, 'way.held', { how }) : null;
}
