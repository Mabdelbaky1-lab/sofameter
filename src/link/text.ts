// Bytes as letters and digits, and the check sum. Only A-Z, a-z and 0-9: no app takes such a sign for the end of a link.

/** `counts[n]` is how many signs n bytes take. The last entry is a whole group; only the last group of a text is shorter. */
interface Script { signs: string; counts: readonly number[] }
const LETTERS: Script = { signs: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', counts: [0, 2, 3, 5, 6, 7, 9, 10, 11] };
const DIGITS: Script = { signs: '0123456789', counts: [0, 3, 5, 8, 10, 13, 15, 17] };

export const toSigns = (bytes: Uint8Array): string => write(bytes, LETTERS);
export const fromSigns = (text: string): Uint8Array | null => read(text, LETTERS);
export const toDigits = (bytes: Uint8Array): string => write(bytes, DIGITS);
export const fromDigits = (text: string): Uint8Array | null => read(text, DIGITS);

/**
 * The signs of a link, cut wherever something else stands between them. Messengers and mail programs put spaces, line
 * breaks and marks for the direction of writing into long links, as they are, as "%20", or as "%2520" when two of them
 * had their hands on it.
 */
export const piecesOf = (text: string): string[] => text
  .replace(/%(?:25)*([0-9a-f]{2})/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
  .match(/[0-9A-Za-z]+/g) ?? [];

/** Each group of bytes is one large number, written in the signs of the script. */
function write(bytes: Uint8Array, { signs, counts }: Script): string {
  const whole = counts.length - 1, base = BigInt(signs.length);
  let text = '';
  for (let i = 0; i < bytes.length; i += whole) {
    const group = bytes.subarray(i, i + whole);
    let number = 0n, part = '';
    for (const byte of group) number = number << 8n | BigInt(byte);
    for (; part.length < counts[group.length]; number /= base) part = signs[Number(number % base)] + part;
    text += part;
  }
  return text;
}

/** null when a sign does not belong there or a group cannot come from bytes. */
function read(text: string, { signs, counts }: Script): Uint8Array | null {
  const whole = counts[counts.length - 1], base = BigInt(signs.length), bytes: number[] = [];
  for (let i = 0; i < text.length; i += whole) {
    const group = text.slice(i, i + whole), count = counts.indexOf(group.length);
    let number = 0n;
    for (const sign of group) {
      const value = signs.indexOf(sign);
      if (value < 0) return null;
      number = number * base + BigInt(value);
    }
    if (count < 0 || number >> BigInt(8 * count)) return null;
    for (let k = count - 1; k >= 0; k--) bytes.push(Number(number >> BigInt(8 * k) & 255n));
  }
  return Uint8Array.from(bytes);
}

/** CRC-32 as in zip files. */
export function checkSum(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xedb88320 : c >>> 1; }
  return (c ^ 0xffffffff) >>> 0;
}
