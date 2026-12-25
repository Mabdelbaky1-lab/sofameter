// Yellow measuring tapes: short ones on the floor of a room, and the long one in front of the home that greets a first visitor.
import * as THREE from 'three';
import { block, joined, put, roundBlock } from '../geometry/round.ts';
import { GROUND } from '../geometry/parts.ts';
import { CUT_TOP, TAPE, WRONG } from './look.ts';
import type { Tape } from './page.ts';

const SHORT = { width: 0.2, printed: 20 }, LONG = { width: 0.3, before: 0.725 };
/** Pixels of the print for a metre of tape. */
const SHARP = 420;

/** The print of a tape: a mark at every 10 cm and a number at every metre. */
function print(canvas: HTMLCanvasElement, length: number): void {
  const { width: w, height: h } = canvas, g = canvas.getContext('2d')!, metre = w / length;
  g.fillStyle = TAPE; g.fillRect(0, 0, w, h);
  g.fillStyle = CUT_TOP;
  for (let i = 0; i <= length * 10 + 1e-6; i++) {
    const whole = i % 10 === 0, wide = Math.max(1.5, metre * (whole ? 0.016 : 0.009));
    g.fillRect((i / 10) * metre - wide / 2, 0, wide, h * (whole ? 1 : i % 5 === 0 ? 0.4 : 0.24));
  }
  g.font = `700 ${Math.round(h * 0.78)}px 'Reem Kufi', sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'right';
  for (let m = 1; m <= length + 1e-6; m++) g.fillText(String(m), (m - 0.045) * metre, h * 0.6);
}

/** A strip along x that begins at 0. Its long edges are bent up a little, as on every steel tape. */
function strip(length: number, width: number, printed: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(length, width, 1, 4).rotateX(-Math.PI / 2), at = g.attributes.position!, uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) { at.setY(i, 0.012 * (at.getZ(i) / (width / 2)) ** 2); uv.setX(i, (uv.getX(i) * length) / printed); }
  g.translate(length / 2, 0, 0).computeVertexNormals();
  return g;
}

export class Tapes {
  readonly group = new THREE.Group();
  private short = new THREE.Group();
  private long = new THREE.Group();
  private prints: { texture: THREE.CanvasTexture; length: number }[] = [];
  private paper: { measure: THREE.MeshStandardMaterial; wrong: THREE.MeshStandardMaterial } | null = null;
  private front = '';

  /** `widest`: the widest picture that the graphics card can hold. `changed`: the print has changed, the picture has to be drawn anew. */
  constructor(private widest: number, private changed: () => void) {
    this.group.add(this.short, this.long);
    void document.fonts.load("700 40px 'Reem Kufi'").then(() => {
      for (const { texture, length } of this.prints) { print(texture.image as HTMLCanvasElement, length); texture.needsUpdate = true; }
      this.changed();
    });
  }

  /** Short tapes on the floor or higher. */
  lay(tapes: readonly Tape[]): void {
    clear(this.short);
    if (tapes.length && !this.paper) {
      const map = this.texture(SHORT.printed, SHORT.width), yellow = new THREE.Color(TAPE), red = new THREE.Color(WRONG);
      map.wrapS = THREE.RepeatWrapping;
      this.paper = { measure: new THREE.MeshStandardMaterial({ map, roughness: 0.55 }), wrong: new THREE.MeshStandardMaterial({ map, roughness: 0.55, color: new THREE.Color(red.r / yellow.r, red.g / yellow.g, red.b / yellow.b) }) };
    }
    for (const { from: [a, b], to: [c, d], height = 0, tone } of tapes) {
      const mesh = shadowed(new THREE.Mesh(strip(Math.hypot(c - a, d - b) / 100, SHORT.width, SHORT.printed), this.paper![tone]));
      mesh.position.set(a / 100, height / 100 + 0.018, b / 100);
      mesh.rotation.y = -Math.atan2(d - b, c - a);
      this.short.add(mesh);
    }
  }

  /** The long tape in front of a home from x0 to x1 that ends at z. null = put away. */
  greet(home: { x0: number; x1: number; z: number } | null): void {
    const front = home ? `${home.x0} ${home.x1} ${home.z}` : '';
    if (front === this.front) return;
    this.front = front;
    for (const { material } of this.long.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]) { this.forget(material.map); material.dispose(); }
    clear(this.long);
    if (!home) return;
    const length = home.x1 - home.x0 + 0.145, size = 0.92, add = (g: THREE.BufferGeometry, material: THREE.MeshStandardMaterialParameters, x: number, y: number) => {
      const mesh = shadowed(new THREE.Mesh(g, new THREE.MeshStandardMaterial(material)));
      mesh.position.set(x, y, 0); this.long.add(mesh);
      return mesh;
    };
    this.long.position.set(home.x0, GROUND, home.z + LONG.before);
    add(strip(length, LONG.width, length), { map: this.texture(length, LONG.width), roughness: 0.55 }, 0, 0.012);
    add(joined([put(block(0.1, 0.012, 0.256), 0.04, 0.034, 0), put(block(0.014, 0.09, 0.32), -0.01, 0, 0)]), { color: '#c9cdcc', roughness: 0.35, metalness: 0.85 }, 0, 0);
    const ring = (z: number) => put(new THREE.TorusGeometry(0.35, 0.014, 10, 64), -0.08, 0.6, z);
    const middle = home.x1 - home.x0 + LONG.before;
    for (const [bodies, color, roughness] of [
      [[put(roundBlock(1.16, 1.06, 0.52, 0.2, 8), 0, 0.55, 0)], TAPE, 0.42],
      [[put(roundBlock(1.22, 0.3, 0.56, 0.12, 6), 0, 0.17, 0), put(roundBlock(0.34, 0.86, 0.565, 0.13, 6), 0.46, 0.5, 0), ring(0.262), ring(-0.262), put(roundBlock(0.12, 0.1, 0.3, 0.03), -0.6, 0.06, 0), put(roundBlock(0.3, 0.09, 0.2, 0.04), -0.18, 1.09, 0)], '#1e2a27', 0.8],
    ] as const) add(joined(bodies), { color, roughness }, middle, 0).scale.setScalar(size);
  }

  /** Of the short tapes. They stay when no tape is shown. */
  get materials(): THREE.Material[] { return Object.values(this.paper ?? {}); }

  dispose(): void {
    this.greet(null); this.lay([]);
    this.materials.forEach(m => m.dispose());
    this.prints.forEach(p => p.texture.dispose());
  }

  /** The corners of the box around the long tape, in metres. */
  get corners(): THREE.Vector3[] {
    const { min, max } = new THREE.Box3().setFromObject(this.long);
    return this.front ? [min.x, max.x].flatMap(x => [min.y, max.y].flatMap(y => [min.z, max.z].map(z => new THREE.Vector3(x, y, z)))) : [];
  }

  private texture(length: number, width: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(this.widest, Math.round(length * SHARP)); canvas.height = Math.round((width * canvas.width) / length);
    print(canvas, length);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 16;
    this.prints.push({ texture, length });
    return texture;
  }

  private forget(texture: THREE.Texture | null): void {
    texture?.dispose();
    this.prints = this.prints.filter(p => p.texture !== texture);
  }
}

function shadowed(mesh: THREE.Mesh): THREE.Mesh { mesh.castShadow = mesh.receiveShadow = true; return mesh; }
function clear(group: THREE.Group): void { for (const mesh of [...group.children] as THREE.Mesh[]) { group.remove(mesh); mesh.geometry.dispose(); } }
