/** A pile that always gives back the item with the smallest key first. */
export class Heap<T> {
  private keys: number[] = [];
  private items: T[] = [];

  push(key: number, item: T): void {
    let i = this.keys.length;
    for (; i > 0; ) {
      const up = (i - 1) >> 1;
      if (this.keys[up] <= key) break;
      this.keys[i] = this.keys[up]; this.items[i] = this.items[up];
      i = up;
    }
    this.keys[i] = key; this.items[i] = item;
  }

  pop(): T | undefined {
    const first = this.items[0], key = this.keys.pop(), item = this.items.pop(), n = this.keys.length;
    if (key === undefined || item === undefined || n === 0) return first;
    let i = 0;
    for (;;) {
      let kid = 2 * i + 1;
      if (kid + 1 < n && this.keys[kid + 1] < this.keys[kid]) kid++;
      if (kid >= n || this.keys[kid] >= key) break;
      this.keys[i] = this.keys[kid]; this.items[i] = this.items[kid];
      i = kid;
    }
    this.keys[i] = key; this.items[i] = item;
    return first;
  }
}
