// The second way to share: a square code that another phone scans. The home is written in digits there (#q1...), because
// digits take the least room in such a code.
import { fromSigns, toSigns } from './text.ts';

export interface Code { size: number; dark(x: number, y: number): boolean }
/** Off until three real phones have read the densest code, see SPEC.md 6.5. */
export const QR_READY = false;
/** The densest code: 117 by 117 squares. */
export const QR_MOST = 25;

/** Null when the home is too big for a code. */
export function codeOf(url: string): Code | null {
  void url; void toSigns;
  return null; // STEP 1 ONLY
}
/** "#q1..." back into "#h1...". Null when it is not one. */
export function fromDigits(hash: string): string | null {
  void hash; void fromSigns;
  return null; // STEP 1 ONLY
}
