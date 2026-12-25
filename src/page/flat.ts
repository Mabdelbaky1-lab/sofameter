// The home as a flat drawing, before the 3D picture is there and in a browser that shows no 3D: where the drawing lies in the
// window, and what lies at a point of it. The drawing itself is made by export/drawing.ts.
import type { Selected, State } from '../core/store.ts';
import type { FurnitureItem } from '../design/types.ts';
import { planDrawing } from '../export/drawing.ts';
import { standOf } from '../furniture/catalog.ts';
import { furnitureCollider, type Collider } from '../geometry/collision.ts';
import { FIXTURE_PARTS } from '../geometry/surfaces.ts';
import type { Home } from '../plan/home.ts';
import { roomAt } from '../plan/derive.ts';
import type { Rect } from '../plan/types.ts';
import type { CameraState, XY } from '../scene/page.ts';
import type { Hit } from '../scene/studio.ts';
import { placeOf } from './camera.ts';
import type { Free } from './cover.ts';
import type { Picture } from './pointer.ts';
import { home } from './state.ts';

/** The drawing as a picture for the page, and the part of the plan that it shows: left, top, width and height in centimetres. */
export function drawn(...how: Parameters<typeof planDrawing>): { address: string; box: [number, number, number, number] } {
  const drawing = planDrawing(...how);
  return { address: `data:image/svg+xml,${encodeURIComponent(drawing)}`, box: /viewBox="([^"]*)"/.exec(drawing)![1].split(' ').map(Number) as [number, number, number, number] };
}

/** Where the point 0, 0 of the plan lies in the window, and how many pixels a centimetre has. */
export interface FlatView { left: number; top: number; scale: number }

/**
 * What has to be seen, in metres: the whole home, and what lies before its doors. Around a home that was only just begun there is
 * room to draw more, and an empty mat shows the place for a first room of 4 by 3 m. The 3D picture does the same.
 */
function shownOf({ rooms, bounds, landings }: Home): Rect {
  if (!rooms.length) return [-0.4, -1.4, 4.4, 4.4];
  const [x0, y0, x1, y1] = landings.reduce<Rect>(([a, b, c, d], { rect }) => [Math.min(a, rect[0]), Math.min(b, rect[1]), Math.max(c, rect[2]), Math.max(d, rect[3])], bounds);
  const wider = Math.max(0.25, (8 - (x1 - x0)) / 2), deeper = Math.max(0.25, (6 - (y1 - y0)) / 2);
  return [x0 - wider, y0 - deeper, x1 + wider, y1 + deeper];
}

export function fitFlat(home: Home, { width, height, insets }: Free): FlatView {
  const [x0, y0, x1, y1] = shownOf(home), w = width - insets.left - insets.right, h = height - insets.top - insets.bottom;
  const scale = Math.min(w / (x1 - x0), h / (y1 - y0)) / 100;
  return { scale, left: insets.left + w / 2 - (x0 + x1) * 50 * scale, top: insets.top + h / 2 - (y0 + y1) * 50 * scale };
}

/** The ground that a piece covers, in metres. */
const groundOf = (item: FurnitureItem): Collider => furnitureCollider(item, standOf(item) === 'wall');

function isOn(item: FurnitureItem, x: number, y: number): boolean {
  const { cx, cz, hx, hz, angle } = groundOf(item), dx = x - cx, dz = y - cz, cos = Math.cos(angle), sin = Math.sin(angle);
  return Math.abs(dx * cos - dz * sin) <= hx && Math.abs(dx * sin + dz * cos) <= hz;
}

/** What lies at a point of the plan. Doors and windows are thin: they are also found this many centimetres beside them. */
export function pickFlat({ home, design }: Pick<State, 'home' | 'design'>, [cmX, cmY]: XY, reach: number): Hit['target'] | null {
  const x = cmX / 100, y = cmY / 100, near = reach / 100;
  const within = (a: number, value: number, b: number): boolean => value >= a - near && value <= b + near;
  // the same order as in the drawing: what lies higher or is smaller lies on top
  const pieces = design.furniture.filter(f => standOf(f) !== 'ceiling' && isOn(f, x, y));
  const [piece] = pieces.sort((a, b) => b.position[1] - a.position[1] || a.size[0] * a.size[2] - b.size[0] * b.size[2]);
  if (piece) return { kind: 'furniture', id: piece.id };
  const surface = (id: string): Hit['target'] => ({ kind: 'surface', id });
  const crossed = (o: Home['doors'][number] | Home['windows'][number]): boolean => (o.axis === 'x' ? within(o.s0, x, o.s1) && within(o.faceA, y, o.faceB) : within(o.s0, y, o.s1) && within(o.faceA, x, o.faceB));
  const door = home.doors.find(d => d.kind !== 'open' && crossed(d)), window = home.windows.find(crossed);
  if (door) return surface(`${door.id}.${door.kind === 'slide' ? 'glass' : 'leaf'}`);
  if (window) return surface(`${window.id}.glass`);
  const fixture = home.fixtures.find(({ rect }) => x >= rect[0] && x <= rect[2] && y >= rect[1] && y <= rect[3]), room = roomAt(home, x, y);
  if (fixture) return surface(`${fixture.id}.${Object.keys(FIXTURE_PARTS[fixture.kind])[0]}`);
  return room && surface(`${room.id}.floor`);
}

/** The corners of what is selected, in plan centimetres. */
export function outlineOf(target: Selected, state: Pick<State, 'home' | 'design'>): XY[] | null {
  const item = state.design.furniture.find(f => f.id === target.id), room = target.kind === 'surface' ? state.home.roomsById.get(target.id.split('.')[0]) : undefined;
  if (item) {
    const { cx, cz, hx, hz, angle } = groundOf(item), cos = Math.cos(angle), sin = Math.sin(angle);
    return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => [(cx + a * hx * cos + b * hz * sin) * 100, (cz - a * hx * sin + b * hz * cos) * 100]);
  }
  if (room) return room.polygon.map(([x, y]) => [x * 100, y * 100]);
  const rect = placeOf(target, state);
  return rect && [[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]]];
}

/** Pixels beside a thin thing that still count. */
const BESIDE = 8;
/** The drawing is always whole: its camera never moves. */
const FIXED: CameraState = { at: [0, 0], azimuth: 0, elevation: 90, distance: 0 };

/** The drawing, as listenToPointer() wants a picture, so that hands work in it, too. */
export function flatPicture(canvas: HTMLElement, view: () => FlatView | null): Picture {
  const floorPoint = (x: number, y: number): [number, number] | null => { const at = view(); return at && [(x - at.left) / at.scale / 100, (y - at.top) / at.scale / 100]; };
  return {
    canvas, mode: 'plan', floorPoint,
    pick: (x, y) => {
      const at = floorPoint(x, y), target = at && pickFlat(home.getState(), [at[0] * 100, at[1] * 100], BESIDE / view()!.scale);
      return target && { target, point: [at![0], 0, at![1]], distance: 0 };
    },
    holdCamera: () => undefined, setHover: () => undefined, camera: () => FIXED, cameraFor: () => FIXED, moveCamera: async () => true,
  };
}
