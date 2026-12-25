// A second reader for the square codes, only for the tests. It is written from the standard, ISO/IEC 18004, and not from
// src/link/squares.ts: what is calculated there is looked up here in the tables of the standard, so no mistake is made twice.
// It knows what our codes use: level L, versions 1 to 25, parts in bytes and parts in digits.
//
// Rows and columns are counted from the top left square, as in the standard: i is the row, j the column.

/** Table 9, level L, versions 1 to 25: correction codewords in each block, then how many blocks with how many codewords of data. */
const BLOCKS = [
  [7, 1, 19], [10, 1, 34], [15, 1, 55], [20, 1, 80], [26, 1, 108], [18, 2, 68], [20, 2, 78], [24, 2, 97], [30, 2, 116], [18, 2, 68, 2, 69],
  [20, 4, 81], [24, 2, 92, 2, 93], [26, 4, 107], [30, 3, 115, 1, 116], [22, 5, 87, 1, 88], [24, 5, 98, 1, 99], [28, 1, 107, 5, 108], [30, 5, 120, 1, 121], [28, 3, 113, 4, 114], [28, 3, 107, 5, 108],
  [28, 4, 116, 4, 117], [28, 2, 111, 7, 112], [30, 4, 121, 5, 122], [30, 6, 117, 4, 118], [26, 8, 106, 4, 107],
];
/** Table 1: how many squares are left over when all codewords are placed. */
const LEFT_OVER = [0, 7, 7, 7, 7, 7, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4];
/** Table E.1: the rows and columns in which the small alignment patterns have their centres. */
const CENTRES = [
  [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
  [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110],
];
/** Table C.1: what stands beside the big patterns for level L and the masks 0 to 7. */
const FORMATS = [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976];
/** Table D.1: how the versions 7 to 25 are written into the code. */
const VERSIONS = [
  0x07c94, 0x085bc, 0x09a99, 0x0a4d3, 0x0bbf6, 0x0c762, 0x0d847, 0x0e60d, 0x0f928, 0x10b78,
  0x1145d, 0x12a17, 0x13532, 0x149a6, 0x15683, 0x168c9, 0x177ec, 0x18ec4, 0x191e1,
];
/** Table 10: the squares that a mask turns around. */
const MASKS = [
  (i, j) => (i + j) % 2 === 0,
  i => i % 2 === 0,
  (i, j) => j % 3 === 0,
  (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
  (i, j) => (i * j) % 2 + (i * j) % 3 === 0,
  (i, j) => ((i * j) % 2 + (i * j) % 3) % 2 === 0,
  (i, j) => ((i + j) % 2 + (i * j) % 3) % 2 === 0,
];

/**
 * Reads a code and says how it was written.
 * `wrong` counts the squares of the fixed patterns that are not as in the standard, `repaired` the codewords that had to be corrected.
 * Throws when it cannot be read.
 */
export function readCode(code) {
  const { version, at, fixed, mask, squares } = lookAt(code);
  const { data, repaired } = readBlocks(squares.map(([i, j]) => at(i, j) !== MASKS[mask](i, j)), version);
  return { ...readParts(data, version), version, mask, repaired, wrong: [...fixed].filter(([place, black]) => at(...place.split(',').map(Number)) !== black).length };
}

/** 7.8.3: how hard to read the code would be with each of the eight masks, in points. The writer has to take the one with the fewest. */
export function pointsOfMasks(code) {
  const { size, at, places, mask, squares } = lookAt(code);
  return MASKS.map((turned, n) => {
    const rows = Array.from({ length: size }, (_, i) => Array.from({ length: size }, (_, j) => at(i, j)));
    for (const [i, j] of squares) if (MASKS[mask](i, j) !== turned(i, j)) rows[i][j] = !rows[i][j];
    for (const copy of places) copy.forEach(([i, j], bit) => { rows[i][j] = (FORMATS[n] >> (14 - bit) & 1) === 1; });
    return pointsOf(rows, size);
  });
}

/** What can be said about a code before its data is read. */
function lookAt({ size, dark }) {
  const version = (size - 17) / 4;
  if (!BLOCKS[version - 1]) throw new Error(`no version has ${size} squares in a row`);
  const at = (i, j) => dark(j, i), fixed = fixedSquares(version, size);
  const { places, mask } = readFormat(at, size), written = version < 7 ? [] : versionPlaces(size);
  for (const copy of written) if (distance(bitsAt(at, copy), VERSIONS[version - 7]) > 3) throw new Error('the version is written wrong');
  const known = new Set([...fixed.keys(), ...[...places, ...written].flat().map(key)]);
  return { version, size, at, fixed, places, mask, squares: dataSquares(size, known) };
}

const key = ([i, j]) => `${i},${j}`;
const bitsAt = (at, places) => places.reduce((n, [i, j]) => n * 2 + (at(i, j) ? 1 : 0), 0);
/** In how many bits two numbers differ. */
const distance = (a, b) => (a ^ b).toString(2).replaceAll('0', '').length;

// ---------- the squares that are not data ----------

/** 6.3: the patterns that are the same in every code of this size, as "row,column" with dark or light. */
function fixedSquares(version, size) {
  const squares = new Map(), put = (i, j, black) => { if (i >= 0 && j >= 0 && i < size && j < size) squares.set(key([i, j]), black); };
  // rings around a centre: a list of what each ring looks like, from the inside out
  const rings = (i, j, looks) => {
    for (let y = 1 - looks.length; y < looks.length; y++) for (let x = 1 - looks.length; x < looks.length; x++) put(i + y, j + x, looks[Math.max(Math.abs(y), Math.abs(x))]);
  };
  // the timing pattern: one row and one column, dark and light by turns
  for (let n = 0; n < size; n++) { put(6, n, n % 2 === 0); put(n, 6, n % 2 === 0); }
  const centres = CENTRES[version - 1], last = size - 7;
  for (const i of centres) for (const j of centres) if (!((i === 6 && j === 6) || (i === 6 && j === last) || (i === last && j === 6))) rings(i, j, [true, false, true]);
  // the three big patterns, each with a light edge around it
  for (const [i, j] of [[3, 3], [3, size - 4], [size - 4, 3]]) rings(i, j, [true, true, false, true, false]);
  put(size - 8, 8, true);
  return squares;
}

/** 7.9: the format stands there twice, the highest bit first. */
function readFormat(at, size) {
  const places = [
    [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]],
    [...[1, 2, 3, 4, 5, 6, 7].map(n => [size - n, 8]), ...[8, 7, 6, 5, 4, 3, 2, 1].map(n => [8, size - n])],
  ];
  const [best] = places.flatMap(copy => FORMATS.map((format, mask) => ({ mask, off: distance(bitsAt(at, copy), format) }))).sort((a, b) => a.off - b.off);
  if (best.off > 3) throw new Error('the format cannot be read, or the code is not of level L');
  return { places, mask: best.mask };
}

/** 7.10: the version stands there twice, the highest bit first: top right, and turned at the bottom left. */
function versionPlaces(size) {
  const right = [5, 4, 3, 2, 1, 0].flatMap(i => [size - 9, size - 10, size - 11].map(j => [i, j]));
  return [right, right.map(([i, j]) => [j, i])];
}

/** 7.7.3: all other squares in the order of the data: two columns at a time from the right, up and down by turns, never in column 6. */
function dataSquares(size, known) {
  const squares = [];
  let up = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let n = 0; n < size; n++) for (const j of [right, right - 1]) { const place = [up ? size - 1 - n : n, j]; if (!known.has(key(place))) squares.push(place); }
    up = !up;
  }
  return squares;
}

/** Table 11: runs of five and more, blocks of two by two, what looks like a corner, and too much dark or light. */
function pointsOf(rows, size) {
  const corner = [true, false, true, true, true, false, true], light = (line, from) => [0, 1, 2, 3].every(n => !line[from + n]);
  let points = 0, black = 0;
  for (const line of [...rows, ...rows.map((_, j) => rows.map(row => row[j]))]) {
    for (let n = 0, run = 1; n < size; n++, run++) if (line[n] !== line[n + 1]) { if (run >= 5) points += 3 + run - 5; run = 0; }
    for (let n = 0; n <= size - 7; n++) if (corner.every((c, k) => c === line[n + k]) && (light(line, n - 4) || light(line, n + 7))) points += 40;
  }
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
    if (rows[i][j]) black++;
    if (i && j && new Set([rows[i][j], rows[i - 1][j], rows[i][j - 1], rows[i - 1][j - 1]]).size === 1) points += 3;
  }
  return points + 10 * Math.floor(Math.abs((black / size ** 2) * 100 - 50) / 5);
}

// ---------- codewords ----------

/** 7.6: puts the blocks together again, corrects each of them, and gives back the data. */
function readBlocks(bits, version) {
  const [correction, ...groups] = BLOCKS[version - 1], blocks = [];
  for (let g = 0; g < groups.length; g += 2) for (let n = 0; n < groups[g]; n++) blocks.push({ length: groups[g + 1], words: [] });
  const count = blocks.reduce((sum, b) => sum + b.length + correction, 0);
  if (bits.length !== count * 8 + LEFT_OVER[version - 1]) throw new Error(`${bits.length} squares for ${count} codewords`);
  const words = Array.from({ length: count }, (_, n) => bits.slice(n * 8, n * 8 + 8).reduce((sum, bit) => sum * 2 + (bit ? 1 : 0), 0));
  const longest = Math.max(...blocks.map(b => b.length));
  let next = 0;
  for (let n = 0; n < longest; n++) for (const b of blocks) if (n < b.length) b.words.push(words[next++]);
  for (let n = 0; n < correction; n++) for (const b of blocks) b.words.push(words[next++]);
  const repaired = blocks.reduce((sum, b) => sum + correct(b.words, correction), 0);
  return { data: blocks.flatMap(b => b.words.slice(0, b.length)), repaired };
}

// Numbers from 0 to 255 in which every division works out: adding is "either or", and all but 0 are powers of 2 (7.5.2).
const POWER = [], LOG = [];
for (let n = 0, v = 1; n < 255; n++) { POWER[n] = v; LOG[v] = n; v *= 2; if (v > 255) v ^= 0b100011101; }
const times = (a, b) => (a && b ? POWER[(LOG[a] + LOG[b]) % 255] : 0);
/** The value of a polynomial, given by its factors with the highest power first. */
const valueAt = (factors, x) => factors.reduce((sum, f) => times(sum, x) ^ f, 0);

/** Annex B: finds and corrects the wrong codewords of a block. Gives back how many there were. */
function correct(words, correction) {
  const sums = () => Array.from({ length: correction }, (_, n) => valueAt(words, POWER[n])), s = sums();
  if (s.every(v => v === 0)) return 0;
  for (let count = Math.floor(correction / 2); count > 0; count--) {
    // the places of the errors are the solutions of a polynomial, whose factors come from the sums
    const factors = solve(Array.from({ length: count }, (_, n) => s.slice(n, n + count + 1)));
    if (!factors) continue;
    const locator = [1, ...factors.reverse()], places = words.map((_, n) => n).filter(n => valueAt(locator, POWER[words.length - 1 - n]) === 0);
    const errors = places.length === count && solve(Array.from({ length: count }, (_, n) => [...places.map(p => POWER[(words.length - 1 - p) * n % 255]), s[n]]));
    if (!errors) break;
    places.forEach((p, n) => { words[p] ^= errors[n]; });
    if (sums().every(v => v === 0)) return count;
    break;
  }
  throw new Error('too many wrong squares');
}

/** Solves equations: each row holds the factors and then the sum. Null when there is not exactly one answer. */
function solve(rows) {
  for (let c = 0; c < rows.length; c++) {
    const found = rows.findIndex((row, r) => r >= c && row[c] !== 0);
    if (found < 0) return null;
    [rows[c], rows[found]] = [rows[found], rows[c]];
    const down = POWER[(255 - LOG[rows[c][c]]) % 255], first = rows[c] = rows[c].map(v => times(v, down));
    rows.forEach((row, r) => { if (r !== c) rows[r] = row.map((v, n) => v ^ times(row[c], first[n])); });
  }
  return rows.map(row => row.at(-1));
}

// ---------- what the data says ----------

/** 7.4: the parts of the text, the end, and what fills up the rest. */
function readParts(data, version) {
  const room = data.length * 8, parts = [];
  let at = 0;
  const take = count => { if (at + count > room) throw new Error('the data ends too early'); let n = 0; for (; count > 0; count--, at++) n = n * 2 + (data[at >> 3] >> (7 - at % 8) & 1); return n; };
  for (;;) {
    const kind = take(Math.min(4, room - at));   // an end that does not fit in is cut off
    if (kind === 0) break;
    if (kind === 0b0001) {
      let text = '';
      for (let left = take(version < 10 ? 10 : 12); left > 0; left -= 3) {
        const digits = Math.min(left, 3), number = String(take([0, 4, 7, 10][digits]));
        if (number.length > digits) throw new Error(`${number} is not ${digits} digits`);
        text += number.padStart(digits, '0');
      }
      parts.push({ kind: 'digits', text });
    } else if (kind === 0b0100) parts.push({ kind: 'bytes', text: Array.from({ length: take(version < 10 ? 8 : 16) }, () => String.fromCharCode(take(8))).join('') });
    else throw new Error(`a part of the kind ${kind}`);
  }
  if (take((8 - at % 8) % 8) !== 0) throw new Error('the last codeword is not filled up with zeros');
  for (let n = 0; at < room; n++) if (take(8) !== [0b11101100, 0b00010001][n % 2]) throw new Error('the rest is not filled up as it should be');
  return { text: parts.map(p => p.text).join(''), parts };
}
