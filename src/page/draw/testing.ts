// A picture for the unit tests: a window of 400 by 300 pixels, and a camera above the middle of its free part. A pixel is a centimetre,
// until frame() shows the whole home: then it is half as large, and a panel has pushed it 60 pixels to the right. Every picture comes
// when the test asks for it. Not part of the page.
import { emptyDesign } from '../../design/types.ts';
import { box, plan, room } from '../../plan/testing.ts';
import type { Point, Rect } from '../../plan/types.ts';
import type { FlatView } from '../flat.ts';
import { home, page } from '../state.ts';
import { desk } from './desk.ts';
import type { Slides } from './edge.ts';

export interface TestPicture {
  slides: Slides;
  view(): FlatView;
  /** The middle of the picture, in centimetres. */
  at(): Point;
  /** The next picture is drawn. */
  next(): void;
  /** Some pictures, with everything that waits for them. */
  later(): Promise<void>;
  /** How often frame() was asked, and how many times the camera flew. */
  framed: number;
  flights: number;
}

export function testPicture(): TestPicture {
  const waiting: ((time: number) => void)[] = [];
  let at: Point = [200, 150], scale = 1, middle: Point = [200, 150], lens = 1000, time = 0;
  const view = (): FlatView => ({ left: middle[0] - at[0] * scale, top: middle[1] - at[1] * scale, scale }), all: Rect = [0, 0, 400, 300];
  const picture: TestPicture = {
    framed: 0, flights: 0, view, at: () => at,
    next: () => { time += 20; waiting.splice(0).forEach(run => { run(time); }); desk.setState({ view: view() }); },
    later: async () => { for (let i = 0; i < 6; i++) { await new Promise(done => { setTimeout(done); }); picture.next(); } },
    slides: {
      camera: () => ({ at, azimuth: 0, elevation: 90, distance: lens / scale }),
      moveCamera: (to, seconds) => { at = to.at ?? at; scale = lens / (to.distance ?? lens / scale); if (seconds) picture.flights++; return Promise.resolve(true); },
      frame: () => { picture.framed++; at = [200, 150]; scale = 0.5; middle = [260, 150]; lens = 700; },
      floorPoint: (x, y) => { const { left, top } = view(); return [(x - left) / scale / 100, (y - top) / scale / 100]; },
      view, free: () => all, reach: () => all, picture: run => { waiting.push(run); }, hold: held => { page.setState({ held }); },
    },
  };
  desk.setState({ view: view() });
  return picture;
}

/** A home that lies in this part of the plan, with its walls. */
export function openHome([x0, y0, x1, y1]: Rect): void {
  const walls = { outer: 15, inner: 15 };
  home.getState().openHome({ plan: plan({ walls, rooms: [room('a', box(x0 + 15, y0 + 15, x1 - 15, y1 - 15))] }), designs: [emptyDesign('d', '')], pictures: {} });
}
