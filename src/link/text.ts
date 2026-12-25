// Bytes as letters and digits, and the check sum. Only A-Z, a-z and 0-9: no app takes such a character for the end of a link.
const SIGNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', VALUE = new Map(Array.from(SIGNS, (c, i) => [c, i]));
/** 8 bytes become 11 signs. The last group is shorter: 1 byte 2 signs, 2 bytes 3, and so on. */
const SIGNS_FOR = [0, 2, 3, 5, 6, 7, 9, 10, 11];

export function toSigns(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 8) {
    const group = bytes.subarray(i, i + 8);
    let n = 0n, part = '';
    for (const b of group) n = n << 8n | BigInt(b);
    for (let k = 0; k < SIGNS_FOR[group.length]; k++) { part = SIGNS[Number(n % 62n)] + part; n /= 62n; }
    out += part;
  }
  return out;
}

/** null when a sign does not belong there or a group cannot come from bytes. */
export function fromSigns(text: string): Uint8Array | null {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 11) {
    const group = text.slice(i, i + 11), count = SIGNS_FOR.indexOf(group.length);
    if (count < 1) return null;
    let n = 0n;
    for (const c of group) { const v = VALUE.get(c); if (v === undefined) return null; n = n * 62n + BigInt(v); }
    if (n >> BigInt(8 * count)) return null;
    for (let k = count - 1; k >= 0; k--) out.push(Number(n >> BigInt(8 * k) & 255n));
  }
  return Uint8Array.from(out);
}

/** CRC-32 as in zip files. */
export function checkSum(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xedb88320 : c >>> 1; }
  return (c ^ 0xffffffff) >>> 0;
}
