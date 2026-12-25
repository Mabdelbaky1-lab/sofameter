// Who is asked first when several parts of the page want the same: the keys, or the hand in the picture. What came last lies on top.
import { useState } from 'react';

let count = 0;
/** A layer above everything that is there now. */
export const nextLayer = (): number => ++count;

/** The layer of a part, from its first drawing on. A card so lies above its place also when both appear at once: React draws the place first, but runs the effects of the card first. */
export const useLayer = (): number => useState(nextLayer)[0];

export function layers<T>() {
  const pile: { thing: T; layer: number }[] = [];
  return {
    /** The answer takes the thing away again. */
    add(thing: T, layer = nextLayer()): () => void {
      const mine = { thing, layer };
      pile.push(mine);
      pile.sort((a, b) => b.layer - a.layer);
      return () => { const at = pile.indexOf(mine); if (at >= 0) pile.splice(at, 1); };
    },
    fromTop: (): T[] => pile.map(({ thing }) => thing),
  };
}
