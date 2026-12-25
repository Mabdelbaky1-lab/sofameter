// The yellow tape under a size: where its marks stand, and where a size goes when it is pulled or stepped.
// All sizes are whole centimetres, all places on the tape are pixels from its red line.
import type { Unit } from '../units.ts';

/** px: pixels for one centimetre. pull: the steps while pulling. step: how far plus and minus go. */
const scaleOf = (unit: Unit): { px: number; pull: number; step: number } => (unit === 'm' ? { px: 0.96, pull: 5, step: 10 } : { px: 5, pull: 1, step: 1 });

/** Plus and minus always end at a full step, also when the size was typed between two of them. */
export function nextStep(cm: number, unit: Unit, direction: 1 | -1): number {
  const { step } = scaleOf(unit);
  return direction > 0 ? (Math.floor(cm / step) + 1) * step : (Math.ceil(cm / step) - 1) * step;
}

/** The size under the red line after the tape was pulled so many pixels to the right. */
export function pulledTo(cm: number, pixels: number, unit: Unit): number {
  const { px, pull } = scaleOf(unit);
  return Math.round((cm - pixels / px) / pull) * pull;
}

export interface Marks { thin: string; thick: string; numbers: { x: number; text: string; small: boolean }[] }

/** The part of the tape that can be seen while a size lies under the red line: two paths for the marks, and the numbers. */
export function marksAround(cm: number, reach: number, unit: Unit): Marks {
  const { px, pull } = scaleOf(unit), metres = unit === 'm', long = metres ? 50 : 5, full = metres ? 100 : 10;
  const marks: Marks = { thin: '', thick: '', numbers: [] };
  for (let at = Math.max(0, Math.ceil((cm - reach / px) / pull) * pull); at <= cm + reach / px; at += pull) {
    const x = Math.round((at - cm) * px * 10) / 10, isFull = at % full === 0, isLong = at % long === 0;
    if (isFull) marks.thick += `M${x} 46v-19`;
    else marks.thin += `M${x} 46v${isLong ? -14 : -8}`;
    if (isFull || (metres && isLong)) marks.numbers.push({ x, text: String(metres ? at / 100 : unit === 'mm' ? at * 10 : at), small: !isFull });
  }
  return marks;
}
