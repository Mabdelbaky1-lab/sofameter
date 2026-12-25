// Small pictures of materials. They are drawn on this device, one after the other, so that the list opens at once.
import { useEffect, useState } from 'react';
import type { MaterialDef } from '../../materials/library.ts';
import { Icon } from '../ui.tsx';

const drawn = new Map<string, string | null>();
const waiting: { def: MaterialDef; done(): void }[] = [];
let working = false;

async function work(): Promise<void> {
  if (working) return;
  working = true;
  try {
    const { materialThumb } = await import('./late.ts');
    while (waiting.length) {
      const { def, done } = waiting.shift()!;
      if (!drawn.has(def.id)) drawn.set(def.id, materialThumb(def));
      done();
      await new Promise(requestAnimationFrame);
    }
    // without a connection the plain colours stay, and the next list tries it again
  } catch { waiting.length = 0; } finally { working = false; }
}

/** Until its picture is there, a material is shown as its colour. Paint and glass have no picture. `color`: the one that was chosen for it. */
export function Swatch({ def, color = def.color }: { def: MaterialDef; color?: string }) {
  const [, setDone] = useState(false), picture = drawn.get(def.id);
  useEffect(() => {
    if (drawn.has(def.id)) return;
    const mine = { def, done: () => { setDone(true); } };
    waiting.push(mine);
    void work();
    return () => { if (waiting.includes(mine)) waiting.splice(waiting.indexOf(mine), 1); };
  }, [def]);
  return picture ? <img src={picture} alt="" draggable={false} /> : <span className="tone" style={{ background: color }}>{def.generator === 'custom' && <Icon name="picture" />}</span>;
}
