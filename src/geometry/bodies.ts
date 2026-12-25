// Simple bodies (boxes, soft boxes, cylinders, balls) as three.js geometry, with patterns at their real size.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** One simple body. x to the right, y up, z to the front; the point is the middle of the body. */
export interface Body {
  type: 'box' | 'soft' | 'cyl' | 'ball';
  x: number; y: number; z: number;
  w: number; h: number; d: number;
  /** "soft": radius of the edges. "cyl": upper radius as a share of the lower one. */
  r?: number;
  /** Radians around x, y and z. */
  turn?: [number, number, number];
}

export const box = (x: number, y: number, z: number, w: number, h: number, d: number): Body => ({ type: 'box', x, y, z, w, h, d });
export const cyl = (x: number, y: number, z: number, radius: number, h: number, r = 1, turn?: Body['turn']): Body => ({ type: 'cyl', x, y, z, w: radius * 2, h, d: radius * 2, r, turn });
export const soft = (x: number, y: number, z: number, w: number, h: number, d: number, r: number): Body => ({ type: 'soft', x, y, z, w, h, d, r });

function single(p: Body): THREE.BufferGeometry {
  let g: THREE.BufferGeometry;
  if (p.type === 'box') g = new THREE.BoxGeometry(p.w, p.h, p.d);
  else if (p.type === 'soft') g = new RoundedBoxGeometry(p.w, p.h, p.d, 2, Math.min(p.r ?? 0.05, p.w / 2.01, p.h / 2.01, p.d / 2.01));
  else if (p.type === 'cyl') g = new THREE.CylinderGeometry((p.w / 2) * (p.r ?? 1), p.w / 2, p.h, p.w > 0.12 ? 32 : 10);
  else { g = new THREE.SphereGeometry(0.5, 12, 8); g.scale(p.w, p.h, p.d); }
  if (p.type !== 'ball') metricUv(g, p);
  if (p.turn) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(p.turn[0], p.turn[1], p.turn[2], 'YXZ')));
  g.translate(p.x, p.y, p.z);
  if (!g.index) return g;
  const loose = g.toNonIndexed();
  g.dispose();
  return loose;
}

/** One unit of a pattern is one metre. Wood grain runs along the longer side. */
function metricUv(g: THREE.BufferGeometry, p: Body): void {
  const at = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i), nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    if (ny >= nx && ny >= nz) { if (p.w >= p.d) uv.setXY(i, z, x); else uv.setXY(i, x, z); }
    else if (p.type === 'cyl') uv.setXY(i, uv.getX(i) * Math.PI * p.w, y);
    else { const across = nx > nz ? z : x, wide = nx > nz ? p.d : p.w; if (p.h >= wide * 0.6) uv.setXY(i, across, y); else uv.setXY(i, y, across); }
  }
}

/** All bodies as one geometry. */
export function bodies(list: readonly Body[]): THREE.BufferGeometry {
  const pieces = list.map(single);
  if (pieces.length === 1) return pieces[0];
  const all = mergeGeometries(pieces);
  pieces.forEach(g => g.dispose());
  return all;
}

/** Collects flat four-cornered pieces, for walls and floors. Corners run counter-clockwise when seen from the front. */
export class Quads {
  private position: number[] = [];
  private normal: number[] = [];
  private uv: number[] = [];
  get empty(): boolean { return this.position.length === 0; }

  add(corners: [THREE.Vector3Tuple, THREE.Vector3Tuple, THREE.Vector3Tuple, THREE.Vector3Tuple], normal: THREE.Vector3Tuple, uv: [number, number][]): void {
    for (const i of [0, 1, 2, 0, 2, 3]) { this.position.push(...corners[i]); this.normal.push(...normal); this.uv.push(...uv[i]); }
  }

  /** An upright piece above the line from a to b on the plan, seen from the side `n` points to. */
  wall(a: readonly number[], b: readonly number[], y0: number, y1: number, n: readonly number[], u0 = 0): void {
    // seen from the front, the first corner has to be on the left
    const leftFirst = (b[0] - a[0]) * n[1] - (b[1] - a[1]) * n[0] > 0;
    const [p, q] = leftFirst ? [a, b] : [b, a], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    this.add([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [n[0], 0, n[1]],
      leftFirst ? [[u0, y0], [u0 + length, y0], [u0 + length, y1], [u0, y1]] : [[u0 + length, y0], [u0, y0], [u0, y1], [u0 + length, y1]]);
  }

  /** A level piece, seen from above. */
  level([x0, z0, x1, z1]: readonly number[], y: number): void {
    this.add([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]);
  }

  /** The four sides of an upright box. */
  sides([x0, z0, x1, z1]: readonly number[], y0: number, y1: number): void {
    this.wall([x0, z0], [x1, z0], y0, y1, [0, -1]); this.wall([x0, z1], [x1, z1], y0, y1, [0, 1]);
    this.wall([x0, z0], [x0, z1], y0, y1, [-1, 0]); this.wall([x1, z0], [x1, z1], y0, y1, [1, 0]);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}
