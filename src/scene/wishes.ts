/** What somebody wants to be different for a while. Each wish can be taken back on its own, in any order. */
export class Wishes<T> {
  private list: { wish: T }[] = [];
  private changed: () => void;

  constructor(changed: () => void) { this.changed = changed; }

  /** The function that comes back takes the wish back. */
  add(wish: T): () => void {
    const entry = { wish };
    this.list.push(entry); this.changed();
    return () => { const at = this.list.indexOf(entry); if (at >= 0) { this.list.splice(at, 1); this.changed(); } };
  }

  /** The one that counts when only one can be fulfilled. */
  get last(): T | null { return this.list[this.list.length - 1]?.wish ?? null; }

  some(test: (wish: T) => boolean): boolean { return this.list.some(e => test(e.wish)); }
}
