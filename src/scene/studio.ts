// The 3D picture of a home: from outside, from above and while walking. It knows nothing about the app around it:
// it is told what to show (setHome, setDesign, setMode …) and draws a new picture only when something has changed.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Design, FurnitureItem, Vec3 } from '../design/types.ts';
import { usualMaterial } from '../design/styles.ts';
import { buildFurniture, lampColor, place, type BuiltFurniture, type FurnitureMeta } from '../furniture/build.ts';
import { catalogById, standOf } from '../furniture/catalog.ts';
import { loadModel, placeModel } from '../furniture/ownModel.ts';
import { doorColliders, furnitureCollider, homeColliders, type Collider } from '../geometry/collision.ts';
import { GROUND, buildShell, moveDoors, type Shell, type SurfaceMeta } from '../geometry/shell.ts';
import { surfacesOf } from '../geometry/surfaces.ts';
import { MaterialStore } from '../materials/build.ts';
import type { Home, Vec2 } from '../plan/home.ts';
import { roomAt } from '../plan/derive.ts';
import type { Lang } from '../plan/words.ts';
import { roomSize, squareMetres } from '../units.ts';
import { Labels } from './labels.ts';
import { CLASH, HOVERED, LOOK, PLAN_BACKDROP, PLAN_LIGHT, PLAN_WALL, SELECTED } from './look.ts';
import type { CameraState, FilmStage, Outline, PageStudio, Tape, WalkSettings, XY } from './page.ts';
import { Player } from './player.ts';

export type ViewMode = 'orbit' | 'plan' | 'walk';
export type Quality = 'low' | 'medium' | 'high';

export interface ViewSettings {
  quality: Quality;
  /** Room names in the picture. */
  labels: boolean;
  /** In the view from outside: whole walls, or walls cut low so that every room can be seen. */
  walls: 'full' | 'low';
  lang: Lang;
}

/** Something a person can point at. A surface id starts with the id of its room, door, window or fixture. */
export type Target = { kind: 'furniture'; id: string; part?: string } | { kind: 'surface'; id: string };
export interface Hit { target: Target; point: Vec3; distance: number }

export interface StudioEvents {
  /** The picture was drawn anew: something laid over it may have to move. */
  drawn?: () => void;
  /** The graphics card gave up (true) or came back (false). */
  lost?: (lost: boolean) => void;
  /** Somebody who walks came near this closed door. Said once, until she or he has gone away from it again: so a door that was
   *  closed by hand stays closed. The page opens it with toggleDoor(). */
  near?: (door: string) => void;
}

export interface Insets { top: number; right: number; bottom: number; left: number }

const QUALITY: Record<Quality, { pixels: number; shadow: number; lamps: number }> = {
  low: { pixels: 1, shadow: 1024, lamps: 4 },
  medium: { pixels: 1.5, shadow: 2048, lamps: 8 },
  high: { pixels: 2, shadow: 4096, lamps: 14 },
};
/** Height of low walls. */
const CUT = 1.15;
/** Pixels per metre of the plan camera at zoom 1. */
const PLAN_UNIT = 100;
const LAMP_REACH = 7;
/** A picture waits at most this long for new programs, in milliseconds. Then it is drawn anyway, and the page stands still meanwhile. */
const PATIENCE = 15000;
/** Slower than this many pictures per second: fewer pixels while something moves, but never fewer than half per side. */
const SMOOTH = 24, FEWEST = 0.5;

export class Studio implements PageStudio, FilmStage {
  readonly scene = new THREE.Scene();
  readonly player = new Player();
  readonly canvas: HTMLCanvasElement;
  mode: ViewMode = 'orbit';

  private renderer: THREE.WebGLRenderer;
  /** One camera for each way of looking, so that every view is found again as it was left. */
  private eye = new THREE.PerspectiveCamera(38, 1, 0.2, 300);
  private eyes = new THREE.PerspectiveCamera(62, 1, 0.03, 300);
  private top = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  private orbit: OrbitControls;
  private pan: OrbitControls;
  private labels = new Labels();
  private materials: MaterialStore;
  private settings: ViewSettings = { quality: 'medium', labels: true, walls: 'full', lang: 'en' };
  private insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  private home: Home | null = null;
  private design: Design | null = null;
  private shell: Shell | null = null;
  private pieces = new Map<string, BuiltFurniture>();
  private pieceGroup = new THREE.Group();
  private paintKeys: string[] = [];
  private fixed: Collider[] = [];
  private walls: Collider[] | null = null;

  private sun = new THREE.DirectionalLight();
  private soft = new THREE.HemisphereLight();
  private lamps: THREE.PointLight[] = [];
  /** How many of them the programs for the surfaces are made for. */
  private lampCount = 0;
  /** The field around the home while walking; from outside only the shadow on it is seen. */
  private ground: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private shade: THREE.Mesh<THREE.BufferGeometry, THREE.ShadowMaterial>;
  private skies = new Map<string, THREE.Texture>();
  /** Stands for the reflections until they are made. It has their size, because the programs for the surfaces depend on it. */
  private standIn = new THREE.WebGLRenderTarget(768, 1024);
  private marks = { selected: new THREE.Group(), hovered: new THREE.Group() };
  private marked: { selected: Target | null; hovered: Target | null } = { selected: null, hovered: null };
  private ghost: { piece: BuiltFurniture; paint: THREE.MeshBasicMaterial } | null = null;

  private ray = new THREE.Raycaster();
  private size = { width: 0, height: 0 };
  /** Nobody has moved the camera since the whole home was shown: then it may follow when panels open and close. */
  private framed = true;
  private framedHome: Home | null = null;
  private framing = false;
  private held = false;
  /** Share of the pixels per side that this device can draw smoothly, and how long its last pictures took. */
  private ease = 1;
  private pace: number[] = [];
  private request = 0;
  /** false: the next picture needs programs that the graphics card has not translated yet. The last picture stays as long. */
  private ready = false;
  private preparing = false;
  private last = 0;
  private busyUntil = 0;
  private waiting: (() => void)[] = [];
  private frames = 0;
  private watch: ResizeObserver;
  private gone = false;

  /** Throws when the browser offers no 3D graphics. `picture` gives the data URL of a person's own picture or model. */
  constructor(private holder: HTMLElement, private events: StudioEvents = {}, private picture: (id: string) => string | undefined = () => undefined) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.canvas.tabIndex = 0;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.holder.append(this.canvas, this.labels.element);
    this.materials = new MaterialStore(id => this.picture(id), () => this.invalidate());

    this.top.up.set(0, 0, -1);
    this.orbit = new OrbitControls(this.eye, this.canvas);
    Object.assign(this.orbit, { enableDamping: true, dampingFactor: 0.12, maxPolarAngle: Math.PI / 2 - 0.03, minDistance: 1.2, maxDistance: 90, zoomToCursor: true });
    this.pan = new OrbitControls(this.top, this.canvas);
    Object.assign(this.pan, { enableDamping: true, dampingFactor: 0.2, enableRotate: false, screenSpacePanning: true, zoomToCursor: true, minZoom: 0.08, maxZoom: 6 });
    this.pan.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.pan.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    for (const c of [this.orbit, this.pan]) c.addEventListener('change', () => { if (!this.framing) this.framed = false; this.invalidate(); });

    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 3;
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, alphaMap: fade() }));
    this.ground.position.y = GROUND - 0.03;
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#1d2530', opacity: 0.24 }));
    this.shade.receiveShadow = true;
    this.shade.position.y = GROUND - 0.01;
    this.scene.add(this.sun, this.sun.target, this.soft, this.ground, this.shade, this.pieceGroup, this.marks.selected, this.marks.hovered);
    this.standIn.texture.mapping = THREE.CubeUVReflectionMapping;
    this.scene.environment = this.standIn.texture;
    this.applyQuality();

    this.canvas.addEventListener('webglcontextlost', this.onLost);
    this.canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(holder);
    this.setMode('orbit');
    this.resize();
  }

  // --- what to show ----------------------------------------------------------------------------------------------

  /** Shows a home. Call it again with a new home after every change of the plan. `frame` also moves the camera. */
  setHome(home: Home, options: { frame?: boolean } = {}): void {
    if (home === this.home && !options.frame) return;
    const before = this.shell;
    this.home = home;
    this.fixed = homeColliders(home);
    this.buildHome(before);
    if (this.mode === 'walk' || options.frame) this.freeWalker(options.frame ?? false);
    if (options.frame) this.frame();
  }

  /** Shows a design: only what differs from the last one is built anew. `fresh` puts doors in place at once. */
  setDesign(design: Design, options: { fresh?: boolean } = {}): void {
    const old = this.design;
    if (design === old && !options.fresh) return;
    this.design = design;
    if (!old || old.surfaces !== design.surfaces) this.paint();
    if (!old || old.lighting !== design.lighting) { this.light(); this.furnish(true); } else if (old.furniture !== design.furniture) this.furnish(false);
    this.aimDoors(options.fresh ?? !old);
    this.sweep();
    this.mark();
    this.invalidate(true);
  }

  setSettings(patch: Partial<ViewSettings>): void {
    const old = this.settings;
    this.settings = { ...old, ...patch };
    if (old.quality !== this.settings.quality) this.applyQuality();
    if (old.walls !== this.settings.walls && this.home) this.buildHome(this.shell);
    if (old.lang !== this.settings.lang || old.labels !== this.settings.labels || old.walls !== this.settings.walls) this.name();
    this.invalidate();
  }

  /** Parts of the picture that are covered by panels, in pixels. The home is kept in the middle of the free part.
   *  true: the home was fitted into the picture anew. */
  setInsets(insets: Insets): boolean {
    if ((Object.keys(insets) as (keyof Insets)[]).every(k => insets[k] === this.insets[k])) return false;
    this.insets = insets;
    this.resize(true);
    return this.framed;
  }

  setMode(mode: ViewMode): void {
    const old = this.mode;
    this.mode = mode;
    this.orbit.enabled = mode === 'orbit';
    this.pan.enabled = mode === 'plan';
    this.player.enabled = mode === 'walk';
    this.player.stop();
    if (this.home && (old === 'orbit') !== (mode === 'orbit') && this.settings.walls === 'low') this.buildHome(this.shell);
    this.dress();
    if (mode === 'walk' && old !== 'walk') this.freeWalker(false);
    this.project();
    // rooms may have been added since the last look from here
    if (this.framed && this.home !== this.framedHome) this.frame();
    this.light();
    this.name();
    this.mark();
    this.invalidate(true);
  }

  /** Puts the whole home into the picture. */
  frame(): void {
    if (!this.home) return;
    this.framing = true;
    const { structure, landings } = this.home, free = this.free();
    const [x0, y0, x1, y1] = landings.reduce(([a, b, c, d], { rect }) => [Math.min(a, rect[0]), Math.min(b, rect[1]), Math.max(c, rect[2]), Math.max(d, rect[3])], this.home.bounds), center = [(x0 + x1) / 2, (y0 + y1) / 2];
    this.top.position.set(center[0], 50, center[1]);
    this.pan.target.set(center[0], 0, center[1]);
    // around a home that has only just been begun there is room to draw more
    const around = this.home.area.indoor < 25 ? 6 : 0.5;
    this.top.zoom = Math.min(free.width / (x1 - x0 + around), free.height / (y1 - y0 + around)) / PLAN_UNIT;
    this.top.updateProjectionMatrix();
    this.pan.update();

    // the smallest distance from which all corners can be seen, from the direction that shows the home largest
    const tan = Math.tan(THREE.MathUtils.degToRad(this.eye.fov / 2)), tv = tan * (free.height / this.size.height) * 0.93, th = tan * (free.width / this.size.height) * 0.93;
    const high = this.settings.walls === 'low' ? CUT : structure.height;
    const corners = [
      ...structure.rings.flatMap(r => r.exterior.flatMap(([x, z]) => [0, high].map(y => new THREE.Vector3(x, y, z)))),
      ...this.home.rooms.filter(r => r.outdoor).flatMap(r => r.polygon.flatMap(([x, z]) => [0, 1].map(y => new THREE.Vector3(x, y, z)))),
      ...landings.flatMap(({ rect: [a, b, c, d] }) => [[a, b], [c, b], [c, d], [a, d]].map(([x, z]) => new THREE.Vector3(x, 0, z))),
    ];
    if (!corners.length) corners.push(...[x0, x1].flatMap(x => [y0, y1].map(z => new THREE.Vector3(x, 0, z))));
    const sun = THREE.MathUtils.degToRad(180 - (this.design ?? { lighting: PLAN_LIGHT }).lighting.sunFrom);
    let best: { distance: number; rank: number; target: THREE.Vector3; to: THREE.Vector3 } | null = null;
    for (const azimuth of [28, -28, 62, -62]) {
      const a = THREE.MathUtils.degToRad(azimuth), e = THREE.MathUtils.degToRad(52);
      const to = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
      const right = new THREE.Vector3(0, 1, 0).cross(to).normalize(), up = to.clone().cross(right), target = new THREE.Vector3(center[0], high / 2, center[1]);
      let distance = 1;
      for (let round = 0; round < 6; round++) {
        const seen = corners.map(c => c.clone().sub(target)).map(c => ({ x: c.dot(right), y: c.dot(up), z: c.dot(to) }));
        distance = Math.max(1, ...seen.map(c => c.z + Math.max(Math.abs(c.x) / th, Math.abs(c.y) / tv)));
        const at = seen.map(c => ({ x: c.x / (distance - c.z), y: c.y / (distance - c.z) }));
        const mid = (k: 'x' | 'y') => (Math.min(...at.map(c => c[k])) + Math.max(...at.map(c => c[k]))) / 2;
        target.addScaledVector(right, mid('x') * distance).addScaledVector(up, mid('y') * distance);
      }
      // light from behind the camera makes everything flat; from the side, one wall is bright and the next one is not
      const rank = distance * (Math.cos(a - sun) > 0.7 ? 1.25 : 1);
      if (!best || rank < best.rank * 0.97) best = { distance, rank, target, to };
    }
    // the camera turns around a point near the floor, not one in the air
    const hit = best!.target.clone().addScaledVector(best!.to, -(best!.target.y - 0.4) / best!.to.y);
    this.eye.position.copy(best!.target).addScaledVector(best!.to, best!.distance);
    this.orbit.target.copy(hit);
    this.eye.lookAt(hit);
    this.orbit.update();
    this.framing = false; this.framed = true; this.framedHome = this.home;
    this.invalidate();
  }

  /** Moves the picture just so far that a thing is not hidden behind panels at the edges. Otherwise nothing moves. */
  reveal(target: Target, covered: Insets): void {
    const things = target.kind === 'furniture' ? [this.pieces.get(target.id)?.group] : this.shell?.surfaces.get(target.id) ?? [], box = new THREE.Box3();
    for (const t of things) if (t) box.expandByObject(t);
    if (box.isEmpty() || this.mode === 'walk' || this.held) return;
    const { width, height } = this.size, camera = this.lens, seen = new THREE.Box2(), free = new THREE.Box2(new THREE.Vector2(covered.left, covered.top), new THREE.Vector2(width - covered.right, height - covered.bottom));
    camera.updateMatrixWorld();
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const p = new THREE.Vector3(x, y, z).project(camera);
      seen.expandByPoint(new THREE.Vector2(((p.x + 1) / 2) * width, ((1 - p.y) / 2) * height));
    }
    const all = seen.getSize(new THREE.Vector2()), room = free.getSize(new THREE.Vector2()), part = seen.clone().intersect(free).getSize(new THREE.Vector2());
    if (target.kind === 'furniture' ? part.x * part.y > all.x * all.y * 0.85 : part.x * part.y > all.x * all.y * 0.5 || (part.x > 160 && part.y > 160)) return;
    const middle = seen.getCenter(new THREE.Vector2()), by = (k: 'x' | 'y') => { const half = Math.min(all[k] / 2 + 16, room[k] / 2); return THREE.MathUtils.clamp(middle[k], free.min[k] + half, free.max[k] - half) - middle[k]; };
    const controls = this.mode === 'plan' ? this.pan : this.orbit, away = camera.position.distanceTo(box.getCenter(new THREE.Vector3()));
    const metres = this.mode === 'plan' ? 1 / this.planScale : (2 * Math.tan(THREE.MathUtils.degToRad(this.eye.fov / 2)) * away) / height;
    // along the ground, so that the point the camera turns around stays near the floor
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), ahead = new THREE.Vector3(0, 1, 0).cross(right).normalize(), slope = this.mode === 'plan' ? 1 : Math.max(0.3, (camera.position.y - controls.target.y) / camera.position.distanceTo(controls.target));
    const move = right.multiplyScalar(-by('x') * metres).addScaledVector(ahead, (by('y') * metres) / slope);
    this.framing = true;
    camera.position.add(move); controls.target.add(move); controls.update();
    this.framing = false;
    this.invalidate();
  }

  // --- pointing --------------------------------------------------------------------------------------------------

  /** The thing at a point of the window, in the coordinates of a pointer event. */
  pick(clientX: number, clientY: number, reach = Infinity): Hit | null {
    this.aim(clientX, clientY);
    this.ray.far = reach;
    const found = this.ray.intersectObjects(this.shell ? [this.shell.group, this.pieceGroup] : [this.pieceGroup], true);
    this.ray.far = Infinity;
    for (const { object, point, distance } of found) {
      if (!isShown(object)) continue;
      const meta = object.userData as SurfaceMeta | FurnitureMeta;
      if (meta.kind === 'furniture') return { target: { kind: 'furniture', id: meta.id, part: meta.part }, point: point.toArray(), distance };
      if (meta.kind === 'surface') return { target: { kind: 'surface', id: meta.id }, point: point.toArray(), distance };
    }
    return null;
  }

  /** What the walker looks at within arm's reach: a door or a lamp. */
  lookTarget(reach = 2.4): Hit | null {
    const box = this.canvas.getBoundingClientRect();
    return this.pick(box.left + box.width / 2, box.top + box.height / 2, reach);
  }

  /** The point of the plan below the pointer, on a level plane at this height. */
  floorPoint(clientX: number, clientY: number, height = 0): Vec2 | null {
    this.aim(clientX, clientY);
    const at = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), new THREE.Vector3());
    return at ? [at.x, at.z] : null;
  }

  /** The point of the floor in the middle of the part of the picture that no panel covers. */
  middle(): Vec2 | null {
    const box = this.canvas.getBoundingClientRect(), i = this.insets;
    return this.floorPoint(box.left + (i.left + box.width - i.right) / 2, box.top + (i.top + box.height - i.bottom) / 2);
  }

  /** The point where the pointer meets a wall, for things that hang on walls. */
  wallPoint(clientX: number, clientY: number): { wall: string; point: Vec3 } | null {
    if (!this.shell) return null;
    this.aim(clientX, clientY);
    const hit = this.ray.intersectObjects(this.shell.walls, false)[0];
    return hit ? { wall: (hit.object.userData as SurfaceMeta).id, point: hit.point.toArray() } : null;
  }

  /** Where a point of the home is in the picture, in pixels from the upper left corner. null = behind the camera. */
  toScreen(x: number, y: number, height = 0): Vec2 | null {
    const p = new THREE.Vector3(x, height, y).project(this.lens);
    return p.z < -1 || p.z > 1 ? null : [((p.x + 1) / 2) * this.size.width, ((1 - p.y) / 2) * this.size.height];
  }

  /** Pixels per metre in the view from above. */
  get planScale(): number { return PLAN_UNIT * this.top.zoom; }

  /** While something is dragged the camera has to stand still. */
  holdCamera(hold: boolean): void {
    this.held = hold;
    this.orbit.enabled = this.mode === 'orbit' && !hold;
    this.pan.enabled = this.mode === 'plan' && !hold;
  }

  // --- marks -----------------------------------------------------------------------------------------------------

  setSelection(target: Target | null): void { if (!same(this.marked.selected, target)) { this.marked.selected = target; this.mark(); this.invalidate(); } }
  setHover(target: Target | null): void { if (!same(this.marked.hovered, target)) { this.marked.hovered = target; this.mark(); this.invalidate(); } }

  /** A piece that is about to be placed. Red when it would stand in something else. */
  setGhost(item: FurnitureItem | null, clash = false): void {
    const old = this.ghost;
    if (old && (!item || old.piece.item.catalogId !== item.catalogId || old.piece.item.size !== item.size)) { old.piece.dispose(); old.paint.dispose(); this.ghost = null; }
    if (item) {
      if (!this.ghost) {
        const paint = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false }), piece = buildFurniture(item, this.materials);
        piece.meshes.forEach(m => { m.material = paint; m.castShadow = false; m.receiveShadow = false; m.userData = {}; });
        this.scene.add(piece.group);
        this.ghost = { piece, paint };
      }
      this.ghost.paint.color.set(clash ? CLASH : SELECTED);
      place(this.ghost.piece.group, item);
    }
    this.invalidate();
  }

  // --- walking ---------------------------------------------------------------------------------------------------

  /** Everything that stops the walker right now. */
  colliders(): Collider[] {
    if (!this.walls) {
      const doors = this.shell ? [...this.shell.doors.values()].flatMap(r => doorColliders(r.door, r.open)) : [];
      const things = [...this.pieces.values()].filter(p => p.def.solid).map(p => furnitureCollider(p.item, p.def.stand === 'wall'));
      this.walls = [...this.fixed, ...doors, ...things];
    }
    return this.walls;
  }

  /** Stands at a point of the plan, or at the nearest free place. Without a point: at the start. */
  walkTo(at?: Vec2): void {
    if (!this.home) return;
    if (at) this.player.standAt(at[0], at[1], this.home, this.colliders()); else this.player.toStart(this.home, this.colliders());
    this.invalidate();
  }

  /** The room the walker is in. */
  walkerRoom(): string | null { return this.home ? roomAt(this.home, this.player.x, this.player.z)?.id ?? null : null; }

  /** Tells the scene that keys or the touch stick have changed. */
  wake(): void { this.invalidate(); }

  // --- pictures --------------------------------------------------------------------------------------------------

  /** A picture of the present view without marks and labels, as a data URL. */
  snapshot(width: number, height: number, type: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png'): string {
    this.begin();
    const { width: w, height: h } = this.size, ratio = this.renderer.getPixelRatio(), hidden = [this.marks.selected, this.marks.hovered, this.ghost?.piece.group].filter(g => !!g);
    hidden.forEach(g => { g.visible = false; });
    while (this.materials.work(1000));
    const insets = this.insets, zoom = this.top.zoom;
    this.insets = { top: 0, right: 0, bottom: 0, left: 0 };
    this.size = { width, height };
    this.top.zoom = zoom * Math.min(width / Math.max(1, w), height / Math.max(1, h));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.project();
    this.renderer.render(this.scene, this.lens);
    const url = this.canvas.toDataURL(type, 0.92);
    hidden.forEach(g => { g.visible = true; });
    this.insets = insets;
    this.size = { width: w, height: h };
    this.top.zoom = zoom;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.project();
    this.draw();
    return url;
  }

  /** The home as a group of plain meshes, for a 3D file. Marks, ground and labels are left out. */
  contents(): THREE.Object3D[] { return this.shell ? [this.shell.group, this.pieceGroup] : []; }

  /** Resolves when nothing moves any more and all patterns are drawn. */
  settled(): Promise<void> { return new Promise(done => { this.waiting.push(done); this.invalidate(); }); }

  /** Draws without a pause for some time and reports how fast that was. */
  async measure(milliseconds = 2000): Promise<{ fps: number; slowest: number; frames: number; calls: number; triangles: number }> {
    const times: number[] = [], from = performance.now();
    this.busyUntil = from + milliseconds;
    let last = from;
    while (performance.now() < from + milliseconds) {
      this.invalidate();
      await new Promise(next => requestAnimationFrame(next));
      const now = performance.now(); times.push(now - last); last = now;
    }
    this.draw();
    const { calls, triangles } = this.renderer.info.render;
    return { fps: Math.round((times.length / (last - from)) * 10000) / 10, slowest: Math.round(Math.max(...times)), frames: times.length, calls, triangles };
  }

  /** How many pictures were drawn so far. Stands still when nothing happens. */
  get drawnFrames(): number { return this.frames; }

  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    cancelAnimationFrame(this.request);
    this.watch.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.orbit.dispose(); this.pan.dispose();
    this.setGhost(null);
    this.pieces.forEach(p => p.dispose());
    this.clearMarks();
    this.shell?.dispose();
    this.materials.dispose();
    this.skies.forEach(t => t.dispose());
    this.ground.geometry.dispose(); this.ground.material.alphaMap?.dispose(); this.ground.material.dispose();
    this.shade.geometry.dispose(); this.shade.material.dispose();
    this.scene.environment?.dispose();
    this.sun.shadow.dispose();
    cancelAnimationFrame(this.request);
    this.renderer.dispose();
    this.canvas.remove(); this.labels.element.remove();
  }

  // --- what the page and the film ask for, see page.ts ------------------------------------------------------------
  // STEP 1 ONLY: simple bodies, so that the page and the film can be built at the same time. Package 1, part C builds the real ones.

  private laid = { tapes: new THREE.Group(), outlines: new THREE.Group() };
  private steps = new Set<(seconds: number) => void>();
  private filmDoors: readonly string[] | null = null;
  private unseen = new Set<string>();
  private watchers = new Set<() => void>();
  /** Pieces of the film, until they are taken out of the picture. */
  private lent = new Map<THREE.Object3D, BuiltFurniture>();

  get rest(): 'moving' | 'settling' | 'done' { return this.request ? 'moving' : 'done'; }

  camera(): CameraState {
    const { x, z } = (this.mode === 'plan' ? this.pan : this.orbit).target, at: [number, number] = [x * 100, z * 100], deg = THREE.MathUtils.radToDeg;
    if (this.mode === 'plan') return { at, azimuth: 0, elevation: 90, distance: this.top.position.y * 100 };
    const to = this.eye.position.clone().sub(this.orbit.target), distance = to.length();
    return { at, azimuth: deg(Math.atan2(to.x, to.z)), elevation: deg(Math.asin(to.y / distance)), distance: distance * 100 };
  }

  async moveCamera(to: Partial<CameraState>, seconds: number): Promise<boolean> {
    void seconds;
    const { at, azimuth, elevation, distance } = { ...this.camera(), ...to };
    this.framing = true;
    this.orbit.target.set(at[0] / 100, 0, at[1] / 100);
    this.eye.position.copy(this.orbit.target).addScaledVector(towards(azimuth, elevation), distance / 100);
    this.orbit.update();
    this.framing = false; this.framed = false;
    this.invalidate();
    return true;
  }

  cameraFor(points: readonly XY[], look: { azimuth: number; elevation: number }, insets: Insets = this.insets): CameraState {
    const { width, height } = this.size, tan = Math.tan(THREE.MathUtils.degToRad(this.eye.fov / 2)) * 0.93;
    const th = (tan * Math.max(80, width - insets.left - insets.right)) / height, tv = (tan * Math.max(80, height - insets.top - insets.bottom)) / height;
    const to = towards(look.azimuth, look.elevation), right = new THREE.Vector3(0, 1, 0).cross(to).normalize(), up = to.clone().cross(right);
    const all = points.map(([x, y]) => new THREE.Vector3(x / 100, 0, y / 100)), target = all[0]?.clone() ?? new THREE.Vector3();
    let distance = 2.5;
    for (let round = 0; round < 8 && all.length; round++) {
      const seen = all.map(p => p.clone().sub(target)).map(p => ({ x: p.dot(right), y: p.dot(up), z: p.dot(to) }));
      distance = Math.max(2.5, ...seen.map(p => p.z + Math.max(Math.abs(p.x) / th, Math.abs(p.y) / tv)));
      const middle = (k: 'x' | 'y') => { const at = seen.map(p => p[k] / (distance - p.z)); return (Math.min(...at) + Math.max(...at)) / 2; };
      target.addScaledVector(right, middle('x') * distance).addScaledVector(up, middle('y') * distance);
    }
    // the camera turns around a point of the floor
    const above = target.y / to.y;
    target.addScaledVector(to, -above);
    return { at: [target.x * 100, target.z * 100], azimuth: look.azimuth, elevation: look.elevation, distance: (distance + above) * 100 };
  }

  setSecond(place: { left: number; top: number; width: number; height: number } | null): void { void place; } // STEP 1 ONLY: nothing is drawn there
  setBigTape(on: boolean): void { void on; } // STEP 1 ONLY

  onDrawn(listener: () => void): () => void {
    this.watchers.add(listener);
    return () => { this.watchers.delete(listener); };
  }

  async still(width: number, height: number, type: 'image/png' | 'image/webp', quality?: number): Promise<string> { void quality; return this.snapshot(width, height, type); }

  screenOf([x, y]: XY, height = 0): [number, number] | null { return this.toScreen(x / 100, y / 100, height / 100); }

  setTapes(tapes: readonly Tape[]): void {
    this.lay(this.laid.tapes, tapes.map(({ from: [a, b], to: [c, d], height = 1, tone }) => (
      { at: [(a + c) / 2, (b + d) / 2], size: [Math.hypot(c - a, d - b), 20], angle: THREE.MathUtils.radToDeg(Math.atan2(b - d, c - a)), height, tone, filled: true })));
  }
  setOutlines(outlines: readonly Outline[]): void { this.lay(this.laid.outlines, outlines.map(o => ({ ...o, height: 1 }))); }

  private lay(group: THREE.Group, shapes: (Outline & { height: number })[]): void {
    for (const old of [...group.children] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) { group.remove(old); old.geometry.dispose(); old.material.dispose(); }
    for (const { at, size: [w, d], angle, height, tone, filled } of shapes) {
      const box = (less: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector2((x! * (w / 2 - less)) / 100, (y! * (d / 2 - less)) / 100)), shape = new THREE.Shape(box(0));
      if (!filled) shape.holes.push(new THREE.Path(box(4.5)));
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: tone === 'wrong' ? '#b23325' : '#ffc629' }));
      mesh.position.set(at[0] / 100, height / 100, at[1] / 100);
      mesh.rotation.y = THREE.MathUtils.degToRad(angle);
      group.add(mesh);
    }
    this.scene.add(group);
    this.invalidate();
  }

  glideTo([x, y]: XY): boolean { this.walkTo([x / 100, y / 100]); return true; }
  hold(way: -1 | 0 | 1): void { this.player.key('KeyW', way === 1); this.player.key('KeyS', way === -1); this.invalidate(); }

  walker(): { at: [number, number]; look: number; room: string | null } | null {
    const { x, z, yaw } = this.player;
    return this.mode === 'walk' ? { at: [x * 100, z * 100], look: (((-THREE.MathUtils.radToDeg(yaw)) % 360) + 360) % 360, room: this.walkerRoom() } : null;
  }

  setWalking({ eye, speed, look, steps, body }: WalkSettings): void {
    this.player.settings = { eyeHeight: eye / 100, radius: body / 100, walkSpeed: 1.6 * speed, runSpeed: 3.2 * speed, sensitivity: look, headBob: steps };
    this.invalidate();
  }

  piece(item: FurnitureItem): THREE.Object3D {
    const built = buildFurniture(item, this.materials);
    if (item.modelId) this.ownModel(built, item);
    this.lent.set(built.group, built);
    return built.group;
  }

  add(thing: THREE.Object3D): () => void {
    this.scene.add(thing); this.invalidate(true);
    return () => { this.scene.remove(thing); this.lent.get(thing)?.dispose(); this.lent.delete(thing); this.invalidate(true); };
  }

  hide(items: readonly string[]): () => void {
    const show = (seen: boolean) => { for (const id of items) if (seen) this.unseen.delete(id); else this.unseen.add(id); this.dress(); this.invalidate(true); };
    show(false);
    return () => show(true);
  }
  pale(items: readonly string[]): () => void { return this.hide(items); }

  open(doors: readonly string[], off: readonly string[] = []): () => void {
    const set = (now: readonly string[] | null) => { this.filmDoors = now; this.aimDoors(true); this.invalidate(true); };
    set([...doors, ...off]);
    return () => set(null);
  }

  cut(height: number): () => void {
    void height;
    const { walls } = this.settings;
    this.setSettings({ walls: 'low' });
    return () => this.setSettings({ walls });
  }

  each(step: (seconds: number) => void): () => void {
    this.steps.add(step); this.invalidate();
    return () => { this.steps.delete(step); };
  }

  // --- inside ----------------------------------------------------------------------------------------------------

  private get lens(): THREE.PerspectiveCamera | THREE.OrthographicCamera { return this.mode === 'plan' ? this.top : this.mode === 'walk' ? this.eyes : this.eye; }

  /** Asks for a new picture. `shadows`: something that throws a shadow has changed. */
  private invalidate(shadows = false): void {
    if (shadows) this.renderer.shadowMap.needsUpdate = true;
    if (!this.request && !this.gone) this.request = requestAnimationFrame(this.tick);
  }

  /** Gives the graphics card all programs for the next picture together and leaves the page awake until they are translated.
   *  Without this each one is translated when it is first needed, and on a new device the page stands still for seconds. */
  private async prepare(): Promise<void> {
    const { renderer, lampCount } = this, lost = (): boolean => renderer.getContext().isContextLost();
    if (this.preparing || lost()) return;
    this.preparing = true;
    renderer.compile(this.scene, this.lens);
    // what the reflections are made from; a program that does not draw on the screen is a different one
    const room = new RoomEnvironment(), elsewhere = new THREE.WebGLRenderTarget(1, 1);
    if (this.scene.environment === this.standIn.texture) { renderer.setRenderTarget(elsewhere); renderer.compile(room, this.eye); renderer.setRenderTarget(null); }
    const translated = (): boolean => ((renderer.info.programs ?? []) as unknown as { isReady(): boolean }[]).every(p => p.isReady());
    for (const end = performance.now() + PATIENCE; !this.gone && !this.ready && !lost() && !translated() && performance.now() < end;) await new Promise(next => setTimeout(next, 15));
    this.preparing = false;
    // the light was changed meanwhile: once more. A lost graphics card begins anew when it comes back
    if (lampCount !== this.lampCount) void this.prepare(); else if (!lost()) this.begin();
    room.dispose(); elsewhere.dispose();
  }

  /** From now on pictures are drawn. */
  private begin(): void {
    if (this.ready || this.gone) return;
    if (this.scene.environment === this.standIn.texture) this.reflections();
    this.ready = true;
    this.invalidate(true);
  }

  private tick = (now: number): void => {
    this.request = 0;
    if (!this.ready) { void this.prepare(); return; }
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60;
    let more = now < this.busyUntil || this.steps.size > 0;
    for (const step of [...this.steps]) step(dt);
    if (this.shell && moveDoors(this.shell, dt)) { more = true; this.walls = null; this.renderer.shadowMap.needsUpdate = true; }
    if (this.mode === 'walk') {
      if (this.player.wantsToMove) { this.player.update(dt, this.colliders()); more = true; }
    } else if ((this.mode === 'orbit' ? this.orbit : this.pan).update()) more = true;
    if (this.materials.work()) more = true;
    this.keepUp(this.last ? now - this.last : 0, more);
    this.draw();
    this.last = more ? now : 0;
    if (more) this.invalidate();
    else { const list = this.waiting; this.waiting = []; list.forEach(done => done()); }
  };

  /** A slow device gets a coarser picture while something moves. As soon as everything stands still the picture is sharp. */
  private keepUp(took: number, moving: boolean): void {
    if (!took) this.pace = [];
    else {
      this.pace.push(took);
      if (this.pace.length >= 10) {
        // the middle one of ten: a single slow picture, for example after a change of the home, says nothing
        const middle = this.pace.sort((a, b) => a - b)[5]!;
        // 0.7 is half the pixels: a device that goes up from more than 55 pictures per second does not have to come down again
        if (middle > 1000 / SMOOTH) this.ease = Math.max(FEWEST, this.ease * 0.7); else if (middle < 1000 / 55) this.ease = Math.min(1, this.ease / 0.7);
        this.pace = [];
      }
    }
    const wanted = this.pixels() * (moving ? this.ease : 1);
    if (Math.abs(this.renderer.getPixelRatio() - wanted) > 0.01) this.renderer.setPixelRatio(wanted);
  }

  /** Pixels of the picture per pixel of the page, by the chosen quality. */
  private pixels(): number { return Math.min(window.devicePixelRatio || 1, QUALITY[this.settings.quality].pixels); }

  private draw(): void {
    if (!this.ready || !this.size.width || !this.size.height) return;
    if (this.mode === 'walk') this.player.applyTo(this.eyes, (this.home && roomAt(this.home, this.player.x, this.player.z)?.floorLevel) || 0);
    this.lens.updateMatrixWorld();
    this.assignLamps();
    this.renderer.render(this.scene, this.lens);
    this.frames++;
    this.labels.update(this.lens, this.size.width, this.size.height, at => this.isBehindWalls(at), at => (this.mode === 'plan' ? this.planScale : this.size.height / (2 * Math.tan(THREE.MathUtils.degToRad(this.eye.fov / 2)) * Math.max(0.1, at.distanceTo(this.eye.position)))));
    this.events.drawn?.();
    this.watchers.forEach(tell => tell());
  }

  private resize(force = false): void {
    const width = this.holder.clientWidth, height = this.holder.clientHeight;
    if (!width || !height || (!force && width === this.size.width && height === this.size.height)) return;
    this.size = { width, height };
    this.renderer.setSize(width, height, false);
    this.project();
    if (this.framed) this.frame();
    // drawn at once: a canvas is empty right after it got a new size
    this.draw();
  }

  private free(): { width: number; height: number } {
    const i = this.insets;
    return { width: Math.max(80, this.size.width - i.left - i.right), height: Math.max(80, this.size.height - i.top - i.bottom) };
  }

  /** Fits the cameras to the size of the picture and to the part of it that is free. */
  private project(): void {
    const { width: w, height: h } = this.size, i = this.insets;
    if (!w || !h) return;
    this.eye.aspect = this.eyes.aspect = w / h;
    // a narrow phone gets a higher view than a wide screen
    this.eyes.fov = w >= h ? 62 : 78;
    this.eyes.updateProjectionMatrix();
    Object.assign(this.top, { left: -w / 2 / PLAN_UNIT, right: w / 2 / PLAN_UNIT, top: h / 2 / PLAN_UNIT, bottom: -h / 2 / PLAN_UNIT });
    for (const c of [this.eye, this.top]) {
      if (!i.left && !i.right && !i.top && !i.bottom) c.clearViewOffset();
      else c.setViewOffset(w, h, (i.right - i.left) / 2, (i.bottom - i.top) / 2, w, h);
      c.updateProjectionMatrix();
    }
  }

  private applyQuality(): void {
    const q = QUALITY[this.settings.quality];
    this.ease = 1; this.pace = [];
    this.renderer.setPixelRatio(this.pixels());
    if (this.size.width) this.renderer.setSize(this.size.width, this.size.height, false);
    this.sun.shadow.mapSize.setScalar(q.shadow);
    this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.lamps.forEach(l => { l.removeFromParent(); l.dispose(); });
    this.lamps = Array.from({ length: q.lamps }, () => new THREE.PointLight('#ffffff', 0, LAMP_REACH, 1.7));
    this.scene.add(...this.lamps);
    this.light();
    this.invalidate(true);
  }

  private reflections(): void {
    const maker = new THREE.PMREMGenerator(this.renderer), room = new RoomEnvironment();
    this.scene.environment = maker.fromScene(room, 0.04).texture;
    room.dispose(); maker.dispose();
  }

  private onLost = (e: Event): void => { e.preventDefault(); this.events.lost?.(true); };
  private onRestored = (): void => { this.scene.environment = this.standIn.texture; this.ready = false; this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; this.events.lost?.(false); this.invalidate(true); };

  private buildHome(before: Shell | null): void {
    if (!this.home) return;
    const shell = buildShell(this.home, this.mode === 'orbit' && this.settings.walls === 'low' ? CUT : undefined);
    for (const rig of shell.doors.values()) {
      const old = before?.doors.get(rig.door.id);
      if (old) { rig.open = old.open; rig.show(rig.open); }
    }
    this.clearMarks();
    before?.dispose();
    this.shell = shell;
    this.scene.add(shell.group, shell.hull.group);
    this.walls = null;
    this.paint();
    this.aimDoors(!before);
    this.dress();
    this.light();
    this.name();
    this.mark();
    this.sweep();
    this.invalidate(true);
  }

  /** Shows and hides what belongs to a way of looking at the home. */
  private dress(): void {
    const plan = this.mode === 'plan', walk = this.mode === 'walk', low = this.mode === 'orbit' && this.settings.walls === 'low';
    if (this.shell) {
      this.shell.ceilings.visible = this.shell.hull.roof.visible = walk;
      this.shell.lintels.visible = this.shell.hull.lintels.visible = !plan;
      this.shell.marks.visible = plan;
      const paint = this.materials.get(this.design?.surfaces['building.top'], PLAN_WALL).material;
      this.shell.surfaces.get('building.top')?.forEach(m => { m.material = plan ? this.materials.get(undefined, PLAN_WALL).material : paint; });
    }
    for (const p of this.pieces.values()) p.group.visible = !this.unseen.has(p.item.id) && !(low && ((p.def.stand === 'wall' && p.item.position[1] > CUT - 0.2) || p.def.stand === 'ceiling'));
  }

  private paint(): void {
    if (!this.shell || !this.home) return;
    const known = surfacesOf(this.home), paint = this.design?.surfaces ?? {}, keys: string[] = [];
    for (const [id, meshes] of this.shell.surfaces) {
      const { key, material } = this.materials.get(paint[id], usualMaterial(this.home, known.get(id)!));
      keys.push(key);
      for (const m of meshes) m.material = material;
    }
    for (const m of this.shell.meshes) {
      const own = (m.userData as SurfaceMeta).fixed;
      if (!own) continue;
      const { key, material } = this.materials.get(undefined, own);
      keys.push(key); m.material = material;
    }
    this.paintKeys = keys;
  }

  private furnish(relight: boolean): void {
    if (!this.design) return;
    const lampsOn = this.design.lighting.lamps, wanted = new Set<string>();
    for (const item of this.design.furniture) {
      wanted.add(item.id);
      const old = this.pieces.get(item.id), lit = lampsOn && catalogById.get(item.catalogId)?.light !== undefined && (item.light?.on ?? true);
      if (old && old.item === item && !(relight && old.lit !== lit)) continue;
      if (old && old.lit === lit && old.item.size === item.size && old.item.materials === item.materials && old.item.catalogId === item.catalogId && old.item.modelId === item.modelId) {
        old.item = item; place(old.group, item); continue;
      }
      old?.dispose();
      const piece = buildFurniture(item, this.materials, lit);
      if (lit) for (const m of piece.meshes) { const mat = m.material as THREE.MeshStandardMaterial; if (mat.emissive.getHex()) mat.emissiveIntensity = 1.1; }
      this.pieces.set(item.id, piece);
      this.pieceGroup.add(piece.group);
      if (item.modelId) this.ownModel(piece, item);
    }
    for (const [id, piece] of this.pieces) if (!wanted.has(id)) { piece.dispose(); this.pieces.delete(id); }
    this.walls = null;
    this.dress();
  }

  /** A person's own model takes the place of the grey box as soon as it is read. */
  private ownModel(piece: BuiltFurniture, item: FurnitureItem): void {
    const url = this.picture(item.modelId!);
    if (!url) return;
    loadModel(item.modelId!, url).then(model => {
      if (this.gone || (this.pieces.get(item.id) !== piece && !this.lent.has(piece.group))) return;
      piece.meshes.forEach(m => { m.visible = false; });
      piece.group.add(placeModel(model, item.size, { kind: 'furniture', id: item.id, part: 'body' } satisfies FurnitureMeta));
      this.invalidate(true);
    }).catch(() => { /* the grey box stays */ });
  }

  private aimDoors(atOnce: boolean): void {
    if (!this.shell) return;
    const open = new Set(this.filmDoors ?? this.design?.openDoors ?? []);
    for (const rig of this.shell.doors.values()) {
      rig.target = open.has(rig.door.id) ? 1 : 0;
      if (atOnce) { rig.open = rig.target; rig.show(rig.open); this.walls = null; }
    }
  }

  private light(): void {
    const plan = this.mode === 'plan', l = plan ? PLAN_LIGHT : this.design?.lighting ?? PLAN_LIGHT, look = LOOK[l.time];
    const radius = Math.max(4, (this.home?.radius ?? 6) + 1), [cx, cz] = this.home?.center ?? [0, 0];
    const az = THREE.MathUtils.degToRad(l.sunFrom), el = THREE.MathUtils.degToRad(Math.max(2, l.sunElevation));
    this.sun.color.set(look.sun); this.sun.intensity = l.sunIntensity;
    this.sun.target.position.set(cx, 0, cz);
    this.sun.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(radius + 12).add(this.sun.target.position);
    const box = this.sun.shadow.camera;
    box.left = box.bottom = -radius; box.right = box.top = radius; box.near = 0.5; box.far = radius * 3 + 45;
    box.updateProjectionMatrix();
    const { soft, shine } = this.mode === 'walk' ? look.inside : look.outside;
    this.soft.color.set(look.above); this.soft.groundColor.set(look.below); this.soft.intensity = soft * l.skyIntensity;
    this.scene.environmentIntensity = shine * l.skyIntensity;
    this.renderer.toneMappingExposure = l.exposure;
    // the number of lamps in the picture only changes between "all" and "none": every other number needs new programs
    this.lamps.forEach(p => { p.visible = l.lamps; });
    const count = l.lamps ? this.lamps.length : 0;
    if (count !== this.lampCount) { this.lampCount = count; this.ready = false; }

    const walk = this.mode === 'walk';
    this.scene.background = plan ? new THREE.Color(PLAN_BACKDROP) : walk ? this.sky(l.time) : new THREE.Color(look.backdrop);
    this.ground.visible = walk; this.shade.visible = !plan;
    this.ground.scale.setScalar(70); this.shade.scale.setScalar(radius * 6);
    for (const g of [this.ground, this.shade]) { g.position.x = cx; g.position.z = cz; }
    this.ground.material.color.set(look.ground);
    this.invalidate(true);
  }

  private sky(time: Design['lighting']['time']): THREE.Texture {
    let texture = this.skies.get(time);
    if (!texture) {
      const canvas = document.createElement('canvas'), look = LOOK[time];
      canvas.width = 4; canvas.height = 256;
      const g = canvas.getContext('2d')!, fill = g.createLinearGradient(0, 0, 0, 256);
      fill.addColorStop(0, look.sky); fill.addColorStop(0.47, look.horizon); fill.addColorStop(0.505, look.horizon); fill.addColorStop(0.53, look.ground); fill.addColorStop(1, look.ground);
      g.fillStyle = fill; g.fillRect(0, 0, 4, 256);
      texture = new THREE.CanvasTexture(canvas);
      texture.mapping = THREE.EquirectangularReflectionMapping; texture.colorSpace = THREE.SRGBColorSpace;
      this.skies.set(time, texture);
    }
    return texture;
  }

  /** Gives the lights there are to the lamps nearest to the viewer. */
  private assignLamps(): void {
    if (!this.lamps[0]?.visible || !this.design) return;
    const [cx, , cz] = this.mode === 'walk' ? this.eyes.position.toArray() : this.orbit.target.toArray();
    const lit = [...this.pieces.values()].filter(p => p.lit && p.def.light).sort((a, b) => far(a) - far(b));
    function far(p: BuiltFurniture): number { return Math.hypot(p.item.position[0] - cx, p.item.position[2] - cz); }
    this.lamps.forEach((lamp, i) => {
      const p = lit[i];
      if (!p) { lamp.intensity = 0; return; }
      const usual = p.def.light!, angle = THREE.MathUtils.degToRad(p.item.rotationY), z = usual.z ?? 0;
      lamp.position.set(p.item.position[0] + Math.sin(angle) * z, p.item.position[1] + usual.y, p.item.position[2] + Math.cos(angle) * z);
      lamp.color.copy(lampColor(p.item.light?.kelvin ?? usual.kelvin));
      lamp.intensity = (p.item.light?.intensity ?? usual.intensity) * 5 * this.design!.lighting.lampLevel;
    });
  }

  private name(): void {
    const { labels, lang } = this.settings;
    if (!this.home || !labels || this.mode === 'walk') { this.labels.set([]); return; }
    // from outside a name lies on top of its room, where the walls end: names at floor level would show up in the room in front
    const top = this.settings.walls === 'low' ? CUT : this.home.structure.height;
    this.labels.set(this.home.rooms.map(r => ({
      id: r.id, at: [r.labelPos[0], this.mode === 'orbit' ? top : r.floorLevel, r.labelPos[1]], low: this.mode === 'orbit' && r.outdoor ? 0.6 : undefined, title: r.names[lang],
      detail: this.mode === 'plan' ? roomSize(r, lang) : squareMetres(r.area, lang), room: Math.min(r.bounds[2] - r.bounds[0], r.bounds[3] - r.bounds[1]),
    })));
  }

  /** Is there a wall between the camera and a point outside of the walls? */
  private isBehindWalls(at: THREE.Vector3): boolean {
    const eye = this.eye.position, top = this.settings.walls === 'low' ? CUT : this.home!.structure.height;
    const far = eye.y > top ? (top - at.y) / (eye.y - at.y) : 1, dx = (eye.x - at.x) * far, dz = (eye.z - at.z) * far;
    return this.home!.structure.solids.some(([x0, y0, x1, y1]) => {
      const [a, b] = dx ? [(x0 - at.x) / dx, (x1 - at.x) / dx].sort((m, n) => m - n) : at.x > x0 && at.x < x1 ? [0, 1] : [2, 2];
      const [c, d] = dz ? [(y0 - at.z) / dz, (y1 - at.z) / dz].sort((m, n) => m - n) : at.z > y0 && at.z < y1 ? [0, 1] : [2, 2];
      return Math.max(a, c, 0) < Math.min(b, d, 1);
    });
  }

  private clearMarks(): void {
    for (const g of Object.values(this.marks)) {
      for (const o of [...g.children] as (THREE.Mesh | THREE.LineSegments)[]) { o.removeFromParent(); if (o.userData.own) o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
    }
  }

  /** Colours over what is selected and what the pointer is on. The materials below stay as they are. */
  private mark(): void {
    this.clearMarks();
    const { selected, hovered } = this.marked;
    if (selected) this.outline(selected, this.marks.selected, SELECTED, 0.3);
    if (hovered && !same(hovered, selected)) this.outline(hovered, this.marks.hovered, HOVERED, 0.2);
  }

  private outline(target: Target, into: THREE.Group, color: string, opacity: number): void {
    if (target.kind === 'surface') {
      for (const mesh of this.shell?.surfaces.get(target.id) ?? []) {
        if (!isShown(mesh)) continue;
        mesh.updateWorldMatrix(true, false);
        const over = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        over.matrixAutoUpdate = false; over.matrix.copy(mesh.matrixWorld);
        into.add(over);
      }
      return;
    }
    const piece = this.pieces.get(target.id);
    if (!piece) return;
    const [w, h, d] = piece.item.size, m = 0.015, box = new THREE.BoxGeometry(w + 2 * m, h + 2 * m, d + 2 * m);
    const lines = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color, transparent: true, opacity: Math.min(1, opacity * 3), depthTest: false }));
    box.dispose();
    lines.userData.own = true; lines.renderOrder = 5;
    const stand = piece.def.stand;
    lines.geometry.translate(0, stand === 'ceiling' ? -h / 2 : h / 2, stand === 'wall' ? d / 2 : 0);
    place(lines, piece.item);
    into.add(lines);
  }

  private sweep(): void { this.materials.sweep(new Set([...this.paintKeys, ...[...this.pieces.values(), ...this.lent.values()].flatMap(p => p.materials)])); }

  private aim(clientX: number, clientY: number): void {
    const box = this.canvas.getBoundingClientRect();
    this.lens.updateMatrixWorld();
    this.ray.setFromCamera(new THREE.Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2), this.lens);
  }

  /** After a change of the plan the walker may stand in a wall or in no room at all. */
  private freeWalker(fresh: boolean): void {
    if (!this.home) return;
    if (fresh || !roomAt(this.home, this.player.x, this.player.z)) this.player.toStart(this.home, this.colliders());
    else this.player.standAt(this.player.x, this.player.z, this.home, this.colliders());
  }
}

/** Is it a lamp? Then it can be switched on and off. */
export const isLamp = (item: Pick<FurnitureItem, 'catalogId'>): boolean => catalogById.get(item.catalogId)?.light !== undefined;
export { standOf };

/** The way from the middle of the picture to the camera. */
const towards = (azimuth: number, elevation: number): THREE.Vector3 => {
  const a = THREE.MathUtils.degToRad(azimuth), e = THREE.MathUtils.degToRad(Math.max(1, Math.min(89.9, elevation)));
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
};

const same = (a: Target | null, b: Target | null): boolean => a === b || (!!a && !!b && a.kind === b.kind && a.id === b.id);

function isShown(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** White in the middle, black at the edge: the ground has no visible end. */
function fade(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d')!, fill = g.createRadialGradient(128, 128, 40, 128, 128, 127);
  fill.addColorStop(0, '#fff'); fill.addColorStop(0.55, '#ccc'); fill.addColorStop(1, '#000');
  g.fillStyle = fill; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}
