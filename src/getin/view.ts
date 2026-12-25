// From where the camera looks at a way, at a tight place and at a room.
import type { Piece, Position, Rect } from '../fit/types.ts';
import type { Home, Room } from '../plan/home.ts';
import { isSmall } from '../scene/first.ts';
import type { FilmStage, XY } from '../scene/page.ts';
import type { Made } from './film.ts';
import { taken } from './way.ts';

/** From the south-east and from above: so the walls hide little, and a piece that stands on its end is seen as one. */
const LOOK = { azimuth: 30, elevation: 46 };
/** Seconds until the camera is there. */
const GLIDE = 0.8;
/** Centimetres: in a small window a longer home would make the piece too small to follow. */
const LARGE = 1000;
/** Centimetres around a narrow place that are shown after a click on it. */
const AROUND = 200;

const cornersOf = ([x0, y0, x1, y1]: Rect): XY[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** The point of the floor that something of this height hides, because the camera looks down at a slant. */
function behind([x, y]: XY, height: number): XY {
  const back = height / Math.tan(LOOK.elevation * (Math.PI / 180)), to = LOOK.azimuth * (Math.PI / 180);
  return [x - back * Math.sin(to), y - back * Math.cos(to)];
}

/** Points of the floor. With all of them in the picture the whole way can be seen, and the top of the piece as well. */
function pointsOf(route: readonly Position[], piece: Piece): XY[] {
  return Array.from(taken(route, piece)).flatMap(({ size, tall, at: { x, y } }) => {
    const half = Math.hypot(...size) / 2;
    return [...cornersOf([x - half, y - half, x + half, y + half]), behind([x, y], tall)];
  });
}

/** Shows the whole home and the way into it. In a small window the camera goes to the way in a large home, twice as close. */
export function showWhole(stage: FilmStage, home: Home, { answer: { route }, problem: { piece } }: Made, calm: boolean): void {
  const [x0, y0, x1, y1] = home.bounds.map(v => v * 100), walls = cornersOf([x0, y0, x1, y1]), way = pointsOf(route, piece);
  // the walls in the north stand behind the home, and their upper edge is what is highest in the picture
  const all = [...walls, ...walls.slice(0, 2).map(corner => behind(corner, home.structure.height * 100)), ...way];
  glide(stage, calm, () => {
    const whole = stage.cameraFor(all, LOOK);
    if (!way.length || Math.max(x1 - x0, y1 - y0) <= LARGE || !isSmall(window.innerWidth, window.innerHeight)) return whole;
    const close = stage.cameraFor(way, LOOK);
    return { ...close, distance: Math.max(close.distance, whole.distance / 2) };
  });
}

/** Shows one room and the walls behind it. */
export function showRoom(stage: FilmStage, { bounds, ceiling }: Room, calm: boolean): void {
  const corners = cornersOf(bounds.map(v => v * 100) as Rect), top = corners.slice(0, 2).map(corner => behind(corner, (ceiling ?? 0) * 100));
  glide(stage, calm, () => stage.cameraFor([...corners, ...top], LOOK));
}

/** Shows one place and what is around it. */
export function showPlace(stage: FilmStage, [x, y]: XY, calm: boolean): void {
  glide(stage, calm, () => stage.cameraFor(cornersOf([x - AROUND, y - AROUND, x + AROUND, y + AROUND]), LOOK));
}

/** Not before the next picture: only then the page knows how much of it its sheets cover. */
function glide(stage: FilmStage, calm: boolean, to: () => ReturnType<FilmStage['cameraFor']>): void {
  requestAnimationFrame(() => { void stage.moveCamera(to(), calm ? 0 : GLIDE); });
}
