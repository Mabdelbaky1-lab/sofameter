// Reads and writes the numbers, texts and lists of a home in a link.
//
// One function describes the whole home (home.ts) and runs in both directions: the writer takes the value it is given
// and hands it back, the reader ignores what it is given and hands back what it finds. So writing and reading can
// never drift apart.

export interface Coder {
  readonly writes: boolean;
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
  at(v?: readonly number[]): [number, number];
  list<T>(v: readonly T[] | undefined, each: (v?: T) => T): T[];
}

export class BadLink extends Error {}

const LIST_MAX = 2000, TEXT_MAX = 400;

export class Writer implements Coder {
  readonly writes = true;
  private out: number[] = [];
  private texts: string[] = [];
  private pen: [number, number] = [0, 0];

  uint(v = 0): number {
    let n = Math.round(v);
    if (!(n >= 0 && n <= Number.MAX_SAFE_INTEGER)) throw new BadLink(`not a number for a link: ${v}`);
    for (; n > 127; n = Math.floor(n / 128)) this.out.push((n % 128) + 128);
    this.out.push(n);
    return v;
  }
  int(v = 0): number { const n = Math.round(v); this.uint(n < 0 ? -2 * n - 1 : 2 * n); return v; }
  part(steps: number, v = 0): number { this.int(v * steps); return v; }
  text(v?: string): string | undefined {
    if (!v) { this.uint(0); return undefined; }
    const known = this.texts.indexOf(v);
    if (known >= 0) { this.uint(known + 2); return v; }
    const bytes = new TextEncoder().encode(v);
    if (bytes.length > TEXT_MAX) throw new BadLink('text too long');
    this.uint(1); this.uint(bytes.length); this.out.push(...bytes); this.texts.push(v);
    return v;
  }
  colour(v = '#000000'): string { const n = parseInt(v.slice(1), 16); this.out.push(n >> 16 & 255, n >> 8 & 255, n & 255); return v; }
  one(list: readonly string[], v = list[0]): string { const i = list.indexOf(v); this.uint(i + 1); if (i < 0) this.text(v); return v; }
  at(v: readonly number[] = [0, 0]): [number, number] { this.int(v[0] - this.pen[0]); this.int(v[1] - this.pen[1]); return (this.pen = [v[0], v[1]]); }
  list<T>(v: readonly T[] | undefined, each: (v?: T) => T): T[] { const all = v ?? []; this.uint(all.length); return all.map(one => each(one)); }
  bytes(): Uint8Array { return Uint8Array.from(this.out); }
}

export class Reader implements Coder {
  readonly writes = false;
  private i = 0;
  private texts: string[] = [];
  private pen: [number, number] = [0, 0];
  private bytes: Uint8Array;
  constructor(bytes: Uint8Array) { this.bytes = bytes; }

  private byte(): number { if (this.i >= this.bytes.length) throw new BadLink('too short'); return this.bytes[this.i++]; }
  uint(): number {
    let n = 0;
    for (let place = 1; ; place *= 128) {
      const b = this.byte();
      n += (b & 127) * place;
      if (n > Number.MAX_SAFE_INTEGER) throw new BadLink('number too long');
      if (b < 128) return n;
    }
  }
  int(): number { const n = this.uint(); return n % 2 ? -(n + 1) / 2 : n / 2; }
  part(steps: number): number { return this.int() / steps; }
  text(): string | undefined {
    const k = this.uint();
    if (k === 0) return undefined;
    if (k > 1) { const known = this.texts[k - 2]; if (known === undefined) throw new BadLink('unknown text'); return known; }
    const length = this.uint();
    if (length > TEXT_MAX || this.i + length > this.bytes.length) throw new BadLink('text too long');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(this.bytes.subarray(this.i, this.i += length));
    this.texts.push(text);
    return text;
  }
  colour(): string { return `#${[this.byte(), this.byte(), this.byte()].map(b => b.toString(16).padStart(2, '0')).join('')}`; }
  one(list: readonly string[]): string {
    const i = this.uint();
    const name = i ? list[i - 1] : this.text();
    if (name === undefined) throw new BadLink('unknown name');
    return name;
  }
  at(): [number, number] { return (this.pen = [this.pen[0] + this.int(), this.pen[1] + this.int()]); }
  list<T>(_: readonly T[] | undefined, each: (v?: T) => T): T[] {
    const count = this.uint();
    if (count > LIST_MAX) throw new BadLink('list too long');
    return Array.from({ length: count }, () => each());
  }
  atEnd(): boolean { return this.i === this.bytes.length; }
}
