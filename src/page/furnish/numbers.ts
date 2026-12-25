// Typed numbers that are no lengths: a price, an angle.

/** "1,250.50" and "1.250,50", also in Arabic digits: as people write them here and elsewhere. null: this is no number. */
export function readNumber(text: string): number | null {
  const plain = text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, digit => String(digit.charCodeAt(0) & 15)).replace(/[\s\u00b0]/g, '').replace('\u2212', '-').replace(/\u066b/g, '.').replace(/\u066c/g, ',');
  const last = Math.max(plain.lastIndexOf('.'), plain.lastIndexOf(',')), sign = plain[last], tail = plain.length - last - 1;
  // the same sign with three digits behind it, or used twice, only makes a long number easier to read
  const groups = last < 0 || (!plain.includes(sign === '.' ? ',' : '.') && (tail === 3 || plain.indexOf(sign!) !== last));
  const whole = groups ? plain : plain.slice(0, last), rest = groups ? '' : plain.slice(last + 1);
  if (!/^-?(\d+|\d{1,3}([.,]\d{3})+)?$/.test(whole) || !/^\d*$/.test(rest) || !/\d/.test(whole + rest)) return null;
  return Number(`${whole.replace(/[.,]/g, '')}.${rest}`);
}
