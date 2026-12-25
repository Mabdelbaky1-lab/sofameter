// The way on the flat plan, for a browser that cannot show 3D.
import { useMemo, useState } from 'react';
import type { Design, FurnitureItem } from '../design/types.ts';
import { planDrawing } from '../export/drawing.ts';
import type { Home } from '../plan/home.ts';
import type { FilmStage } from '../scene/page.ts';
import { useLang } from '../page/ui.tsx';
import { outlinesOf, type Made } from './film.ts';
import type { Ground } from './Flag.tsx';

/** Centimetres that the drawing leaves free around the home, and that we leave free around everything. */
const MARGIN = 15, EDGE = 30;

interface FlatWayProps {
  home: Home;
  design: Design;
  made: Made;
  /** The piece in the home that the question is about. */
  item: FurnitureItem | undefined;
  /** While the way is shown: the corners of the piece where it is right now, and whether it is stuck there. */
  piece?: { corners: readonly (readonly [number, number])[]; stuck: boolean };
  paper(svg: SVGSVGElement | null): void;
}

export function FlatWay({ home, design, made, item, piece, paper }: FlatWayProps) {
  const lang = useLang(), away = !!item && (!!piece || made.answer.verdict === 'stuck'), outlines = useMemo(() => outlinesOf(made, item, true), [made, item]);
  const drawing = useMemo(() => planDrawing(home, away ? { ...design, furniture: design.furniture.filter(other => other !== item) } : design, { lang }), [home, design, item, away, lang]);
  const [left, top, right, bottom] = home.bounds.map((v, i) => v * 100 + (i < 2 ? -MARGIN : MARGIN)), far = outlines.map(({ at: [x, y], size }) => [x, y, Math.hypot(...size) / 2]);
  const x0 = Math.min(left, ...far.map(([x, , r]) => x - r)) - EDGE, y0 = Math.min(top, ...far.map(([, y, r]) => y - r)) - EDGE;
  const x1 = Math.max(right, ...far.map(([x, , r]) => x + r)) + EDGE, y1 = Math.max(bottom, ...far.map(([, y, r]) => y + r)) + EDGE;
  return (
    <div className="flat-way">
      <svg ref={paper} viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} aria-hidden="true">
        <image href={`data:image/svg+xml,${encodeURIComponent(drawing)}`} x={left} y={top} width={right - left} height={bottom - top} />
        {outlines.map(({ at: [x, y], size: [w, d], angle, tone, filled }, i) => (
          <rect key={i} className={tone} data-filled={filled} x={-w / 2} y={-d / 2} width={w} height={d} transform={`translate(${x} ${y}) rotate(${-angle})`} />
        ))}
        {piece && <polygon className={piece.stuck ? 'piece wrong' : 'piece'} points={piece.corners.map(corner => corner.join()).join(' ')} />}
      </svg>
    </div>
  );
}

/** What the signs stand on: the 3D picture, or else the flat plan as soon as it is there. */
export function usePaper(stage: FilmStage | null): { ground: Ground | null; set(svg: SVGSVGElement | null): void } {
  const [svg, set] = useState<SVGSVGElement | null>(null);
  return { ground: useMemo(() => stage ?? (svg && groundOf(svg)), [stage, svg]), set };
}

const groundOf = (svg: SVGSVGElement): Ground => ({
  screenOf([x, y]) {
    const matrix = svg.getScreenCTM(), point = matrix && new DOMPoint(x, y).matrixTransform(matrix);
    return point && [point.x, point.y];
  },
  onDrawn(listener) {
    const watcher = new ResizeObserver(listener);
    watcher.observe(svg);
    return () => watcher.disconnect();
  },
});
