// The second way to share: a square code that another phone scans. The home is written in digits there (#q1...), because
// digits take the least room in such a code.
import { LINK } from './hash.ts';
import { squaresOf } from './squares.ts';
import { fromDigits as bytesFrom, fromSigns, piecesOf, toDigits, toSigns } from './text.ts';

export interface Code { size: number; dark(x: number, y: number): boolean }
/** Off until three real phones have read the densest code: the page does not offer what nobody has tried. */
export const QR_READY = false;
/** The densest code: 117 by 117 squares. */
export const QR_MOST = 25;
const MARK = '#q1';

/** The code for a link from linkOf(). Null when the home is too big for a code. The page leaves 4 squares white around it. */
export function codeOf(url: string): Code | null {
  const at = url.indexOf(LINK.mark), bytes = fromSigns(url.slice(at + LINK.mark.length));
  if (at < 0 || !bytes?.length) return null;
  const rows = squaresOf([{ kind: 'bytes', text: url.slice(0, at) + MARK }, { kind: 'digits', text: toDigits(bytes) }], QR_MOST);
  return rows && { size: rows.length, dark: (x, y) => rows[y]?.[x] ?? false };
}

/** "#q1..." back into "#h1...". Null when it is not one. */
export function fromDigits(hash: string): string | null {
  if (hash.slice(0, MARK.length).toLowerCase() !== MARK || hash.length > LINK.readMost) return null;
  // words that somebody copied along with it begin with the first sign that is no digit
  const bytes = bytesFrom(piecesOf(hash.slice(MARK.length)).join('').replace(/\D.*/, ''));
  return bytes?.length ? LINK.mark + toSigns(bytes) : null;
}
