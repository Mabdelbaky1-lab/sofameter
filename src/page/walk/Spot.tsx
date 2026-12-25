// The ring on the floor: where a click leads, or where somebody is walking to. It lies there as if it were painted on the floor.
import { useLayoutEffect, useRef } from 'react';
import type { PageStudio, XY } from '../../scene/page.ts';

/** Pixels. Far away it stays large enough to be seen, and close by its line does not grow any more. */
const SMALLEST = 14, LINE = { from: 18, to: 90 };

/** `reach`: half its width on the floor, in centimetres. */
export function Spot({ stage, at: [x, y], reach }: { stage: Pick<PageStudio, 'screenOf' | 'walker' | 'onDrawn'>; at: XY; reach: number }) {
  const ring = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const lay = (): void => {
      const { style } = ring.current!, walker = stage.walker(), middle = stage.screenOf([x, y]);
      if (!walker || !middle) { style.display = 'none'; return; }
      // on the floor a circle is as wide across his way as along it. The picture says how that looks from where he stands
      const dx = x - walker.at[0], dy = y - walker.at[1], far = Math.hypot(dx, dy) || 1, along: XY = [(dx / far) * reach, (dy / far) * reach];
      const [aside, ahead] = [[-along[1], along[0]], along].map(([a, b]) => { const p = stage.screenOf([x + a, y + b]) ?? middle; return [p[0] - middle[0], p[1] - middle[1]]; });
      const wide = Math.hypot(...aside), larger = Math.max(1, SMALLEST / (wide || SMALLEST));
      ring.current!.setAttribute('transform', `matrix(${[...aside, ...ahead].map(v => v * larger).join(' ')} ${middle.join(' ')})`);
      style.display = '';
      style.setProperty('--wide', `${Math.min(LINE.to, Math.max(LINE.from, wide))}px`);
    };
    lay();
    return stage.onDrawn(lay);
  }, [stage, x, y, reach]);
  return <svg className="over spot" aria-hidden="true"><g ref={ring}><circle className="ground" r={1} /><circle className="line" r={1} /><circle className="middle" r={0.3} /></g></svg>;
}
