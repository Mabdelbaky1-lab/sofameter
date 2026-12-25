// Text as a square code (a QR code), written after the standard ISO/IEC 18004: correction level L, versions 1 to 25.
//
// The steps, in the order of this file: the text becomes codewords of 8 bits; they are cut into blocks, and each block
// gets more codewords that repair damage; all of them are laid in a zigzag around the fixed patterns; and of eight
// masks the one is taken that leaves the calmest picture.

/** A piece of the text: three digits take 10 bits, everything else 8 bits for each byte. */
export interface Part { kind: 'digits' | 'bytes'; text: string }

/** Table 9, level L, from version 1 on: how many codewords repair a block, and how many blocks there are. */
const REPAIR = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26];
const BLOCKS = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12];

/** The squares row by row, true is dark, in the smallest version that holds the text. Null when `most` is too small for it. */
export function squaresOf(parts: readonly Part[], most: number): boolean[][] | null {
  for (let version = 1; version <= most; version++) {
    const board = emptyBoard(version), free = zigzag(board), count = free.length >> 3;
    const data = codewords(parts, version, count - REPAIR[version - 1] * BLOCKS[version - 1]);
    if (data) return calmest(board, free, withRepair(data, version, count));
  }
  return null;
}

// ---------- the text ----------

/** `room` codewords with all parts, the end, and a filling. Null when the parts do not fit in. */
function codewords(parts: readonly Part[], version: number, room: number): number[] | null {
  const bits: number[] = [], put = (value: number, count: number) => { for (let i = count - 1; i >= 0; i--) bits.push(value >> i & 1); };
  for (const { kind, text } of parts) {
    if (kind === 'digits') {
      put(0b0001, 4); put(text.length, version < 10 ? 10 : 12);
      for (let i = 0; i < text.length; i += 3) { const group = text.slice(i, i + 3); put(Number(group), 1 + 3 * group.length); }
    } else {
      const bytes = new TextEncoder().encode(text);
      put(0b0100, 4); put(bytes.length, version < 10 ? 8 : 16);
      for (const byte of bytes) put(byte, 8);
    }
  }
  if (bits.length > room * 8) return null;
  put(0, Math.min(4, room * 8 - bits.length));
  put(0, -bits.length & 7);
  const words: number[] = [];
  for (let i = 0; i < bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let filling = 0xec; words.length < room; filling ^= 0xec ^ 0x11) words.push(filling);
  return words;
}

// ---------- repair ----------

/** Cuts the data into blocks and mixes them, so that one stain on the paper hurts every block a little and none of them much. */
function withRepair(data: readonly number[], version: number, count: number): number[] {
  const blocks = BLOCKS[version - 1], repair = REPAIR[version - 1], length = Math.floor(count / blocks), longer = count % blocks;
  const cut: number[][] = [];
  let at = 0;
  // when it does not come out even, the last blocks are one codeword longer
  for (let n = 0; n < blocks; n++) cut.push(data.slice(at, at += length - repair + (n < blocks - longer ? 0 : 1)));
  const divisor = divisorOf(repair);
  return [...mixed(cut), ...mixed(cut.map(block => restOf(block, divisor)))];
}

/** The first codeword of every block, then the second of every block, and so on. */
const mixed = (blocks: readonly number[][]): number[] =>
  Array.from({ length: Math.max(...blocks.map(b => b.length)) }, (_, n) => blocks.flatMap(b => b.slice(n, n + 1))).flat();

/** Multiplies in the field of 256 numbers that the standard counts in: adding is "either or", and nothing is ever above 255. */
function times(a: number, b: number): number {
  let product = 0;
  for (; b; b >>= 1) { if (b & 1) product ^= a; a = a << 1 ^ (a & 128 ? 0x11d : 0); }
  return product;
}

/** The factors of (x - 1)(x - 2)(x - 4)(x - 8)... with `count` brackets, from the highest power down, without the leading 1. */
function divisorOf(count: number): number[] {
  let factors = [1];
  for (let n = 0, root = 1; n < count; n++, root = times(root, 2)) factors = [...factors, 0].map((f, k) => f ^ times(factors[k - 1] ?? 0, root));
  return factors.slice(1);
}

/** The rest of a long division: the codewords that make the block divisible. A reader finds damage because it no longer is. */
function restOf(block: readonly number[], divisor: readonly number[]): number[] {
  let rest = divisor.map(() => 0);
  for (const word of block) { const lead = word ^ rest[0]; rest = divisor.map((f, k) => (rest[k + 1] ?? 0) ^ times(f, lead)); }
  return rest;
}

// ---------- the board ----------

/** The squares row by row. undefined: free for data. */
type Board = (boolean | undefined)[][];

/** The board of a version with everything that is the same in each code. The places of the format are taken, but still light. */
function emptyBoard(version: number): Board {
  const size = 17 + 4 * version, last = size - 7, board: Board = Array.from({ length: size }, () => Array<undefined>(size).fill(undefined));
  const put = (x: number, y: number, dark: boolean) => { if (board[y] && x >= 0 && x < size) board[y][x] = dark; };
  /** Squares around a centre. `light` names the rings that are light, counted from the centre. */
  const rings = (x: number, y: number, most: number, light: readonly number[]) => {
    for (let dy = -most; dy <= most; dy++) for (let dx = -most; dx <= most; dx++) put(x + dx, y + dy, !light.includes(Math.max(Math.abs(dx), Math.abs(dy))));
  };
  // the dotted lines that show how large a square is
  for (let i = 0; i < size; i++) { put(i, 6, i % 2 === 0); put(6, i, i % 2 === 0); }
  // the three large patterns, and the small ones in even steps from the far corner on, but not where a large one is
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) rings(x, y, 4, [2, 4]);
  const steps = version < 2 ? 0 : Math.floor(version / 7) + 1, step = 2 * Math.ceil((last - 6) / steps / 2);
  const centres = [6, ...Array.from({ length: steps }, (_, n) => last - n * step)];
  for (const x of centres) for (const y of centres) if (Math.min(x, y) > 6 || ![6, last].includes(Math.max(x, y))) rings(x, y, 2, [1]);
  writeFormat(board, 0, false);
  put(8, size - 8, true);
  if (version > 6) {
    const bits = protect(version, 0x1f25);
    for (let i = 0; i < 18; i++) { const x = size - 11 + i % 3, y = Math.floor(i / 3), dark = (bits >> i & 1) === 1; put(x, y, dark); put(y, x, dark); }
  }
  return board;
}

/** Level and mask, 15 bits, twice: around the corner at the top left, and shared between the two others. */
function writeFormat(board: Board, mask: number, visible = true): void {
  const size = board.length, bits = visible ? protect(0b01 << 3 | mask, 0x537) ^ 0x5412 : 0, line = [0, 1, 2, 3, 4, 5, 7, 8];
  for (let i = 0; i < 15; i++) {
    const dark = (bits >> i & 1) === 1;
    if (i < 8) { board[line[i]][8] = dark; board[8][size - 1 - i] = dark; }
    else { board[8][line[14 - i]] = dark; board[size - 15 + i][8] = dark; }
  }
}

/** A number and behind it the rest of a division, so that a reader can repair it. */
function protect(value: number, divisor: number): number {
  const length = 31 - Math.clz32(divisor);
  let rest = value << length;
  while (rest >> length) rest ^= divisor << Math.clz32(divisor) - Math.clz32(rest);
  return value << length | rest;
}

/** The free squares in the order of the data: two columns at a time from the right, up and down by turns. */
function zigzag(board: Board): [x: number, y: number][] {
  const size = board.length, free: [number, number][] = [];
  let up = true;
  // the column of the dotted line is left out of the pairs
  for (let right = size - 1; right > 0; right -= right === 8 ? 3 : 2, up = !up) {
    for (let n = 0; n < size; n++) for (const x of [right, right - 1]) { const y = up ? size - 1 - n : n; if (board[y][x] === undefined) free.push([x, y]); }
  }
  return free;
}

// ---------- the mask ----------

/** Table 10: which squares a mask turns around. */
const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  x => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => x * y % 6 === 0,
  (x, y) => x * y % 6 < 3,
  (x, y) => (x + y + x * y % 3) % 2 === 0,
];

/** The finished code with the mask that disturbs a reader least. */
function calmest(board: Board, free: readonly [number, number][], words: readonly number[]): boolean[][] {
  let best: boolean[][] = [], fewest = Infinity;
  MASKS.forEach((turned, mask) => {
    const rows = board.map(row => row.map(dark => dark ?? false));
    free.forEach(([x, y], i) => { rows[y][x] = ((words[i >> 3] ?? 0) >> (7 - i % 8) & 1) === 1 !== turned(x, y); });
    writeFormat(rows, mask);
    const points = disturbance(rows);
    if (points < fewest) { fewest = points; best = rows; }
  });
  return best;
}

/** Table 11: points for long runs, for blocks of two by two, for what looks like a corner, and for too much dark or light. */
function disturbance(rows: readonly boolean[][]): number {
  const size = rows.length, area = size * size, dark = rows.flat().filter(Boolean).length;
  let points = 10 * Math.floor(Math.abs(20 * dark - 10 * area) / area);
  for (const line of [...rows, ...rows.map((_, x) => rows.map(row => row[x]))].map(squares => squares.map(Number).join(''))) {
    for (const [run] of line.matchAll(/0{5,}|1{5,}/g)) points += run.length - 2;
    const edged = `0000${line}0000`;
    for (let i = edged.indexOf('1011101'); i >= 0; i = edged.indexOf('1011101', i + 1)) if (edged.startsWith('0000', i - 4) || edged.startsWith('0000', i + 7)) points += 40;
  }
  for (let y = 1; y < size; y++) for (let x = 1; x < size; x++) if (rows[y][x] === rows[y - 1][x] && rows[y][x] === rows[y][x - 1] && rows[y][x] === rows[y - 1][x - 1]) points += 3;
  return points;
}
