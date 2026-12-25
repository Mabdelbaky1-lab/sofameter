// The cameras: the model on the mat, the drawing from above, and the eyes of the walker. Panels cover parts of the window; the home
// always stands in the part that is free. For that the lens becomes longer or shorter and is shifted, and the camera stays where it
// is: so the angle of the picture never changes, and the still picture of the first visit lies exactly on the live one.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { drawingSight, grow, mix, onTheWay, sightOf, soft, stand, type Sight } from './cross.ts';
import { FIRST, isSmall } from './first.ts';
import type { Rect } from '../plan/types.ts';
import type { CameraState } from './page.ts';

export interface Insets { top: number; right: number; bottom: number; left: number }
export type ViewMode = 'orbit' | 'plan' | 'walk';
export interface Size { width: number; height: number }
export interface Look { azimuth: number; elevation: number }

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
/** Pixels per metre on the drawing at zoom 1. */
const PLAN_UNIT = 100;
/** Degrees: the lens for the pictures in FIRST. It is a long one, so the home looks like a model on a table. */
const LENS = 27;
/** Degrees above the floor. */
const LOWEST = 20;
/** The free part of the wide still picture. How much a lens shows is measured with it. */
const PART: Size = { width: 960, height: 808 };
/** When panels leave less than this, the home runs under them. */
const LEAST: Size = { width: 300, height: 240 };
/** Metres across the free part when the camera is as near as it can get. */
const NEAREST = 2.5;
/** So many pixels may something stand over the edge of the free part. */
const OVER = 40;
const { degToRad, radToDeg } = THREE.MathUtils;
const lengthOf = (degrees: number, height: number): number => height / 2 / Math.tan(degToRad(degrees / 2));
const without = ({ width, height }: Size, i: Insets): Size => ({ width: width - i.left - i.right, height: height - i.top - i.bottom });
const measure = ({ width, height }: Size): number => Math.min(width / PART.width, height / PART.height);

/** The way from the middle of the picture to the camera. Azimuth 0 = from the south, 90 = from the east. */
export function towards(azimuth: number, elevation: number): THREE.Vector3 {
  const a = degToRad(azimuth), e = degToRad(Math.max(1, Math.min(89.9, elevation)));
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}

export interface Fitted { target: THREE.Vector3; distance: number; wide: number; high: number }

/** The smallest distance from which all points can be seen in a picture of this size, with a lens of `length` pixels. The points stand
 *  in the middle of it. `wide`, `high`: half of what they fill, for a lens of 1 pixel. */
export function fit(points: readonly THREE.Vector3[], look: Look, size: Size, length: number): Fitted {
  const to = towards(look.azimuth, look.elevation), right = new THREE.Vector3(0, 1, 0).cross(to).normalize(), up = to.clone().cross(right);
  const target = points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(points.length || 1);
  let distance = 1, wide = 0, high = 0;
  for (let round = 0; round < 16 && points.length; round++) {
    const seen = points.map(p => { const v = p.clone().sub(target); return { x: v.dot(right), y: v.dot(up), z: v.dot(to) }; });
    distance = Math.max(0.5, ...seen.map(p => p.z + 0.01), ...seen.map(p => p.z + length * Math.max(Math.abs(p.x) / (size.width / 2), Math.abs(p.y) / (size.height / 2))));
    const ends = (k: 'x' | 'y') => { const at = seen.map(p => p[k] / (distance - p.z)); return [Math.min(...at), Math.max(...at)]; }, [left, end] = ends('x'), [low, top] = ends('y');
    wide = Math.max(-left, end); high = Math.max(-low, top);
    target.addScaledVector(right, ((left + end) / 2) * distance).addScaledVector(up, ((low + top) / 2) * distance);
  }
  // the camera turns around a point of the floor, not around one in the air
  const above = target.y / to.y;
  return { target: target.addScaledVector(to, -above), distance: distance + above, wide, high };
}

/** What a lens does: its length in pixels, where its middle is in the window, and the pixels per metre of the drawing. */
interface Lens { length: number; x: number; y: number; scale: number }
interface Flight { from: CameraState; to: CameraState; seconds: number; share: number; done: (arrived: boolean) => void }

function project(camera: THREE.PerspectiveCamera | THREE.OrthographicCamera, { width: w, height: h }: Size, { length, x, y, scale }: Lens): void {
  if (camera instanceof THREE.PerspectiveCamera) { camera.aspect = w / h; camera.fov = radToDeg(2 * Math.atan(h / 2 / length)); }
  else Object.assign(camera, { left: -w / 2 / PLAN_UNIT, right: w / 2 / PLAN_UNIT, top: h / 2 / PLAN_UNIT, bottom: -h / 2 / PLAN_UNIT, zoom: scale / PLAN_UNIT });
  camera.setViewOffset(w, h, w / 2 - x, h / 2 - y, w, h);
}

/** The camera for a small picture of a home or a piece: the points fill it up to the insets. `lens` in degrees. */
export function modelEye(points: readonly THREE.Vector3[], look: Look, size: Size, insets: Insets, lens = LENS): THREE.PerspectiveCamera {
  const length = lengthOf(lens, size.height), { target, distance } = fit(points, look, without(size, insets), length), camera = new THREE.PerspectiveCamera(lens, 1, 0.1, 1000);
  camera.position.copy(target).addScaledVector(towards(look.azimuth, look.elevation), distance);
  camera.lookAt(target);
  project(camera, size, { length, scale: 1, ...middleOf(size, insets) });
  return camera;
}

/** The camera for a small drawing: a rectangle of the ground, seen from straight above, fills it up to the insets. */
export function drawingEye([x0, z0, x1, z1]: Rect, size: Size, insets: Insets): THREE.OrthographicCamera {
  const free = without(size, insets), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  camera.up.set(0, 0, -1);
  camera.position.set((x0 + x1) / 2, 50, (z0 + z1) / 2);
  camera.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2);
  project(camera, size, { length: 1, scale: Math.min(free.width / (x1 - x0), free.height / (z1 - z0)), ...middleOf(size, insets) });
  return camera;
}

export class View {
  readonly eye = new THREE.PerspectiveCamera(LENS, 1, 0.1, 1000);
  readonly top = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  readonly eyes = new THREE.PerspectiveCamera(60, 1, 0.05, 200);
  readonly orbit: OrbitControls;
  readonly pan: OrbitControls;
  size: Size = { width: 0, height: 0 };
  insets: Insets = NO_INSETS;
  /** Nobody has moved the camera since the whole home was shown. Then it may be fitted anew when the window changes. */
  framed = true;

  /** Where the camera stands to show the whole home. */
  private whole: CameraState | null = null;
  private changed: () => void;
  private lens: Lens = { length: lengthOf(LENS, 900), x: 0, y: 0, scale: PLAN_UNIT };
  private goal: Lens = this.lens;
  private slide: { from: Lens; share: number; seconds: number } | null = null;
  private flight: Flight | null = null;
  private way: { from: Sight; now: Sight; share: number; seconds: number } | null = null;
  /** The camera on this way. */
  private passing = new THREE.PerspectiveCamera();
  private placing = false;
  private reach: Rect = [0, 0, 0, 0];

  constructor(canvas: HTMLElement, changed: () => void) {
    this.changed = changed;
    this.top.up.set(0, 0, -1);
    this.orbit = new OrbitControls(this.eye, canvas);
    Object.assign(this.orbit, { enableDamping: true, dampingFactor: 0.12, minPolarAngle: 0, maxPolarAngle: degToRad(89.95 - LOWEST), screenSpacePanning: false, zoomToCursor: true });
    this.pan = new OrbitControls(this.top, canvas);
    Object.assign(this.pan, { enableDamping: true, dampingFactor: 0.2, enableRotate: false, screenSpacePanning: true, zoomToCursor: true });
    this.pan.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.pan.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    for (const controls of [this.orbit, this.pan]) {
      controls.addEventListener('start', () => { this.stop(false); this.way = null; if (this.slide) this.aim(this.goal, 0); });
      controls.addEventListener('change', () => {
        if (!this.placing) this.framed = false;
        // the wheel zooms the drawing past the lens
        if (!this.slide) this.goal.scale = this.planScale;
        this.changed();
      });
    }
  }

  /** What no panel covers. */
  get free(): Size { return this.freeOf(this.insets); }
  private freeOf(insets: Insets): Size {
    const { width, height } = without(this.size, insets);
    return { width: Math.max(Math.min(LEAST.width, this.size.width), width), height: Math.max(Math.min(LEAST.height, this.size.height), height) };
  }

  /** Pixels per metre in the view from above. */
  get planScale(): number { return PLAN_UNIT * this.top.zoom; }

  /** Pixels per metre at a point of the home. */
  scaleAt(mode: ViewMode, at: THREE.Vector3): number {
    if (this.way) return this.way.now.length / Math.max(0.1, at.distanceTo(this.passing.position));
    return mode === 'plan' ? this.planScale : this.lens.length / Math.max(0.1, at.distanceTo(this.eye.position));
  }

  /** From where a home is seen first. */
  get first(): Look { return this.still; }

  /** Only the controls of one way of looking listen to the pointer; null: none while something is dragged. */
  use(mode: ViewMode | null): void { this.orbit.enabled = mode === 'orbit'; this.pan.enabled = mode === 'plan'; }

  /** The camera that makes the picture now. */
  lensOf(mode: ViewMode): THREE.PerspectiveCamera | THREE.OrthographicCamera { return this.way ? this.passing : this.cameraOf(mode); }
  private cameraOf(mode: ViewMode): THREE.PerspectiveCamera | THREE.OrthographicCamera { return mode === 'plan' ? this.top : mode === 'walk' ? this.eyes : this.eye; }

  /** Is the camera on its way from one way of looking to another? How far: from 0 to 1. */
  get crossing(): boolean { return !!this.way; }
  get crossed(): number { return this.way ? soft(this.way.share) : 1; }

  /** What the camera of a way of looking sees now, or the one that is on its way. */
  sight(mode: ViewMode): Sight { return this.way?.now ?? this.sightOf(mode); }

  /** Goes from one way of looking, or from any sight, to another in `seconds`. */
  cross(from: ViewMode | Sight, to: ViewMode, seconds: number): void {
    const now = typeof from === 'string' ? this.sight(from) : from;
    this.way = seconds > 0 && from !== to && this.size.width ? { from: now, now, share: 0, seconds } : null;
    if (this.way) this.pass(to);
    this.changed();
  }

  /** The window or the panels have changed. What stood in the free part before still stands in it. */
  cover(size: Size, insets: Insets, seconds: number): void {
    const before = this.size.width ? measure(this.free) : 0;
    this.size = size; this.insets = insets;
    const { height } = this.still, now = measure(this.free), by = before ? now / before : 1;
    this.aim({ ...this.goal, length: before ? this.goal.length * by : (lengthOf(LENS, height) * now) / measure(without(this.still, this.still.insets)), scale: this.goal.scale * by }, seconds);
  }

  /** Shows a whole home. `points`: what has to be in the picture, `ground`: what has to be on the drawing, both in metres. */
  frame(points: readonly THREE.Vector3[], ground: Rect, seconds = 0): void {
    this.framed = true;
    if (!this.size.width) return;
    const { still, free } = this, { azimuth, elevation, height } = still, [x0, z0, x1, z1] = ground;
    // the distance is that of the still picture in every window, and the lens does the rest
    const { target, distance, wide, high } = fit(points, still, without(still, still.insets), lengthOf(LENS, height));
    this.stop(false);
    this.whole = { at: [target.x * 100, target.z * 100], azimuth, elevation, distance: distance * 100 };
    this.put(this.whole);
    this.place(() => { this.top.position.set((x0 + x1) / 2, 50, (z0 + z1) / 2); this.pan.target.set((x0 + x1) / 2, 0, (z0 + z1) / 2); this.rest(this.pan); });
    this.aim({ ...this.goal, length: Math.min(free.width / 2 / wide, free.height / 2 / high), scale: Math.min(free.width / (x1 - x0), free.height / (z1 - z0)) }, seconds);
    this.orbit.maxDistance = Math.max(distance * 1.3, (12 * this.goal.length) / free.width);
    this.pan.minZoom = Math.min(this.goal.scale / 1.6, free.width / 25) / PLAN_UNIT;
    this.framed = true;
  }

  /** Nobody can lose the home: the middle of the picture stays near it. */
  keepTo([x0, z0, x1, z1]: Rect): void { this.reach = [x0, z0, x1, z1]; }

  camera(mode: ViewMode): CameraState {
    const { x, z } = (mode === 'plan' ? this.pan : this.orbit).target, at: [number, number] = [x * 100, z * 100];
    if (mode === 'plan') return { at, azimuth: 0, elevation: 90, distance: (this.lens.length / this.planScale) * 100 };
    const to = this.eye.position.clone().sub(this.orbit.target), distance = to.length();
    return { at, azimuth: radToDeg(Math.atan2(to.x, to.z)), elevation: radToDeg(Math.asin(Math.min(1, to.y / distance))), distance: distance * 100 };
  }

  /** The camera from which points of the floor, and what stands there up to a height, fill the free part. All in centimetres. */
  cameraFor(points: readonly (readonly [number, number])[], { azimuth, elevation, height = 0 }: Look & { height?: number }, insets: Insets): CameraState {
    const free = this.freeOf(insets), length = (this.goal.length * measure(free)) / measure(this.free);
    const { target, distance } = fit(points.flatMap(([x, y]) => [0, height].map(h => new THREE.Vector3(x / 100, h / 100, y / 100))), { azimuth, elevation }, free, length);
    return { at: [target.x * 100, target.z * 100], azimuth, elevation, distance: Math.max(distance, (NEAREST * length) / free.width) * 100 };
  }

  /** False when somebody took hold of the picture on the way. */
  move(mode: ViewMode, to: Partial<CameraState>, seconds: number): Promise<boolean> {
    this.stop(false);
    const from = this.camera(mode), goal = { ...from, ...to };
    if (mode === 'plan') { goal.azimuth = 0; goal.elevation = 90; }
    // the short way around
    goal.azimuth = from.azimuth + ((((goal.azimuth - from.azimuth) % 360) + 540) % 360) - 180;
    if (!(seconds > 0)) { this.put(goal, mode); this.arrive(mode, goal); this.changed(); return Promise.resolve(true); }
    return new Promise(done => { this.flight = { from, to: goal, seconds, share: 0, done }; this.framed = false; this.changed(); });
  }

  /** One step of everything that moves by itself or runs out. True while there is more to come. */
  update(mode: ViewMode, dt: number): boolean {
    let more = false;
    if (this.way) {
      this.way.share = Math.min(1, this.way.share + dt / this.way.seconds);
      if (this.way.share === 1) this.way = null; else more = true;
    }
    if (this.slide) {
      const s = this.slide;
      s.share = Math.min(1, s.share + dt / s.seconds);
      const e = soft(s.share), { from } = s, to = this.goal;
      this.lens = { length: grow(from.length, to.length, e), x: mix(from.x, to.x, e), y: mix(from.y, to.y, e), scale: grow(from.scale, to.scale, e) };
      if (s.share === 1) this.slide = null; else more = true;
      this.apply();
    }
    const f = this.flight;
    if (f) {
      f.share = Math.min(1, f.share + dt / f.seconds);
      const e = soft(f.share), { from, to } = f;
      this.put({ at: [mix(from.at[0], to.at[0], e), mix(from.at[1], to.at[1], e)], azimuth: mix(from.azimuth, to.azimuth, e), elevation: mix(from.elevation, to.elevation, e), distance: grow(from.distance, to.distance, e) }, mode);
      if (f.share === 1) { this.arrive(mode, to); this.stop(true); } else more = true;
    } else if (mode !== 'walk') {
      const controls = mode === 'plan' ? this.pan : this.orbit;
      if (controls.update()) { more = true; this.stay(controls, mode === 'plan' ? 15 : 4); this.depth(); }
    }
    if (this.way) this.pass(mode);
    return more;
  }

  /** Do all these points stand in the free part? A little over its edge is no reason to move the picture. */
  holds(mode: 'orbit' | 'plan', points: readonly THREE.Vector3[], over = OVER): boolean {
    const { min, max } = this.seen(mode, points), { width, height } = this.size, { left, top, right, bottom } = this.insets;
    return min.x > left - over && max.x < width - right + over && min.y > top - over && max.y < height - bottom + over;
  }

  /** Steps back without turning, until all these points stand in the free part. */
  stepBack(mode: 'orbit' | 'plan', points: readonly THREE.Vector3[], seconds: number): void {
    if (this.holds(mode, points, 1)) return;
    const { free, goal } = this, now = this.camera(mode);
    if (mode === 'orbit') { const { target, distance } = fit(points, now, free, goal.length); void this.move(mode, { at: [target.x * 100, target.z * 100], distance: Math.max(now.distance, distance * 100) }, seconds); return; }
    const box = new THREE.Box3().setFromPoints([...points]), middle = box.getCenter(new THREE.Vector3()), all = box.getSize(new THREE.Vector3());
    void this.move(mode, { at: [middle.x * 100, middle.z * 100], distance: (goal.length / Math.min(goal.scale, free.width / all.x, free.height / all.z)) * 100 }, seconds);
  }

  /** The part of the window that these points fill when the picture has come to rest: the camera may still be on its way, and a panel may
   *  still push the home aside. */
  private seen(mode: 'orbit' | 'plan', points: readonly THREE.Vector3[]): THREE.Box2 {
    const { width, height } = this.size, camera = this.cameraOf(mode).clone(), seen = new THREE.Box2();
    project(camera, this.size, this.goal); camera.updateMatrixWorld();
    for (const point of points) { const p = point.clone().project(camera); seen.expandByPoint(new THREE.Vector2(((p.x + 1) / 2) * width, ((1 - p.y) / 2) * height)); }
    return seen;
  }

  /** Moves the picture just so far that a thing is not hidden behind panels at the edges. A piece has to be seen almost whole, of a
   *  floor or a wall a good part is enough. */
  show(mode: 'orbit' | 'plan', box: THREE.Box3, covered: Insets, piece: boolean): void {
    const { width, height } = this.size, free = new THREE.Box2(new THREE.Vector2(covered.left, covered.top), new THREE.Vector2(width - covered.right, height - covered.bottom));
    const seen = this.seen(mode, [box.min.x, box.max.x].flatMap(x => [box.min.y, box.max.y].flatMap(y => [box.min.z, box.max.z].map(z => new THREE.Vector3(x, y, z)))));
    const all = seen.getSize(new THREE.Vector2()), room = free.getSize(new THREE.Vector2()), part = seen.clone().intersect(free).getSize(new THREE.Vector2());
    if (piece ? part.x * part.y > all.x * all.y * 0.85 : part.x * part.y > all.x * all.y * 0.5 || (part.x > 160 && part.y > 160)) return;
    const middle = seen.getCenter(new THREE.Vector2()), by = (k: 'x' | 'y') => { const half = Math.min(all[k] / 2 + 16, room[k] / 2); return THREE.MathUtils.clamp(middle[k], free.min[k] + half, free.max[k] - half) - middle[k]; };
    const { at, azimuth, elevation } = this.camera(mode), metres = mode === 'plan' ? 1 / this.goal.scale : this.cameraOf(mode).position.distanceTo(box.getCenter(new THREE.Vector3())) / this.goal.length, a = degToRad(azimuth);
    // along the ground, so that the point the camera turns around stays on the floor
    const right = -by('x') * metres * 100, ahead = (by('y') * metres * 100) / Math.sin(degToRad(elevation));
    void this.move(mode, { at: [at[0] + Math.cos(a) * right - Math.sin(a) * ahead, at[1] - Math.sin(a) * right - Math.cos(a) * ahead] }, 0);
  }

  /** The present view as a camera of its own, for a picture of another size: what stands in the free part now stands in the free part
   *  of that picture. Without `insets` a little air stays around it. */
  lensFor(mode: ViewMode, size: Size, insets?: Insets): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    const camera = this.cameraOf(mode).clone(), i = insets ?? NO_INSETS, now = this.free, then = without(size, i);
    if (camera instanceof THREE.PerspectiveCamera && mode === 'walk') { this.eyesFor(camera, size); return camera; }
    const by = Math.min(then.width / now.width, then.height / now.height) * (insets ? 1 : 0.94);
    project(camera, size, { length: this.lens.length * by, scale: this.planScale * by, ...middleOf(size, i) });
    return camera;
  }

  dispose(): void { this.stop(false); this.orbit.dispose(); this.pan.dispose(); }

  private get still(): (typeof FIRST)['tall'] { return FIRST[isSmall(this.size.width, this.size.height) ? 'tall' : 'wide-en']; }

  private sightOf(mode: ViewMode): Sight {
    const { length, x, y } = this.lens, { width, height } = this.size;
    if (mode === 'plan') return drawingSight(this.pan.target, this.planScale, { x, y });
    return mode === 'orbit' ? sightOf(this.eye, { length, x, y }) : sightOf(this.eyes, { length: lengthOf(this.eyes.fov, height), x: width / 2, y: height / 2 });
  }

  /** Puts the camera to its place on the way. Whoever walks on meanwhile is met where he is then. */
  private pass(to: ViewMode): void {
    const way = this.way!, now = way.now = onTheWay(way.from, this.sightOf(to), soft(way.share));
    stand(this.passing, now);
    project(this.passing, this.size, { ...now, scale: 1 });
  }

  private aim(goal: Lens, seconds: number): void {
    this.goal = { ...goal, ...middleOf(this.size, this.insets) };
    const { length, scale } = this.goal, wide = this.free.width;
    this.orbit.minDistance = (NEAREST * length) / wide;
    this.pan.maxZoom = Math.max(wide / NEAREST, scale) / PLAN_UNIT;
    this.slide = seconds > 0 ? { from: { ...this.lens, scale: this.planScale }, share: 0, seconds } : null;
    if (!this.slide) { this.lens = this.goal; this.apply(); }
    this.changed();
  }

  /** Gives the cameras what the lens does now. */
  private apply(): void {
    if (!this.size.width || !this.size.height) return;
    project(this.eye, this.size, this.lens);
    project(this.top, this.size, this.lens);
    this.eyesFor(this.eyes, this.size);
  }

  /** The nearest and the farthest point that are drawn lie as close together as they can: that keeps thin things apart. */
  private depth(): void {
    const near = Math.max(0.1, this.eye.position.distanceTo(this.orbit.target) * 0.02);
    if (Math.abs(near - this.eye.near) > near * 0.1) { this.eye.near = near; this.eye.updateProjectionMatrix(); }
  }

  private stay(controls: OrbitControls, margin: number): void {
    const { target, object } = controls, [x0, z0, x1, z1] = this.reach, { clamp } = THREE.MathUtils;
    const x = clamp(target.x, x0 - margin, x1 + margin) - target.x, z = clamp(target.z, z0 - margin, z1 + margin) - target.z;
    if (x || z) { target.x += x; target.z += z; object.position.x += x; object.position.z += z; }
  }

  private eyesFor(camera: THREE.PerspectiveCamera, { width, height }: Size): void {
    // a narrow phone gets a higher view than a wide screen
    camera.aspect = width / height; camera.fov = isSmall(width, height) ? 68 : 60;
    camera.updateProjectionMatrix();
  }

  /** Puts a camera in its place at once. */
  private put({ at: [x, y], azimuth, elevation, distance }: CameraState, mode: ViewMode = 'orbit'): void {
    this.place(() => {
      const controls = mode === 'plan' ? this.pan : this.orbit;
      this.rest(controls);
      controls.target.set(x / 100, 0, y / 100);
      if (mode === 'plan') { this.top.position.set(x / 100, 50, y / 100); this.goal.scale = (this.goal.length / distance) * 100; if (!this.slide) this.lens = this.goal; this.apply(); return; }
      this.orbit.minDistance = Math.min(this.orbit.minDistance, distance / 100); this.orbit.maxDistance = Math.max(this.orbit.maxDistance, distance / 100);
      this.eye.position.copy(controls.target).addScaledVector(towards(azimuth, elevation), distance / 100);
      controls.update();
      this.depth();
    });
  }

  private place(change: () => void): void { this.placing = true; change(); this.placing = false; }

  /** Takes the swing out of the controls: what a finger pushed before must not go on now. */
  private rest(controls: OrbitControls): void { const { enableDamping } = controls; controls.enableDamping = false; controls.update(); controls.enableDamping = enableDamping; }

  /** Somebody may have been brought back to where the whole home is seen. */
  private arrive(mode: ViewMode, { at, azimuth, elevation, distance }: CameraState): void {
    const { whole } = this;
    this.framed = mode === 'orbit' && !!whole && Math.hypot(at[0] - whole.at[0], at[1] - whole.at[1], distance - whole.distance) < 1 && Math.hypot(azimuth - whole.azimuth, elevation - whole.elevation) < 0.1;
  }

  private stop(arrived: boolean): void { const f = this.flight; this.flight = null; f?.done(arrived); }
}

const middleOf = ({ width, height }: Size, i: Insets): { x: number; y: number } => ({ x: (width + i.left - i.right) / 2, y: (height + i.top - i.bottom) / 2 });
