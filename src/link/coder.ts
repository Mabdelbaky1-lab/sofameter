// Writes the numbers, texts and lists of a home as bytes, and reads them again.
//
// home.ts describes the whole home once, and that description runs in both directions: the writer takes the value it
// is given and hands it back, the reader takes no notice of what it is given and hands back what it finds. So writing
// and reading can never drift apart.

export interface Coder {
  /** A whole number from 0 on. */
  uint(v?: number): number;
  /** A whole number, also below 0. */
  int(v?: number): number;
  /** A number with a fixed count of steps per unit, for example 0.35 with 1000 steps. */
  part(steps: number, v?: number): number;
  text(v?: string): string | undefined;
  /** "#a3b18a" */
  colour(v?: string): string;
  /** A name out of a list that only ever grows. A name that is not in the list is written out. */
  one(list: readonly string[], v?: string): string;
  /** A point of the plan, as the way from the point before. */
  at(v?: readonly number[]): [x: number, y: number];
  /** `each` gets the entry, when there is one to write, and its number, which begins with 1. */
  list<T>(v: readonly T[] | undefined, each: (v: T | undefined, n: number) => T): T[];
}

/** More than any home has: a name has at most 60 signs, and no sign takes more than 4 bytes. */
const LIST_MAX = 2000, TEXT_MAX = 400;

export class Writer implements Coder {
  private out: number[] = [];
  private texts: string[] = [];
  private pen: [x: number, y: number] = [0, 0];

  bytes(): Uint8Array { return Uint8Array.from(this.out); }

  /** Seven bits in each byte, the small ones first. The eighth bit says that more follow. */
  uint(v = 0): number {
    let n = Math.round(v);
    if (!(n >= 0 && n <= Number.MAX_SAFE_INTEGER)) throw new Error(`not a number for a link: ${v}`);
    for (; n > 127; n = Math.floor(n / 128)) this.out.push((n % 128) + 128);
    this.out.push(n);
    return v;
  }
  /** 0, -1, 1, -2, 2 become 0, 1, 2, 3, 4, so that small numbers stay short below 0 as well. */
  int(v = 0): number {
    const n = Math.round(v);
    this.uint(n < 0 ? -2 * n - 1 : 2 * n);
    return v;
  }
  part(steps: number, v = 0): number {
    this.int(v * steps);
    return v;
  }
  /** 0 is no text, 1 a new one, and from 2 on it is one of the texts before. */
  text(v?: string): string | undefined {
    if (!v) { this.uint(0); return undefined; }
    const known = this.texts.indexOf(v);
    if (known >= 0) { this.uint(known + 2); return v; }
    const bytes = new TextEncoder().encode(v);
    this.uint(1); this.uint(bytes.length); this.out.push(...bytes);
    this.texts.push(v);
    return v;
  }
  colour(v = '#000000'): string {
    const n = parseInt(v.slice(1), 16);
    this.out.push(n >> 16 & 255, n >> 8 & 255, n & 255);
    return v;
  }
  one(list: readonly string[], v = list[0]): string {
    const place = list.indexOf(v) + 1;
    this.uint(place);
    if (!place) this.text(v);
    return v;
  }
  at([x, y]: readonly number[] = [0, 0]): [number, number] {
    this.int(x - this.pen[0]); this.int(y - this.pen[1]);
    this.pen = [x, y];
    return this.pen;
  }
  list<T>(v: readonly T[] = [], each: (v: T | undefined, n: number) => T): T[] {
    this.uint(v.length);
    return v.map((one, i) => each(one, i + 1));
  }
}

/** Throws when the bytes do not fit: nothing in them is trusted. */
export class Reader implements Coder {
  private i = 0;
  private texts: string[] = [];
  private pen: [x: number, y: number] = [0, 0];
  private bytes: Uint8Array;
  constructor(bytes: Uint8Array) { this.bytes = bytes; }

  atEnd(): boolean { return this.i === this.bytes.length; }
  private byte(): number {
    if (this.atEnd()) throw new Error('too short');
    return this.bytes[this.i++];
  }

  uint(): number {
    let n = 0;
    // eight bytes hold every whole number that can be told from its neighbours
    for (let place = 1; place <= 128 ** 7; place *= 128) {
      const b = this.byte();
      n += (b & 127) * place;
      if (b < 128 && n <= Number.MAX_SAFE_INTEGER) return n;
    }
    throw new Error('number too long');
  }
  int(): number {
    const n = this.uint();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  }
  part(steps: number): number { return this.int() / steps; }
  text(): string | undefined {
    const which = this.uint();
    if (which === 0) return undefined;
    if (which > 1) {
      const known = this.texts[which - 2];
      if (known === undefined) throw new Error('unknown text');
      return known;
    }
    const length = this.uint();
    if (length > TEXT_MAX || this.i + length > this.bytes.length) throw new Error('text too long');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(this.bytes.subarray(this.i, this.i += length));
    this.texts.push(text);
    return text;
  }
  colour(): string { return `#${[this.byte(), this.byte(), this.byte()].map(b => b.toString(16).padStart(2, '0')).join('')}`; }
  one(list: readonly string[]): string {
    const place = this.uint(), name = place ? list[place - 1] : this.text();
    if (name === undefined) throw new Error('unknown name');
    return name;
  }
  at(): [number, number] {
    this.pen = [this.pen[0] + this.int(), this.pen[1] + this.int()];
    return this.pen;
  }
  list<T>(_: readonly T[] | undefined, each: (v: T | undefined, n: number) => T): T[] {
    const count = this.uint();
    if (count > LIST_MAX) throw new Error('list too long');
    return Array.from({ length: count }, (_, i) => each(undefined, i + 1));
  }
}
