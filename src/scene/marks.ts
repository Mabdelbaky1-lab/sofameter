// What lies in the picture without belonging to the home: the yellow line around what is selected, the places of a piece on its way,
// and in red what stands in the way.
import * as THREE from 'three';
import type { Stand } from '../plan/settle.ts';
import { RIGHT_ANGLE, doorLeaves, leafDirection } from '../geometry/doors.ts';
import { arc, band, fan, outlineOf, sheet } from '../geometry/lines.ts';
import { GROUND } from '../geometry/parts.ts';
import type { FurnitureItem } from '../design/types.ts';
import type { Door, Home, Room, Vec2, WallFace } from '../plan/home.ts';
import { roomAt } from '../plan/derive.ts';
import { TAPE, WRONG } from './look.ts';
import type { Outline } from './page.ts';

/** Metres. The width of a line on the floor, on a wall and around something in the way, and how far it lies from the thing it is about. */
const LINE = 0.045, ON_WALL = 0.05, RED = 0.05, BESIDE = 0.02;
/** Heights above the floor. Rugs are a centimetre thick, a line lies on its sheet, and red covers yellow. */
const SHEET = 0.018, HIGH = 0.026, HIGHER = 0.03;

const PAINTS = {
  yellow: { color: TAPE, roughness: 0.6 },
  red: { color: WRONG, roughness: 0.6 },
  whiteSheet: { color: '#ffffff', roughness: 0.9, transparent: true, opacity: 0.34, depthWrite: false },
  redSheet: { color: WRONG, roughness: 0.9, transparent: true, opacity: 0.5, depthWrite: false },
  swing: { color: '#c8402f', roughness: 0.8, transparent: true, opacity: 0.62, depthWrite: false },
  /** Over the paint of something that has no simple edge, such as a door. */
  veil: { color: TAPE, roughness: 0.6, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 },
} satisfies Record<string, THREE.MeshStandardMaterialParameters>;
type Paint = keyof typeof PAINTS;

/** `borrowed`: the shape belongs to the home and stays when the mark goes. The mark also shares its place, so that it moves along. */
export interface Mark { shape: THREE.BufferGeometry; paint: Paint; at: THREE.Matrix4; borrowed?: boolean }
type Layer = 'selected' | 'hovered' | 'ghost' | 'outlines' | 'swings';

export class Marks {
  readonly group = new THREE.Group();
  private layers = new Map<Layer, THREE.Group>();
  private paints = new Map<Paint, THREE.Material>();
  private lit: (look: THREE.MeshStandardMaterialParameters) => THREE.Material;

  /** `lit`: makes a material that takes the light like everything in the home. */
  constructor(lit: (look: THREE.MeshStandardMaterialParameters) => THREE.Material) { this.lit = lit; }

  /** Puts these marks in the place of the last ones of their kind. */
  lay(layer: Layer, marks: readonly Mark[]): void {
    const group = this.layers.get(layer) ?? new THREE.Group();
    this.layers.set(layer, group); this.group.add(group);
    this.clear(group);
    for (const { shape, paint, at, borrowed } of marks) {
      const mesh = new THREE.Mesh(shape, this.paint(paint));
      mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false; mesh.matrixWorld = at;
      mesh.receiveShadow = true; mesh.userData = { borrowed };
      group.add(mesh);
    }
  }

  /** Leaves out what only helps to work, for a picture that is kept. What the page has laid on the floor stays. */
  set helping(shown: boolean) { for (const layer of ['selected', 'hovered', 'ghost'] as const) { const group = this.layers.get(layer); if (group) group.visible = shown; } }

  get materials(): THREE.Material[] { return [...this.paints.values()]; }

  dispose(): void {
    this.layers.forEach(g => this.clear(g));
    this.materials.forEach(m => m.dispose());
  }

  private clear(group: THREE.Group): void {
    for (const old of [...group.children] as THREE.Mesh[]) { group.remove(old); if (!old.userData.borrowed) old.geometry.dispose(); }
  }

  private paint(name: Paint): THREE.Material {
    const paint = this.paints.get(name) ?? this.lit(PAINTS[name]);
    this.paints.set(name, paint);
    return paint;
  }
}

const box = (w: number, d: number): Vec2[] => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
const placed = (x: number, y: number, z: number, turn = 0): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
/** Puts a flat shape upright: what lay to the south now stands up. */
const UPRIGHT = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0));

/** A line around a piece: on the floor or the table below it, on the wall behind it, or around the lower end of a lamp. `thin`: half the
 *  width, for what the pointer is on. */
export function aroundPiece({ position: [x, y, z], rotationY, size: [w, h, d] }: FurnitureItem, stand: Stand, { thin = false, wrong = false } = {}): Mark[] {
  const line = (wrong ? RED : LINE) * (thin ? 0.5 : 1), out = 2 * (BESIDE + line), at = placed(x, y, z, THREE.MathUtils.degToRad(rotationY)), paint = wrong ? 'red' : 'yellow';
  if (stand === 'wall') return [{ shape: band(box(w + out, h + out), line), paint, at: at.multiply(placed(0, h / 2, 0.012)).multiply(UPRIGHT) }];
  return [{ shape: band(box(w + out, d + out), line), paint, at: at.multiply(placed(0, stand === 'ceiling' ? -h : HIGH, 0)) }];
}

/** A line along the walls of a room. */
export const aroundRoom = ({ polygon, floorLevel }: Room, thin = false): Mark[] =>
  [{ shape: band(polygon, LINE * (thin ? 0.5 : 1)), paint: 'yellow', at: placed(0, floorLevel + HIGH, 0) }];

/** A line on the face of a wall. `heightAt`: how high the wall stands at a point of the plan. */
export function onWall({ a, b, length, inward: [nx, nz], spans, openings }: WallFace, heightAt: (x: number, z: number) => number, thin = false): Mark[] {
  const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length, inside = (s: number) => heightAt(a[0] + ux * s - nx * 0.03, a[1] + uz * s - nz * 0.03);
  const at = new THREE.Matrix4().makeBasis(new THREE.Vector3(ux, 0, uz), new THREE.Vector3(nx, 0, nz), new THREE.Vector3(0, 1, 0)).setPosition(a[0] + nx * 0.012, 0, a[1] + nz * 0.012);
  return outlineOf({ spans, openings }, inside).map(points => ({ shape: band(points, ON_WALL * (thin ? 0.5 : 1)), paint: 'yellow', at }));
}

/** For what has no simple edge: a veil over all of it. */
export const over = (meshes: readonly THREE.Mesh[]): Mark[] => meshes.map(({ geometry, matrixWorld }) => ({ shape: geometry, paint: 'veil', at: matrixWorld, borrowed: true }));

/** Does a piece that lies like this reach into a room? */
const inRoom = (home: Home, at: THREE.Matrix4, w: number, d: number): boolean => [-0.5, -0.25, 0, 0.25, 0.5].some(a => [-0.5, 0, 0.5].some(b => {
  const { x, z } = new THREE.Vector3(a * w, 0, b * d).applyMatrix4(at);
  return !!roomAt(home, x, z);
}));

/** What the page lays on the floor, or on the mat where the home ends. A filled outline is a place that a piece takes up, so its outer
 *  edge has the true size. Any other one goes around a piece that stands there. */
export function outlined({ at: [x, y], size: [w, d], angle, tone, filled }: Outline, home: Home): Mark[] {
  const wrong = tone === 'wrong', line = wrong ? RED : LINE, out = filled ? 0 : 2 * (BESIDE + line), corners = box(w / 100 + out, d / 100 + out);
  const at = placed(x / 100, 0, y / 100, THREE.MathUtils.degToRad(angle)), ground = inRoom(home, at, w / 100, d / 100) ? 0 : GROUND;
  const lying = (high: number): THREE.Matrix4 => at.clone().setPosition(x / 100, ground + high, y / 100);
  const edge: Mark = { shape: band(corners, line), paint: wrong ? 'red' : 'yellow', at: lying(wrong ? HIGHER : HIGH) };
  return filled ? [edge, { shape: sheet(corners, line), paint: wrong ? 'redSheet' : 'whiteSheet', at: lying(SHEET) }] : [edge];
}

/** The floor that the leaves of a door need to open. */
export const swingOf = (door: Door): Mark[] => (door.kind === 'swing' ? doorLeaves(door) : []).flatMap(leaf => {
  const { hinge: [x, z], width } = leaf, shut = leafDirection(leaf, 0), open = leafDirection(leaf, RIGHT_ANGLE);
  return [{ shape: fan(width, shut, open), paint: 'swing', at: placed(x, SHEET, z) }, { shape: arc(width, shut, open, LINE), paint: 'red', at: placed(x, HIGH, z) }] satisfies Mark[];
});
