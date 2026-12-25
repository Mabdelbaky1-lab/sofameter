// The 3D picture of a home: from outside, from above and while walking. It knows nothing about the app around it:
// it is told what to show (setHome, setDesign, setMode …) and draws a new picture only when something has changed.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { LIGHTING, type Design, type FurnitureItem, type SurfaceAssignment, type Vec3 } from '../design/types.ts';
import { usualMaterial } from '../design/styles.ts';
import { buildFurniture, motifOf, place, type BuiltFurniture, type FurnitureMeta } from '../furniture/build.ts';
import { catalogById, standOf } from '../furniture/catalog.ts';
import { loadModel, placeModel } from '../furniture/ownModel.ts';
import { distanceTo, doorColliders, furnitureCollider, homeColliders, type Collider } from '../geometry/collision.ts';
import { RIGHT_ANGLE } from '../geometry/doors.ts';
import { GROUND, type WallPart } from '../geometry/parts.ts';
import { Shell, type SurfaceMeta } from '../geometry/shell.ts';
import { surfacesOf, type SurfaceType } from '../geometry/surfaces.ts';
import { MaterialStore, materialsOf } from '../materials/build.ts';
import type { Door, Home, Room, Vec2 } from '../plan/home.ts';
import type { Rect } from '../plan/types.ts';
import { roomAt } from '../plan/derive.ts';
import type { Lang } from '../plan/words.ts';
import { roomSize, squareMetres } from '../units.ts';
import { soft, type Sight } from './cross.ts';
import { Labels } from './labels.ts';
import './finish.ts';
import { lampsOf, nearby, roomByRoom } from './lamps.ts';
import { SceneLight } from './light.ts';
import { CUT_TOP, LIGHT, between, lightAt, type Light } from './look.ts';
import { INNER, SIDES, heightFrom, heightsOf, hidesBox, type Cut } from './low.ts';
import { Marks, aroundPiece, aroundRoom, onWall, outlined, over, swingOf, type Mark } from './marks.ts';
import { Mat } from './mat.ts';
import { Motions } from './motion.ts';
import type { CameraState, FilmStage, Outline, PageStudio, Tape, WalkSettings, XY } from './page.ts';
import { pale } from './pale.ts';
import { Doorbell, Player } from './player.ts';
import { Ground, openDoors } from './way.ts';
import { meanOf, reachOf, type Piece, type Reach } from './rays.ts';
import { Second, type Place } from './second.ts';
import { Sky } from './sky.ts';
import { Soft, type Eye } from './soft.ts';
import { Tapes } from './tape.ts';
import { View, drawingEye, modelEye, towards, type Insets, type Size, type ViewMode } from './view.ts';
import { Wishes } from './wishes.ts';

export type { Insets, ViewMode } from './view.ts';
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

/** A light, and how much of the sky reaches the rooms in it. */
interface Lit { light: Light; reach: Reach }

const QUALITY: Record<Quality, { pixels: number; shadow: number; lamps: number }> = {
  low: { pixels: 1, shadow: 1024, lamps: 4 },
  medium: { pixels: 1.5, shadow: 2048, lamps: 8 },
  high: { pixels: 2, shadow: 4096, lamps: 14 },
};
/** What the cut edges of the walls look like until somebody paints them. */
const CUT_EDGE: SurfaceAssignment = { materialId: 'paint-charcoal', color: CUT_TOP };
/** Surfaces on which stone is one piece, without joints. */
const SLABS: ReadonlySet<SurfaceType> = new Set(['fixture', 'counter', 'cabinet']);
/** Seconds in which a wall changes its height while the camera passes it. */
const WALL_TIME = 0.15;
/** In so many seconds a new room or piece grows from the floor, a piece turns by a quarter, and a home that is put away sinks into the mat. */
const GROW = 0.18, QUARTER = 0.15, SINK = 0.4;
/** From where the small picture beside the drawing sees the home. */
const BESIDE = { azimuth: 32, elevation: 42 };
/** Seconds in which the home moves aside for a panel. */
const ASIDE = 0.25;
/** Seconds from the model to the drawing and back, and down to a walker or up from him. */
const TILT = 0.6, DOWN = 1.2;
/** Metres per second of somebody who goes to a point by himself. */
const GLIDE = 3;
/** How much of a piece can still be seen while the film passes through it, and before somebody has put it down. */
const PALE = 0.25, GHOST = 0.6;
/** Milliseconds without any movement before the soft light begins. */
const PAUSE = 200;
/** Seconds until the eyes of the walker are used to another light. */
const ADAPT = 0.5;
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
  private view: View;
  private labels = new Labels();
  private materials: MaterialStore;
  private settings: ViewSettings = { quality: 'medium', labels: true, walls: 'full', lang: 'en' };

  private home: Home | null = null;
  private design: Design | null = null;
  private shell: Shell | null = null;
  /** The ways to cut the walls that the shell is prepared for, how high every part of them stands, and whether one is on its way. */
  private cutsNow = '';
  private heights = new Map<string, number>();
  private wallsMove = false;
  private pieces = new Map<string, BuiltFurniture>();
  private pieceGroup = new THREE.Group();
  /** Which materials the walls and floors have, and which one the cut edges of the walls have in the present picture. */
  private paintKeys: string[] = [];
  private edgeKey = '';
  private motions = new Motions();
  /** Rooms whose walls are growing. */
  private added: string[] = [];
  /** The materials of a home that is sinking into the mat. */
  private sinking: string[] = [];
  private fixed: Collider[] = [];
  private walls: Collider[] | null = null;
  /** Where somebody can go by himself, worked out when it is first needed. */
  private paths: Ground | null = null;
  private bell = new Doorbell();
  /** How fast somebody walks, times the usual speed. */
  private speed = 1;

  private lights: SceneLight;
  /** How many lamps the programs for the surfaces are made for. */
  private lampCount = 0;
  private mat: Mat;
  private sky = new Sky();
  private tapes: Tapes;
  private greeting = false;
  /** The light of the picture now, and the one it had when the camera set off from another way of looking. */
  private lit: Lit = { light: LIGHT.day.model, reach: { floor: 0, wall: 0, ceiling: 0 } };
  private crossing: (Lit & { from: ViewMode }) | null = null;
  /** What the eyes of the walker are used to: 0 for a room or 1 for a courtyard, and how much of the sky gets in there. */
  private used: { yard: number; reach: Reach } = { yard: 0, reach: { floor: 0, wall: 0, ceiling: 0 } };
  /** How much of the sky gets into each room the way it is seen now, by its id. */
  private reaches = new Map<string, Reach>();
  /** The home has changed since then. That waits for the next rest, or the light would flicker while somebody drags a wall. */
  private oldReaches = false;
  /** Stands for the reflections until they are made. It has their size, because the programs for the surfaces depend on it. */
  private standIn = new THREE.WebGLRenderTarget(768, 1024);
  private marks: Marks;
  private marked: { selected: Target | null; hovered: Target | null } = { selected: null, hovered: null };
  private ghost: { piece: BuiltFurniture; solid: () => void } | null = null;

  private ray = new THREE.Raycaster();
  /** The home that was last fitted into the picture as a whole. */
  private framedHome: Home | null = null;
  private held = false;
  /** Share of the pixels per side that this device can draw smoothly, and how long its last pictures took. */
  private ease = 1;
  private pace: number[] = [];
  private soft: Soft;
  private second: Second;
  /** A still picture is being made. The picture on the screen waits for it. */
  private making: Promise<void> | null = null;
  private request = 0;
  private stage: PageStudio['rest'] = 'moving';
  /** A finger or a button is down on the picture. */
  private touched = false;
  /** false: the next picture needs programs that the graphics card has not translated yet. The last picture stays as long. */
  private ready = false;
  private preparing = false;
  private last = 0;
  /** Since when nothing moves, and which picture gets the soft light now. */
  private quiet = 0;
  private adding: 'large' | 'small' | null = null;
  private busyUntil = 0;
  private waiting: (() => void)[] = [];
  private frames = 0;
  private watch: ResizeObserver;
  private stillness = window.matchMedia('(prefers-reduced-motion: reduce)');
  private gone = false;

  /** Throws when the browser offers no 3D graphics. `picture` gives the data URL of a person's own picture or model. */
  constructor(private holder: HTMLElement, private events: StudioEvents = {}, private picture: (id: string) => string | undefined = () => undefined) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.canvas.tabIndex = 0;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.holder.append(this.canvas, this.labels.element);

    this.view = new View(this.canvas, () => this.invalidate());
    this.lights = new SceneLight(this.scene, this.renderer);
    this.materials = new MaterialStore(id => this.picture(id), () => { this.second.state = 'old'; this.paleAgain(); this.invalidate(); }, this.lights.shades);
    this.marks = new Marks(look => this.materials.lit(look));
    this.mat = new Mat(this.lights.open);
    this.soft = new Soft(this.renderer, this.scene, this.lights);
    this.second = new Second(this.renderer, this.scene, this.lights, draw => this.inSecond(draw));
    this.tapes = new Tapes(this.renderer.capabilities.maxTextureSize, () => this.invalidate());
    this.scene.add(this.lights.group, this.mat.mesh, this.sky.mesh, this.tapes.group, this.pieceGroup, this.marks.group);
    this.standIn.texture.mapping = THREE.CubeUVReflectionMapping;
    this.scene.environment = this.standIn.texture;
    this.applyQuality();

    this.canvas.addEventListener('webglcontextlost', this.onLost);
    this.canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.canvas.addEventListener('pointerdown', this.onTouch);
    window.addEventListener('pointerup', this.onRelease);
    window.addEventListener('pointercancel', this.onRelease);
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(holder);
    this.setMode('orbit');
    this.resize();
  }

  // --- what to show ----------------------------------------------------------------------------------------------

  /** Shows a home. Call it again with a new home after every change of the plan. `frame` also moves the camera. */
  setHome(home: Home, options: { frame?: boolean } = {}): void {
    if (home === this.home && !options.frame) return;
    if (options.frame) this.motions.finish();
    const { view, mode, shell: before } = this, old = before?.home, sinks = !home.rooms.length && !!old?.rooms.length, seen = view.sight(mode);
    const added = old && !options.frame ? home.rooms.map(r => r.id).filter(id => !old.roomsById.has(id)) : [];
    this.home = home;
    view.keepTo(home.bounds);
    this.fixed = homeColliders(home);
    if (sinks) this.putAway(before!);
    this.added.push(...added);
    this.buildHome(sinks ? null : before);
    if (added.length) this.motions.run('rooms', this.lasting(GROW), share => this.shell?.rise(risen(share)), () => { this.added = []; });
    if (mode === 'walk' || options.frame) this.freeWalker(options.frame ?? false);
    if (options.frame) this.frame(); else this.follow();
    // while the old home sinks the camera sets off from where it was
    if (options.frame && sinks && mode !== 'walk' && this.ready) this.travel(seen, this.lasting(SINK));
  }

  /** Shows a design: only what differs from the last one is built anew. `fresh` puts doors in place at once. */
  setDesign(design: Design, options: { fresh?: boolean } = {}): void {
    const old = this.design;
    if (design === old && !options.fresh) return;
    this.design = design;
    if (!old || old.surfaces !== design.surfaces) this.paint();
    const relight = old?.lighting !== design.lighting;
    if (relight || old?.furniture !== design.furniture) { this.furnish(relight, !!old && !options.fresh); this.oldReaches = true; }
    if (!old) this.reaches.clear();
    if (relight) this.light();
    this.aimDoors(options.fresh ?? !old);
    this.sweep();
    this.mark();
    this.invalidate('home');
  }

  setSettings(patch: Partial<ViewSettings>): void {
    const old = this.settings;
    this.settings = { ...old, ...patch };
    if (old.quality !== this.settings.quality) this.applyQuality();
    if (old.walls !== this.settings.walls) { this.second.state = 'old'; this.cutWalls(); }
    if (old.lang !== this.settings.lang || old.labels !== this.settings.labels || old.walls !== this.settings.walls) this.name();
    this.invalidate();
  }

  /** Parts of the picture that are covered by panels, in pixels. The home is kept in the middle of the free part.
   *  true: the home was fitted into the picture anew. */
  setInsets(insets: Insets): boolean {
    const { view } = this, { framed } = view;
    if ((Object.keys(insets) as (keyof Insets)[]).every(k => insets[k] === view.insets[k])) return false;
    this.cover(view.size, insets, this.lasting(ASIDE));
    return framed;
  }

  /** As long as nobody has moved the home by hand, it is fitted into the free part anew. After that the same piece of it stays there, and a
   *  home that was seen whole stays whole. */
  private cover(size: Size, insets: Insets, seconds: number): void {
    const { view, mode, edges } = this, { framed } = view;
    // the picture on the screen comes last: only one of them can glide
    const whole = (mode === 'plan' ? ['orbit', 'plan'] as const : ['plan', 'orbit'] as const).filter(m => !framed && view.holds(m, edges));
    view.cover(size, insets, seconds);
    if (framed) this.frame(seconds);
    for (const m of whole) if (!view.holds(m, edges, 1)) view.stepBack(m, m === 'plan' ? edges : this.corners(view.camera(m).azimuth), m === mode ? seconds : 0);
  }

  setMode(mode: ViewMode): void {
    const old = this.mode, seconds = mode === old || !this.ready ? 0 : this.lasting(mode === 'walk' || old === 'walk' ? DOWN : TILT);
    // rooms may have been added since the last look from here
    if (this.view.framed && this.home !== this.framedHome) this.frame();
    this.mode = mode;
    this.held = false;
    this.view.use(mode);
    this.player.enabled = mode === 'walk';
    this.player.stop();
    if (mode === 'walk' && old !== 'walk') { this.freeWalker(false); this.lookOut(); }
    this.travel(old, seconds);
    this.cutWalls(seconds);
    this.aimDoors(false);
    this.dress();
    this.reaches.clear();
    this.light();
    this.greet();
    this.name();
    this.mark();
    this.invalidate('shadows');
  }

  /** Puts the whole home into the picture. */
  frame(seconds = 0): void {
    if (!this.home || !this.shell) return;
    const { ground } = this, points = [...this.corners(this.view.first.azimuth), ...this.tapes.corners];
    this.view.frame(points.length ? points : [ground[0], ground[2]].flatMap(x => [ground[1], ground[3]].map(z => new THREE.Vector3(x, 0, z))), ground, seconds);
    this.framedHome = this.home;
    this.cutWalls();
  }

  /** As long as nobody has moved the picture by hand, a home that grows stays in it. */
  private follow(): void {
    const { mode, view, home } = this;
    if (!home || mode === 'walk' || this.held || !view.framed || home === this.framedHome) return;
    if (!view.holds(mode, mode === 'plan' ? this.edges : this.corners(view.first.azimuth))) this.frame(this.lasting(ASIDE));
  }

  /** The corners of the home as it stands there when it is seen from a direction. */
  private corners(azimuth: number): THREE.Vector3[] {
    const { x, z } = towards(azimuth, 0), found = new Map<string, THREE.Vector3>();
    for (const part of this.shell?.parts ?? []) if (part.out) for (const { rect } of part.blocks) for (const px of [rect[0], rect[2]]) for (const pz of [rect[1], rect[3]]) for (const y of [0, heightFrom(part, this.modelCut, [x, z], 0, false)]) found.set(`${px} ${y} ${pz}`, new THREE.Vector3(px, y, pz));
    return [...found.values()];
  }

  /** The home on the floor. */
  private get edges(): THREE.Vector3[] { const [x0, z0, x1, z1] = this.home?.bounds ?? [0, 0, 0, 0]; return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => new THREE.Vector3(x, 0, z)); }

  /** What has to be on the drawing. Around a home that has only just been begun there is room to draw more, and an empty mat shows the
   *  place for a first room of 4 by 3 m. */
  private get ground(): Rect {
    if (!this.home?.rooms.length) return [-0.4, -1.4, 4.4, 4.4];
    const [x0, z0, x1, z1] = this.home.bounds, wider = Math.max(0, 8 - (x1 - x0)) / 2, deeper = Math.max(0, 6 - (z1 - z0)) / 2;
    return [x0 - wider, z0 - deeper, x1 + wider, z1 + deeper];
  }

  /** Moves the picture just so far that a thing is not hidden behind panels at the edges. Otherwise nothing moves. */
  reveal(target: Target, covered: Insets): void {
    const things = target.kind === 'furniture' ? [this.pieces.get(target.id)?.group] : this.shell?.surfaces.get(target.id) ?? [], box = new THREE.Box3();
    // what was built just now has not been drawn yet, and does not know its place
    this.motions.ended(() => { for (const t of things) if (t && isShown(t)) { t.updateWorldMatrix(true, false); box.expandByObject(t); } });
    if (!box.isEmpty() && this.mode !== 'walk' && !this.held) this.view.show(this.mode, box, covered, target.kind === 'furniture');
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
    const box = this.canvas.getBoundingClientRect(), i = this.view.insets;
    return this.floorPoint(box.left + (i.left + box.width - i.right) / 2, box.top + (i.top + box.height - i.bottom) / 2);
  }

  /** The point where the pointer meets a wall, for things that hang on walls. */
  wallPoint(clientX: number, clientY: number): { wall: string; point: Vec3 } | null {
    if (!this.shell) return null;
    this.aim(clientX, clientY);
    const hit = this.ray.intersectObjects(this.shell.faces, false)[0];
    return hit ? { wall: (hit.object.userData as SurfaceMeta).id, point: hit.point.toArray() } : null;
  }

  /** Where a point of the home is in the picture, in pixels from the upper left corner. null = behind the camera. */
  toScreen(x: number, y: number, height = 0): Vec2 | null {
    const p = new THREE.Vector3(x, height, y).project(this.lens);
    return p.z < -1 || p.z > 1 ? null : [((p.x + 1) / 2) * this.view.size.width, ((1 - p.y) / 2) * this.view.size.height];
  }

  /** Pixels per metre in the view from above. */
  get planScale(): number { return this.view.planScale; }

  /** While something is dragged the camera has to stand still. */
  holdCamera(hold: boolean): void {
    this.held = hold;
    this.view.use(hold ? null : this.mode);
    this.follow();
  }

  // --- marks -----------------------------------------------------------------------------------------------------

  setSelection(target: Target | null): void { if (!same(this.marked.selected, target)) { this.marked.selected = target; this.mark(); this.invalidate(); } }
  setHover(target: Target | null): void { if (!same(this.marked.hovered, target)) { this.marked.hovered = target; this.mark(); this.invalidate(); } }

  /** A piece that is about to be placed. Red when it would stand in something else. */
  setGhost(item: FurnitureItem | null, clash = false): void {
    const { ghost } = this;
    if (ghost && (!item || ghost.piece.item.catalogId !== item.catalogId || ghost.piece.item.size !== item.size)) { ghost.solid(); ghost.piece.dispose(); this.ghost = null; }
    if (item && !this.ghost) {
      const piece = this.build(item);
      piece.meshes.forEach(m => { m.userData = {}; });
      this.ghost = { piece, solid: pale(piece.meshes, GHOST) };
      this.scene.add(piece.group);
    }
    if (item) place(this.ghost!.piece.group, item);
    this.marks.lay('ghost', item ? aroundPiece(item, standOf(item), { wrong: clash }) : []);
    this.invalidate();
  }

  // --- walking ---------------------------------------------------------------------------------------------------

  /** Everything that stops the walker right now. */
  colliders(): Collider[] {
    if (!this.walls) {
      const doors = this.shell ? [...this.shell.doors.values()].flatMap(r => doorColliders(r.door, r.open)) : [];
      this.walls = [...this.fixed, ...doors, ...this.things()];
    }
    return this.walls;
  }

  private things(): Collider[] { return [...this.pieces.values()].filter(p => p.def.solid).map(p => furnitureCollider(p.item, p.def.stand === 'wall')); }

  /** Stands at a point of the plan, or at the nearest free place. Without a point: at the start. */
  walkTo(at?: Vec2): void {
    if (!this.home) return;
    this.player.stop(); this.bell.forget();
    if (at) this.player.standAt(at[0], at[1], this.home, this.colliders()); else this.player.toStart(this.home, this.colliders());
    this.invalidate();
  }

  /** The room the walker is in. */
  walkerRoom(): string | null { return this.home ? roomAt(this.home, this.player.x, this.player.z)?.id ?? null : null; }

  /** Tells the scene that keys or the touch stick have changed. */
  wake(): void { this.invalidate(); }

  // --- pictures --------------------------------------------------------------------------------------------------

  /** A picture of the present view without marks and labels, as a data URL. */
  snapshot(width: number, height: number, type: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png', free?: Insets): string {
    this.begin(); this.moveThings(Infinity);
    // on a slow device a sum may be under way, and its light belongs to one of many pictures
    this.soft.drop(); this.lights.settle();
    const { width: w, height: h } = this.view.size, ratio = this.renderer.getPixelRatio();
    this.helping = false;
    while (this.materials.work(1000));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, this.view.lensFor(this.mode, { width, height }, free));
    const url = this.canvas.toDataURL(type, 0.92);
    this.helping = true;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.draw();
    return url;
  }

  /** Lends the furnished home to whoever writes a 3D file: whole walls and every piece, however much of it the picture shows. Ceilings,
   *  marks, ground and labels are left out. */
  async contents<T>(write: (things: THREE.Object3D[]) => Promise<T>): Promise<T> {
    if (!this.home || !this.shell) return write([]);
    this.moveThings(Infinity);
    const shell = new Shell(this.home), pieces = this.pieceGroup.clone();
    shell.prepare(part => [part.height]); shell.stand(part => part.height);
    for (const [id, { open }] of this.shell.doors) { const rig = shell.doors.get(id)!; rig.open = open; rig.show(); }
    shell.ceilings.visible = shell.roof.visible = shell.steps.visible = false;
    for (const m of shell.meshes) m.geometry.deleteAttribute('open');
    for (const p of pieces.children) p.visible = true;
    this.paintShell(shell);
    try { return await write([shell.group, pieces]); } finally { shell.dispose(); this.sweep(); }
  }

  /** Resolves when nothing moves any more, all patterns are drawn and the light is soft. */
  settled(): Promise<void> {
    return new Promise(done => {
      this.waiting.push(done);
      if (this.stage === 'done' && !this.request) this.invalidate(); else this.again();
    });
  }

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
    this.view.dispose(); this.soft.dispose(); this.second.free();
    window.removeEventListener('pointerup', this.onRelease); window.removeEventListener('pointercancel', this.onRelease);
    this.setGhost(null); this.motions.finish();
    this.pieces.forEach(p => { this.solid(p); p.dispose(); }); this.lent.forEach(p => p.dispose());
    this.marks.dispose();
    this.shell?.dispose();
    this.materials.dispose();
    this.mat.dispose(); this.sky.dispose(); this.tapes.dispose(); this.lights.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.canvas.remove(); this.labels.element.remove();
  }

  // --- what the page and the film ask for, see page.ts ------------------------------------------------------------

  private swings: readonly string[] = [];
  private steps = new Set<(seconds: number) => void>();
  /** What the film changes for a while. */
  private cuts = new Wishes<Cut>(() => { this.cutWalls(); this.dress(); this.invalidate('shadows'); });
  private stands = new Wishes<{ open: readonly string[]; off: readonly string[] }>(() => { this.aimDoors(true); this.invalidate('home'); });
  private unseen = new Wishes<readonly string[]>(() => { this.dress(); this.invalidate('home'); });
  private thin = new Wishes<readonly string[]>(() => { this.dress(); this.invalidate('home'); });
  /** The pieces that are pale now, and how each of them becomes solid again. */
  private paled = new Map<BuiltFurniture, () => void>();
  private watchers = new Set<() => void>();
  /** Pieces of the film, until they are taken out of the picture. */
  private lent = new Map<THREE.Object3D, BuiltFurniture>();

  get rest(): PageStudio['rest'] { return this.stage; }

  camera(): CameraState { return this.view.camera(this.mode); }

  moveCamera(to: Partial<CameraState>, seconds: number): Promise<boolean> {
    const arrived = this.view.move(this.mode, to, this.lasting(seconds));
    if (!(this.lasting(seconds) > 0)) this.cutWalls();
    return arrived;
  }

  cameraFor(points: readonly XY[], look: { azimuth: number; elevation: number; height?: number }, insets: Insets = this.view.insets): CameraState { return this.view.cameraFor(points, look, insets); }

  setSecond(place: Place | null): void {
    const { second } = this, before = second.place;
    second.place = place;
    if (!place) second.free(); else if (place.width !== before?.width || place.height !== before.height) second.state = 'old';
    this.cutWalls();
    this.invalidate();
  }

  setBigTape(on: boolean): void {
    if (on === this.greeting) return;
    this.greeting = on;
    this.light(); this.greet();
    if (this.view.framed) this.frame(on ? 0 : this.lasting(ASIDE));
    this.invalidate('shadows');
  }

  onDrawn(listener: () => void): () => void {
    this.watchers.add(listener);
    return () => { this.watchers.delete(listener); };
  }

  /** `free`: panels that will lie over the picture. The home stands in the part between them. Without it a little air is around the home. */
  async still(width: number, height: number, type: 'image/png' | 'image/webp', quality = 0.92, free?: Insets): Promise<string> {
    const { soft } = this;
    if (!soft.possible) return this.snapshot(width, height, type, free);
    // there is one sum only, so the picture on the screen and other wishes have to wait
    while (this.making) await this.making;
    let ready = (): void => {};
    this.making = new Promise(done => { ready = done; });
    try {
      this.begin(); this.moveThings(Infinity); this.pose();
      while (this.materials.work(1000));
      this.helping = false;
      return await soft.picture(this.view.lensFor(this.mode, { width, height }, free), width, height, type, quality);
    } finally {
      this.helping = true;
      this.making = null; ready();
      // a sum that was under way begins anew; a finished picture stays on the screen
      if (this.stage === 'settling') this.invalidate(); else if (this.stage === 'moving') this.again();
    }
  }

  screenOf([x, y]: XY, height = 0): [number, number] | null { return this.toScreen(x / 100, y / 100, height / 100); }

  setTapes(tapes: readonly Tape[]): void { this.tapes.lay(tapes); this.invalidate('shadows'); }
  setOutlines(outlines: readonly Outline[]): void { this.marks.lay('outlines', this.home ? outlines.flatMap(o => outlined(o, this.home!)) : []); this.invalidate(); }

  /** Shows in red how much floor these doors need to open, by their ids. */
  setSwings(doors: readonly string[]): void {
    this.swings = doors;
    this.marks.lay('swings', this.home?.doors.filter(d => doors.includes(d.id)).flatMap(swingOf) ?? []);
    this.invalidate();
  }

  /** Walks to a point of the plan, or to the place beside it when something stands there. False: no way leads there. */
  glideTo([x, y]: XY): boolean {
    const { home, player } = this;
    if (!home || this.mode !== 'walk') return false;
    this.paths ??= new Ground(home, [...this.fixed, ...openDoors(home), ...this.things()], player.settings.radius);
    const way = this.paths.lead([player.x, player.z], [x / 100, y / 100]);
    if (!way) return false;
    if (this.calm) this.walkTo(way[way.length - 1]); else player.follow(way, GLIDE * this.speed);
    this.invalidate();
    return true;
  }

  hold(way: -1 | 0 | 1): void { this.player.key('KeyW', way === 1); this.player.key('KeyS', way === -1); this.invalidate(); }

  walker(): { at: [number, number]; look: number; room: string | null } | null {
    const { x, z, yaw } = this.player;
    return this.mode === 'walk' ? { at: [x * 100, z * 100], look: (((-THREE.MathUtils.radToDeg(yaw)) % 360) + 360) % 360, room: this.walkerRoom() } : null;
  }

  setWalking({ eye, speed, look, steps, body }: WalkSettings): void {
    this.speed = speed; this.paths = null;
    this.player.settings = { eyeHeight: eye / 100, radius: body / 100, walkSpeed: 1.6 * speed, runSpeed: 3.2 * speed, sensitivity: look, headBob: steps };
    this.invalidate();
  }

  piece(item: FurnitureItem): THREE.Object3D {
    const built = this.build(item);
    if (item.modelId) this.ownModel(built, item);
    this.lent.set(built.group, built);
    return built.group;
  }

  add(thing: THREE.Object3D): () => void {
    this.scene.add(thing); this.invalidate('shadows');
    return () => { this.scene.remove(thing); this.lent.get(thing)?.dispose(); this.lent.delete(thing); this.invalidate('shadows'); };
  }

  hide(items: readonly string[]): () => void { return this.unseen.add(items); }
  pale(items: readonly string[]): () => void { return this.thin.add(items); }
  open(doors: readonly string[], off: readonly string[] = []): () => void { return this.stands.add({ open: doors, off }); }
  cut(height: number, behind = false): () => void {
    const low = height / 100;
    return this.cuts.add(behind ? low : { near: low, inner: low, hiding: low });
  }

  each(step: (seconds: number) => void): () => void {
    this.steps.add(step); this.invalidate();
    return () => { this.steps.delete(step); };
  }

  // --- inside ----------------------------------------------------------------------------------------------------

  /** The checks in tests/browser look for the light and the cameras under these names. */
  get sun(): THREE.DirectionalLight { return this.lights.sun; }
  get eye(): THREE.PerspectiveCamera { return this.view.eye; }
  get eyes(): THREE.PerspectiveCamera { return this.view.eyes; }
  get top(): THREE.OrthographicCamera { return this.view.top; }
  get orbit(): View['orbit'] { return this.view.orbit; }
  get pan(): View['pan'] { return this.view.pan; }
  /** The person has asked the system for less movement. */
  private get calm(): boolean { return this.stillness.matches; }
  /** Seconds of a motion. Whoever asked for less motion sees none of it. */
  private lasting(seconds: number): number { return this.calm ? 0 : seconds; }
  private get lens(): THREE.PerspectiveCamera | THREE.OrthographicCamera { return this.view.lensOf(this.mode); }

  /** Asks for a new picture, because something has changed: only where things are seen from, something that throws a shadow, or the
   *  home itself. */
  private invalidate(what: 'view' | 'shadows' | 'home' = 'view'): void {
    if (what !== 'view') this.lights.stale();
    if (what === 'home') this.second.state = 'old';
    this.stage = 'moving';
    this.again();
  }

  /** Asks for one more turn. */
  private again(): void { if (!this.request && !this.gone) this.request = requestAnimationFrame(this.tick); }

  /** Gives the graphics card all programs for the next picture together and leaves the page awake until they are translated.
   *  Without this each one is translated when it is first needed, and on a new device the page stands still for seconds. */
  private async prepare(): Promise<void> {
    const { renderer, lampCount } = this, lost = (): boolean => renderer.getContext().isContextLost();
    if (this.preparing || lost()) return;
    this.preparing = true;
    renderer.compile(this.scene, this.lens);
    // what the reflections are made from; a program that does not draw on the screen is a different one
    const room = new RoomEnvironment(), elsewhere = new THREE.WebGLRenderTarget(1, 1);
    if (this.scene.environment === this.standIn.texture) { renderer.setRenderTarget(elsewhere); renderer.compile(room, this.view.eye); renderer.setRenderTarget(null); }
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
    this.invalidate('home');
  }

  private tick = (now: number): void => {
    this.request = 0;
    if (!this.ready) { void this.prepare(); return; }
    if (this.making) return;
    if (this.stage === 'moving') this.move(now); else if (this.stage === 'settling') this.settle(now);
    if (this.stage !== 'done') { this.again(); return; }
    const list = this.waiting; this.waiting = []; list.forEach(done => done());
  };

  /** One picture of something that moves or has changed. */
  private move(now: number): void {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60;
    let more = now < this.busyUntil || this.steps.size > 0;
    // what a step moves throws a shadow, too
    if (this.steps.size) { for (const step of [...this.steps]) step(dt); this.lights.stale(); }
    if (this.mode === 'walk' && this.player.wantsToMove) { this.player.update(dt, this.colliders()); this.meetDoors(); more = true; }
    if (this.view.update(this.mode, dt)) more = true;
    if (this.shown === 'walk' && this.adapt(dt)) { this.shine(); more = true; }
    if (this.crossing) { more = true; if (this.view.crossing) this.shine(); else this.arrive(); }
    if (this.mode === 'orbit') this.cutWalls(WALL_TIME);
    if (this.moveHome(dt)) more = true;
    if (this.moveThings(dt)) more = true;
    if (this.materials.work()) more = true;
    if (this.hasSecond && this.second.state === 'old') more = true;
    this.keepUp(this.last ? now - this.last : 0, more);
    this.draw();
    this.last = more ? now : 0;
    if (!more) { this.stage = 'settling'; this.quiet = now; this.adding = null; }
  }

  /** Tells the page about closed doors that the walker comes near to. A door on the way he goes by himself has to be open in time. */
  private meetDoors(): void {
    const { player: { x, z, ahead } } = this;
    const doors = [...this.shell!.doors.values()].map(({ door, target }) => ({ id: door.id, closed: target < 0.5, far: door.id === ahead ? 0 : Math.min(...doorColliders(door, 0).map(c => distanceTo(x, z, c))) }));
    for (const id of this.bell.near(doors)) this.events.near?.(id);
  }

  /** Lets the camera go from another way of looking, or from what it saw, to where it belongs now. The light changes on the way. */
  private travel(from: ViewMode | Sight, seconds: number): void {
    this.view.cross(from, this.mode, seconds);
    this.crossing = this.view.crossing ? { ...this.lit, from: typeof from === 'string' ? from : this.mode } : null;
  }

  /** The camera is where it was going to. Only now a walker sees the ceilings. */
  private arrive(): void {
    this.crossing = null;
    this.dress();
    this.light();
  }

  /** Nothing moves: the soft light is added up, unless somebody has a finger on the picture and will go on in a moment. */
  private settle(now: number): void {
    if (this.touched || !this.soft.able || !this.view.size.width) { this.stage = 'done'; return; }
    if (!this.adding) {
      // who waits for the finished picture does not have to wait for the pause as well
      if (!this.waiting.length && now - this.quiet < PAUSE) return;
      this.adding = 'large';
      if (this.oldReaches) { this.oldReaches = false; this.reaches.clear(); if (this.mode === 'walk') this.adapt(Infinity); this.shine(); }
      this.soft.start(this.lens, this.canvas.width, this.canvas.height);
    }
    const large = this.adding === 'large', { drawn, done } = large ? this.soft.step() : this.second.step();
    if (drawn) { if (!large) this.soft.show(); this.laySecond(); this.told(); }
    if (!done) return;
    if (large && drawn && this.hasSecond && this.second.state === 'quick') { this.adding = 'small'; this.second.start(); } else this.stage = 'done';
  }

  private onTouch = (): void => { this.touched = true; this.invalidate(); };
  private onRelease = (): void => { if (this.touched) { this.touched = false; this.invalidate(); } };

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
    const { size } = this.view;
    if (!this.ready || !size.width || !size.height) return;
    this.pose();
    this.soft.drop(); this.lights.settle();
    if (this.hasSecond && !this.wallsMove && !this.crossing && this.second.isDue(performance.now(), this.motions.has('rooms'))) this.second.quick(this.secondEye(), size);
    this.renderer.render(this.scene, this.lens);
    this.laySecond();
    this.labels.update(this.lens, size.width, size.height, at => this.isBehindWalls(at), at => this.view.scaleAt(this.mode, at));
    this.told();
  }

  /** Everything that depends on where the camera is. */
  private pose(): void {
    if (this.mode === 'walk') this.lookOut();
    this.lens.updateMatrixWorld();
    this.sky.mesh.position.copy(this.lens.position);
    this.assignLamps();
  }

  /** Puts the camera to the eyes of the walker. */
  private lookOut(): void { this.player.applyTo(this.view.eyes, (this.home && roomAt(this.home, this.player.x, this.player.z)?.floorLevel) || 0); }

  /** The screen shows a new picture. */
  private told(): void {
    this.frames++;
    this.events.drawn?.();
    this.watchers.forEach(tell => tell());
  }

  private resize(): void {
    const size: Size = { width: this.holder.clientWidth, height: this.holder.clientHeight }, before = this.view.size;
    if (!size.width || !size.height || (size.width === before.width && size.height === before.height)) return;
    this.renderer.setSize(size.width, size.height, false);
    this.cover(size, this.view.insets, 0);
    // drawn at once: a canvas is empty right after it got a new size
    this.draw();
  }

  /** The canvas gets its new size with the next picture (keepUp): before that it would be empty. */
  private applyQuality(): void {
    const { shadow, lamps } = QUALITY[this.settings.quality];
    this.ease = 1; this.pace = [];
    this.soft.tryAgain();
    this.lights.shadows(shadow);
    if (lamps !== this.lights.lamps.length) { this.lights.setLamps(lamps); this.freePrograms(); }
    this.light();
  }

  /** Every program is made for a certain number of lamps. The old ones go, and `prepare` asks for the new ones. */
  private freePrograms(): void {
    // some materials wait for their next use outside the scene
    const known = [...this.materials.all, ...this.marks.materials, ...this.tapes.materials];
    this.scene.traverse(thing => known.push(...materialsOf(thing)));
    known.forEach(material => material.dispose());
    this.ready = false;
  }

  private reflections(): void {
    const maker = new THREE.PMREMGenerator(this.renderer), room = new RoomEnvironment();
    this.scene.environment = maker.fromScene(room, 0.04).texture;
    room.dispose(); maker.dispose();
  }

  private onLost = (e: Event): void => { e.preventDefault(); this.events.lost?.(true); };
  private onRestored = (): void => { this.scene.environment = this.standIn.texture; this.ready = false; this.lights.dispose(); this.soft.free(); this.second.free(); this.events.lost?.(false); this.invalidate('home'); };

  private buildHome(before: Shell | null): void {
    if (!this.home) return;
    const shell = new Shell(this.home, this.added);
    for (const rig of shell.doors.values()) rig.open = before?.doors.get(rig.door.id)?.open ?? 0;
    before?.dispose();
    this.shell = shell; this.cutsNow = '';
    this.scene.add(shell.group);
    for (const slab of shell.slabs) this.lights.spare(slab, 'slabs');
    this.walls = this.paths = null;
    this.cutWalls();
    this.aimDoors(!before);
    this.dress();
    this.light();
    this.name();
    this.mark();
    this.setSwings(this.swings);
    this.greet();
    this.sweep();
    this.invalidate('home');
  }

  /** How the walls are cut in the model, in a way of looking, and in the present picture. */
  private get modelCut(): Cut { return this.settings.walls === 'full' ? 'whole' : SIDES; }
  private cutFor(mode: ViewMode): Cut { return mode === 'plan' ? INNER : mode === 'walk' ? 'whole' : this.modelCut; }
  private get cutWanted(): Cut { return this.cuts.last ?? this.cutFor(this.mode); }

  /** Puts every wall to its height for the present camera, in `seconds` or at once. */
  private cutWalls(seconds = 0): void {
    const { shell, cutWanted: cut } = this;
    if (!shell) return;
    const cuts = [cut, ...(this.hasSecond ? [this.cutFor(this.otherMode)] : [])], names = JSON.stringify(cuts);
    if (names !== this.cutsNow) {
      for (const body of shell.prepare(part => cuts.flatMap(c => heightsOf(part, c)))) this.lights.spare(body, 'walls');
      this.cutsNow = names; this.oldReaches = true;
      this.paint();
    }
    const azimuth = this.view.orbit.getAzimuthalAngle(), heights = this.heights, wanted = (part: WallPart): number => {
      const now = heights.get(part.id) ?? part.height, height = heightFrom(part, cut, [Math.sin(azimuth), Math.cos(azimuth)], now, cut === SIDES && !part.out && this.isHiding(part, now));
      heights.set(part.id, height);
      return height;
    };
    if (!shell.stand(wanted, this.lasting(seconds))) return;
    this.dress(); this.mark();
    this.invalidate('shadows');
  }

  /** What the picture shows. Whoever comes down to walk sees the home from outside until he is there. */
  private get shown(): ViewMode { return this.mode === 'walk' && this.view.crossing ? 'orbit' : this.mode; }

  /** Moves what grows, turns or sinks. False when there is nothing of that kind. */
  private moveThings(dt: number): boolean {
    if (!this.motions.step(dt)) return false;
    this.lights.stale(); this.second.state = 'old';
    return true;
  }

  /** A home that makes room for an empty plan sinks into the mat with everything in it. */
  private putAway(shell: Shell): void {
    const away = new THREE.Group(), pieces = [...this.pieces.values()], depth = shell.home.structure.height - GROUND;
    this.motions.finish();
    this.sinking = this.worn;
    pieces.forEach(p => this.solid(p)); this.pieces.clear();
    this.scene.add(away.add(shell.group, ...pieces.map(p => p.group)));
    this.motions.run('home', this.ready ? this.lasting(SINK) : 0, share => { away.position.y = -depth * share * share; }, () => {
      away.removeFromParent(); shell.dispose(); pieces.forEach(p => p.dispose());
      this.sinking = []; this.sweep();
    });
  }

  /** Is there a small picture of the other way of looking? A walker has none. */
  private get hasSecond(): boolean { return !!this.second.place && this.mode !== 'walk' && !!this.shell; }
  private get otherMode(): 'orbit' | 'plan' { return this.mode === 'plan' ? 'orbit' : 'plan'; }

  private laySecond(): void { if (this.hasSecond) this.second.lay(this.view.size); }

  private secondEye(): Eye {
    const { width, height } = this.second.place!, air = width * 0.03, size = { width, height }, insets = { left: air, top: air, right: air, bottom: air };
    return this.otherMode === 'plan' ? drawingEye(this.ground, size, insets) : modelEye(this.corners(BESIDE.azimuth), BESIDE, size, insets);
  }

  /** Sets the home up for the small picture, lets it be drawn and puts everything back. Marks and tapes belong to the large one. */
  private inSecond(draw: () => void): void {
    const { shell, heights, otherMode: mode } = this, cut = this.cutFor(mode), { x, z } = towards(BESIDE.azimuth, 0);
    if (!shell) return;
    const large = [this.marks.group, this.tapes.group, ...(this.ghost ? [this.ghost.piece.group] : [])];
    large.forEach(g => { g.visible = false; });
    shell.stand(part => heightFrom(part, cut, [x, z], 0, false));
    this.dress(mode); this.shine(mode); this.assignLamps(mode);
    draw();
    large.forEach(g => { g.visible = true; });
    shell.stand(part => heights.get(part.id) ?? part.height);
    this.dress(); this.shine(); this.assignLamps();
  }

  /** Does a wall between rooms hide the piece that is selected? */
  private isHiding(part: WallPart, now: number): boolean {
    const piece = this.marked.selected?.kind === 'furniture' ? this.pieces.get(this.marked.selected.id) : null;
    if (!piece) return false;
    const { min, max } = this.motions.ended(() => new THREE.Box3().setFromObject(piece.group));
    return hidesBox(part, now, this.view.eye.position.toArray(), min.toArray(), max.toArray());
  }

  /** Moves doors and walls. True while there is more to move. */
  private moveHome(dt: number): boolean {
    if (!this.shell) return false;
    const { doors, walls } = this.shell.move(dt);
    if (doors) { this.walls = null; this.oldReaches = true; this.second.state = 'old'; }
    // the shadows of a wall follow when it has arrived
    if (doors || (this.wallsMove && !walls)) this.lights.stale();
    const more = doors || walls || this.wallsMove;
    this.wallsMove = walls;
    return more;
  }

  /** Shows and hides what belongs to a way of looking at the home. */
  private dress(mode = this.shown): void {
    const walk = mode === 'walk';
    if (this.shell) {
      this.shell.ceilings.visible = this.shell.roof.visible = this.shell.steps.visible = walk;
      if (this.shell.surfaces.has('building.top')) this.edgeKey = this.paintOne(this.shell, 'building.top', mode);
    }
    for (const p of this.pieces.values()) {
      p.group.visible = !this.unseen.some(ids => ids.includes(p.item.id)) && (walk || this.hangsWell(p, mode));
      if (!this.thin.some(ids => ids.includes(p.item.id))) this.solid(p); else if (!this.paled.has(p)) this.paled.set(p, pale(meshesIn(p.group), PALE));
    }
  }

  private solid(piece: BuiltFurniture): void { this.paled.get(piece)?.(); this.paled.delete(piece); }

  /** A pattern or a photo that has just been drawn also belongs on what is pale at the moment. */
  private paleAgain(): void {
    const { ghost } = this;
    if (ghost) { ghost.solid(); ghost.solid = pale(ghost.piece.meshes, GHOST); }
    for (const [piece, solid] of this.paled) { solid(); this.paled.set(piece, pale(meshesIn(piece.group), PALE)); }
  }

  /** Lamps on the ceiling are not in the picture from outside. What hangs on a wall goes when the wall is cut below its upper edge; in the
   *  drawing one sees all that begins below the cut. A selected piece can always be seen. */
  private hangsWell({ item, def }: BuiltFurniture, mode: ViewMode): boolean {
    if (def.stand === 'floor' || this.marked.selected?.id === item.id) return true;
    if (def.stand === 'ceiling') return this.settings.walls === 'full' && mode === 'orbit';
    const angle = THREE.MathUtils.degToRad(item.rotationY), [x, low, z] = item.position;
    const cut = this.shell?.cutAt(x - Math.sin(angle) * 0.05, z - Math.cos(angle) * 0.05) ?? Infinity;
    return cut > (mode === 'plan' ? low : low + item.size[1]);
  }

  private paint(): void { if (this.shell) this.paintKeys = this.paintShell(this.shell); }

  /** Gives one surface its material, and back the key of it. The cut edges of the walls keep their colour in the drawing. */
  private paintOne(shell: Shell, id: string, mode = this.shown): string {
    const surface = surfacesOf(shell.home).get(id)!, own = this.design?.surfaces[id], paint = surface.type === 'top' ? (mode !== 'plan' && own) || CUT_EDGE : own;
    const { key, material } = this.materials.get(paint, usualMaterial(shell.home, surface), { slab: SLABS.has(surface.type) });
    for (const m of shell.surfaces.get(id)!) m.material = material;
    return key;
  }

  /** Gives every surface its material, and back the keys of all that are used. */
  private paintShell(shell: Shell): string[] {
    const keys = [...shell.surfaces.keys()].map(id => this.paintOne(shell, id));
    for (const m of shell.meshes) {
      const { fixed, color } = m.userData as SurfaceMeta;
      if (!fixed) continue;
      const { key, material } = this.materials.get(color ? { materialId: fixed, color } : undefined, fixed);
      keys.push(key); m.material = material;
    }
    return keys;
  }

  private build(item: FurnitureItem, lit = false): BuiltFurniture { return buildFurniture(item, this.materials, { lit, motif: motifOf(item, this.design?.furniture ?? []) }); }

  /** `shows`: what is new or turned is seen to grow or to turn. */
  private furnish(relight: boolean, shows: boolean): void {
    if (!this.design) return;
    const { furniture, lighting: { lamps } } = this.design, wanted = new Set<string>();
    for (const item of furniture) {
      wanted.add(item.id);
      const old = this.pieces.get(item.id), lit = lamps && catalogById.get(item.catalogId)?.light !== undefined && (item.light?.on ?? true), sameMotif = old?.motif === motifOf(item, furniture);
      if (old && old.item === item && sameMotif && !(relight && old.lit !== lit)) continue;
      if (old && old.lit === lit && sameMotif && old.item.size === item.size && old.item.materials === item.materials && old.item.catalogId === item.catalogId && old.item.modelId === item.modelId) {
        this.put(old, item, shows); continue;
      }
      if (old) { this.solid(old); old.dispose(); }
      const piece = this.build(item, lit);
      this.pieces.set(item.id, piece);
      this.pieceGroup.add(piece.group);
      if (item.modelId) this.ownModel(piece, item);
      if (!old) this.motions.run(item.id, shows ? this.lasting(GROW) : 0, share => { piece.group.scale.y = risen(share); });
    }
    for (const [id, piece] of this.pieces) if (!wanted.has(id)) { this.solid(piece); piece.dispose(); this.pieces.delete(id); this.motions.drop(id); this.motions.drop(`${id} turns`); }
    this.walls = this.paths = null;
    this.dress();
  }

  /** Brings a piece to its new place. When it has been turned it is seen to turn, the short way around. */
  private put(piece: BuiltFurniture, item: FurnitureItem, shows: boolean): void {
    const { group } = piece, from = group.position.clone(), to = new THREE.Vector3(...item.position), angle = group.rotation.y, turns = `${item.id} turns`;
    const by = THREE.MathUtils.euclideanModulo(THREE.MathUtils.degToRad(item.rotationY) - angle + Math.PI, 2 * Math.PI) - Math.PI;
    piece.item = item;
    this.motions.run(turns, shows ? this.lasting((Math.abs(by) / (Math.PI / 2)) * QUARTER) : 0, share => {
      if (share === 1) place(group, item); else { group.position.lerpVectors(from, to, soft(share)); group.rotation.y = angle + by * soft(share); }
    });
  }

  /** A person's own model takes the place of the grey box as soon as it is read. */
  private ownModel(piece: BuiltFurniture, item: FurnitureItem): void {
    const url = this.picture(item.modelId!);
    if (!url) return;
    loadModel(item.modelId!, url).then(model => {
      if (this.gone || (this.pieces.get(item.id) !== piece && !this.lent.has(piece.group))) return;
      this.solid(piece);
      piece.meshes.forEach(m => { m.visible = false; });
      piece.group.add(placeModel(model, item.size, { kind: 'furniture', id: item.id, part: 'body' } satisfies FurnitureMeta));
      this.dress();
      this.invalidate('home');
    }).catch(() => { /* the grey box stays */ });
  }

  /** On a drawing all doors on hinges stand open, so that everybody sees how much room they need. */
  private aimDoors(atOnce: boolean): void {
    if (!this.shell) return;
    const film = this.stands.last, open = new Set(film?.open ?? this.design?.openDoors ?? []);
    for (const rig of this.shell.doors.values()) {
      const { id, kind } = rig.door, off = film?.off.includes(id) ?? false, before = rig.off;
      // the film opens a door to a right angle, as the way was calculated
      rig.target = open.has(id) ? (film && kind === 'swing' ? RIGHT_ANGLE : 1) : !film && this.mode === 'plan' && kind === 'swing' ? 1 : 0;
      rig.off = off;
      if (off !== before || ((atOnce || this.calm) && rig.open !== rig.target)) { if (atOnce || this.calm) rig.open = rig.target; rig.show(); this.walls = null; }
    }
  }

  private light(): void {
    const walk = this.shown === 'walk', l = this.design?.lighting ?? LIGHTING.day;
    const radius = Math.max(4, (this.home?.radius ?? 6) + (this.greeting ? 3 : 1)), [cx, cz] = this.home?.center ?? [0, 0];
    this.lights.aim(cx, cz, radius);
    if (this.mode === 'walk') this.adapt(Infinity);
    this.shine();
    // the number of lamps in the picture only changes between "all" and "none": every other number needs new programs
    this.lights.lamps.forEach(p => { p.visible = l.lamps; });
    const count = l.lamps ? this.lights.lamps.length : 0;
    if (count !== this.lampCount) { this.lampCount = count; this.ready = false; }

    // on the way down to a walker the horizon comes into the picture
    this.mat.mesh.visible = !walk; this.sky.mesh.visible = this.mode === 'walk' || this.crossing?.from === 'walk';
    this.mat.paint(l.time); this.sky.paint(l.time);
    this.mat.lay(cx, cz, radius);
    this.invalidate('home');
  }

  /** Lights the home for a way of looking. While the camera is on its way the light changes with it. */
  private shine(mode = this.mode): void {
    const set = this.design?.lighting ?? LIGHTING.day, { yard, reach } = this.used;
    let lit: Lit = mode === 'walk' ? { light: between(lightAt(set, 'room'), lightAt(set, 'yard'), yard), reach } : { light: lightAt(set, mode === 'plan' ? 'drawing' : 'model'), reach: meanOf((this.design ? this.home?.rooms ?? [] : []).map(room => ({ area: room.area, reach: this.reachIn(room) }))) };
    if (this.crossing && mode === this.mode) {
      const { crossing: from, view: { crossed } } = this, mix = (part: keyof Reach): number => THREE.MathUtils.lerp(from.reach[part], lit.reach[part], crossed);
      lit = { light: between(from.light, lit.light, crossed), reach: { floor: mix('floor'), wall: mix('wall'), ceiling: mix('ceiling') } };
    }
    this.lit = lit;
    this.lights.set(lit.light, mode === 'walk' && this.shown === 'walk', lit.reach);
    if (this.design && mode !== 'walk') this.shell?.openFloors(id => this.lights.compare((this.reaches.get(id) ?? lit.reach).floor) - 1);
  }

  private reachIn(room: Room): Reach {
    if (!this.reaches.size) {
      const walls = this.wallPieces(), rooms = this.home?.rooms ?? [], floor = rooms.reduce((sum, r) => sum + r.area, 0);
      const full = [...this.pieces.values()].filter(p => p.def.solid && p.def.stand === 'floor').reduce((sum, { item: { size } }) => sum + size[0] * size[2], 0);
      for (const r of rooms) this.reaches.set(r.id, reachOf(r, walls, full / floor, this.mode === 'walk'));
    }
    // a room that somebody has just drawn waits for the next rest
    return this.reaches.get(room.id) ?? this.reaches.values().next().value!;
  }

  /** Everything that can stop light on its way into the rooms: the walls as high as they stand now, and the doors that are shut. */
  private wallPieces(): Piece[] {
    const { shell } = this;
    if (!shell) return [];
    const walls = shell.parts.flatMap(part => part.blocks.flatMap(b => b.solid.map(([from, to]): Piece => ({ rect: b.rect, from, to: Math.min(to, shell.heightOf(part)) })).filter(p => p.to > p.from)));
    const leaves = [...shell.doors.values()].filter(({ door, open }) => door.kind === 'swing' && open < 0.5).map(({ door: { axis, s0, s1, faceA, faceB, height } }): Piece => {
      const rect: Rect = axis === 'x' ? [s0, faceA, s1, faceB] : [faceA, s0, faceB, s1];
      return { rect, from: 0, to: Math.min(height, shell.heightAt((rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2)) };
    });
    return [...walls, ...leaves];
  }

  /** The eyes of the walker get used to the light of the next room in half a second. True while that takes place. */
  private adapt(dt: number): boolean {
    const room = this.home && roomAt(this.home, this.player.x, this.player.z);
    const { yard, reach } = this.used, goal = { yard: room?.outdoor ? 1 : 0, reach: room ? this.reachIn(room) : reach }, step = dt / ADAPT;
    const parts = ['floor', 'wall', 'ceiling'] as const;
    if (dt < Infinity && yard === goal.yard && parts.every(k => reach[k] === goal.reach[k])) return false;
    const towards = (from: number, to: number, most: number): number => from + THREE.MathUtils.clamp(to - from, -most, most);
    this.used = { yard: towards(yard, goal.yard, step), reach: { ...reach } };
    for (const k of parts) this.used.reach[k] = towards(reach[k], goal.reach[k], step * 0.1);
    return true;
  }

  /** The long tape lies in front of the home while a first visitor looks at it, never on the drawing or on the way of a walker. */
  private greet(): void {
    const [x0, , x1, z] = this.home?.bounds ?? [0, 0, 0, 0];
    this.tapes.greet(this.greeting && this.home && this.mode === 'orbit' ? { x0, x1, z } : null);
  }

  /** Gives the lights there are to the lamps that matter most for this picture. */
  private assignLamps(mode = this.shown): void {
    if (!this.lampCount || !this.design || !this.home) return;
    const { home, lights, shell } = this, { x, z } = this.view.eyes.position, walk = mode === 'walk', all = lampsOf(home, this.pieces.values(), walk);
    const isClosed = ({ id, kind }: Door): boolean => { const rig = shell?.doors.get(id); return kind === 'swing' && !!rig && !rig.open && !rig.off; };
    const lamps = all.length <= lights.lamps.length ? all : walk ? nearby(all, home, [x, z], isClosed) : roomByRoom(all);
    lights.lamps.forEach((light, i) => {
      const lamp = lamps[i];
      light.intensity = lamp ? lamp.power * this.design!.lighting.lampLevel : 0;
      if (lamp) { light.position.set(...lamp.at); light.color.copy(lamp.color); light.distance = lamp.reach; }
    });
  }

  private name(): void {
    const { labels, lang } = this.settings;
    if (!this.home || !labels || this.mode === 'walk') { this.labels.set([]); return; }
    // from outside a name lies on top of its room, where the walls end: names at floor level would show up in the room in front
    const top = this.settings.walls === 'low' ? INNER : this.home.structure.height;
    this.labels.set(this.home.rooms.map(r => ({
      id: r.id, at: [r.labelPos[0], this.mode === 'orbit' ? top : r.floorLevel, r.labelPos[1]], low: this.mode === 'orbit' && r.outdoor ? 0.6 : undefined, title: r.names[lang],
      detail: this.mode === 'plan' ? roomSize(r, lang) : squareMetres(r.area, lang), room: Math.min(r.bounds[2] - r.bounds[0], r.bounds[3] - r.bounds[1]),
    })));
  }

  /** Is there a wall between the camera and a point outside of the walls? */
  private isBehindWalls(at: THREE.Vector3): boolean {
    const eye = this.view.eye.position, top = this.settings.walls === 'low' ? INNER : this.home!.structure.height;
    const far = eye.y > top ? (top - at.y) / (eye.y - at.y) : 1, dx = (eye.x - at.x) * far, dz = (eye.z - at.z) * far;
    return this.home!.structure.solids.some(([x0, y0, x1, y1]) => {
      const [a, b] = dx ? [(x0 - at.x) / dx, (x1 - at.x) / dx].sort((m, n) => m - n) : at.x > x0 && at.x < x1 ? [0, 1] : [2, 2];
      const [c, d] = dz ? [(y0 - at.z) / dz, (y1 - at.z) / dz].sort((m, n) => m - n) : at.z > y0 && at.z < y1 ? [0, 1] : [2, 2];
      return Math.max(a, c, 0) < Math.min(b, d, 1);
    });
  }

  /** Lines around what is selected and, half as wide, around what the pointer is on. */
  private mark(): void {
    const { selected, hovered } = this.marked;
    this.marks.lay('selected', selected ? this.markOf(selected, false) : []);
    this.marks.lay('hovered', hovered && !same(hovered, selected) ? this.markOf(hovered, true) : []);
  }

  private markOf({ kind, id }: Target, thin: boolean): Mark[] {
    if (kind === 'furniture') { const piece = this.pieces.get(id); return piece ? aroundPiece(piece.item, piece.def.stand, { thin }) : []; }
    const { shell, home } = this, surface = home && surfacesOf(home).get(id), room = surface?.room ? home!.roomsById.get(surface.room) : null, wall = room?.walls.find(w => w.id === id);
    if (!shell || !surface) return [];
    if (wall) return onWall(wall, (x, z) => shell.heightAt(x, z), thin);
    return room && surface.type === 'floor' ? aroundRoom(room, thin) : over((shell.surfaces.get(id) ?? []).filter(isShown));
  }

  /** Marks and the piece under the pointer help to work; they are left out of a picture that is kept. */
  private set helping(shown: boolean) { this.marks.helping = shown; if (this.ghost) this.ghost.piece.group.visible = shown; }

  /** The keys of all materials that the present home and its furniture have. */
  private get worn(): string[] { return [...this.paintKeys, this.edgeKey, ...[...this.pieces.values()].flatMap(p => p.materials)]; }

  /** Frees what nothing in the picture uses. A material that is missing here would be freed while it is still seen. */
  private sweep(): void {
    const others = [...this.lent.values(), ...(this.ghost ? [this.ghost.piece] : [])];
    this.materials.sweep(new Set([...this.worn, ...this.sinking, ...others.flatMap(p => p.materials)]));
  }

  private aim(clientX: number, clientY: number): void {
    const box = this.canvas.getBoundingClientRect();
    this.lens.updateMatrixWorld();
    this.ray.setFromCamera(new THREE.Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2), this.lens);
  }

  /** After a change of the plan the walker may stand in a wall or in no room at all. */
  private freeWalker(fresh: boolean): void {
    if (!this.home) return;
    this.player.stop(); this.bell.forget();
    if (fresh || !roomAt(this.home, this.player.x, this.player.z)) this.player.toStart(this.home, this.colliders());
    else this.player.standAt(this.player.x, this.player.z, this.home, this.colliders());
  }
}

/** Is it a lamp? Then it can be switched on and off. */
export const isLamp = (item: Pick<FurnitureItem, 'catalogId'>): boolean => catalogById.get(item.catalogId)?.light !== undefined;
export { standOf };

/** The share of its height that a growing thing has: quick at first, slow at the end. Without any height its light could not be worked out. */
const risen = (share: number): number => Math.max(0.02, 1 - (1 - share) ** 3);

const same = (a: Target | null, b: Target | null): boolean => a === b || (!!a && !!b && a.kind === b.kind && a.id === b.id);

const meshesIn = (group: THREE.Object3D): THREE.Mesh[] => { const list: THREE.Mesh[] = []; group.traverse(o => { if (o instanceof THREE.Mesh && o.visible) list.push(o); }); return list; };

function isShown(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}
