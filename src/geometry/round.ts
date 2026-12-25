// Round and soft bodies: cushions, bedding, leaves, pipes, turned things. All of them have texture coordinates in metres, so that
// patterns keep their real size. The straight bodies are in bodies.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Point = readonly [number, number, number];

/** One unit of a pattern is one metre. `turned`: the pattern runs the other way. */
export function inMetres(g: THREE.BufferGeometry, turned = false): THREE.BufferGeometry {
  const at = g.attributes.position!, n = g.attributes.normal!, uv = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    const [u, v] = ny >= nx && ny >= nz ? [at.getX(i), at.getZ(i)] : nx >= nz ? [at.getZ(i), at.getY(i)] : [at.getX(i), at.getY(i)];
    uv[i * 2] = turned ? v : u; uv[i * 2 + 1] = turned ? u : v;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
/** The pattern lies on the whole body as it is seen from the front or from above, so that narrow sides do not show a piece of it of
 *  their own. */
export function seenFrom(g: THREE.BufferGeometry, side: 'front' | 'above'): THREE.BufferGeometry {
  const at = g.attributes.position!, uv = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) uv.set([at.getX(i), side === 'front' ? at.getY(i) : at.getZ(i)], i * 2);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export const block = (w: number, h: number, d: number, turned = false): THREE.BufferGeometry => inMetres(new THREE.BoxGeometry(w, h, d), turned);
export const rod = (above: number, below: number, h: number, sides = 28): THREE.BufferGeometry => new THREE.CylinderGeometry(above, below, h, sides);
/** Turned like on a potter's wheel: the outline as points of radius and height. */
export const turnedBody = (outline: readonly (readonly [number, number])[], sides = 40): THREE.BufferGeometry => new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), sides);
export const pipe = (points: readonly Point[], radius: number, steps = 24, closed = false): THREE.BufferGeometry =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed), steps, radius, 10, closed);

/** Six grids around a box whose edges are round. `steps`: rows on a quarter of an edge. `spot`: points of two grids that lie on each
 *  other have the same number. */
function roundGrid(w: number, h: number, d: number, radius: number, steps: number, turned = false): { g: THREE.BufferGeometry; spot: number[] } {
  const n = 2 * steps + 1, r = Math.min(radius, w / 2.01, h / 2.01, d / 2.01), g = new THREE.BoxGeometry(1, 1, 1, n, n, n), half = [w / 2 - r, h / 2 - r, d / 2 - r] as const;
  const at = g.attributes.position!, out = g.attributes.normal!, uv = g.attributes.uv!, way = new THREE.Vector3(), each = at.count / 6, spot: number[] = [];
  for (let i = 0; i < at.count; i++) {
    const p = [at.getX(i), at.getY(i), at.getZ(i)] as const, side = p.map(Math.sign) as [number, number, number], [x, y, z] = p.map(v => Math.round((v + 0.5) * n)) as [number, number, number];
    spot.push((x * (n + 1) + y) * (n + 1) + z);
    way.set(...(p.map((v, k) => v - (side[k]! * 0.5) / n) as [number, number, number])).normalize();
    out.setXYZ(i, way.x, way.y, way.z);
    const [a, b, c] = [side[0] * half[0] + way.x * r, side[1] * half[1] + way.y * r, side[2] * half[2] + way.z * r];
    at.setXYZ(i, a, b, c);
    // the first two grids are left and right, then above and below, then front and back
    const [u, v] = i < 2 * each ? [c, b] : i < 4 * each ? [a, c] : [a, b];
    uv.setXY(i, turned ? v : u, turned ? u : v);
  }
  g.clearGroups();
  return { g, spot };
}
export const roundBlock = (w: number, h: number, d: number, radius = 0.02, steps = 2, turned = false): THREE.BufferGeometry => roundGrid(w, h, d, radius, steps, turned).g;

/** A soft cushion: a rounded box with swollen faces. It stays inside of w, h and d. */
export function cushion(w: number, h: number, d: number, radius = 0.05, swell = 0.03, steps = 4): THREE.BufferGeometry {
  const by = [swell * 0.35, swell, swell * 0.35] as const, inner = [w / 2 - by[0], h / 2 - by[1], d / 2 - by[2]] as const, flat = (v: number, most: number) => 1 - Math.min(1, Math.abs(v) / most) ** 3;
  const { g, spot } = roundGrid(2 * inner[0], 2 * inner[1], 2 * inner[2], Math.min(radius, w / 2.2, h / 2.2, d / 2.2), steps), at = g.attributes.position!;
  for (let i = 0; i < at.count; i++) {
    const p = [at.getX(i), at.getY(i), at.getZ(i)] as const, f = p.map((v, k) => flat(v, inner[k]!));
    at.setXYZ(i, ...p.map((v, k) => v + Math.sign(v) * by[k]! * f[(k + 1) % 3]! * f[(k + 2) % 3]! * Math.min(1, Math.abs(v) / inner[k]!)) as [number, number, number]);
  }
  g.computeVertexNormals();
  // the same light on both sides of the seam between two grids
  const out = g.attributes.normal!, sums = new Map<number, THREE.Vector3>(), one = new THREE.Vector3();
  spot.forEach((s, i) => { const sum = sums.get(s) ?? new THREE.Vector3(); sums.set(s, sum.add(one.fromBufferAttribute(out, i))); });
  spot.forEach((s, i) => { one.copy(sums.get(s)!).normalize(); out.setXYZ(i, one.x, one.y, one.z); });
  return g;
}

/** Rows that lie close together at both ends of a length, where a cover bends down. */
const rowsOf = (length: number, near: readonly number[], between: number): number[] => {
  const inside = near.at(-1)!, half = near.map(v => v - length / 2);
  return [...half, ...Array.from({ length: between }, (_, i) => -length / 2 + inside + ((length - 2 * inside) * (i + 1)) / (between + 1)), ...half.map(v => -v).reverse()];
};
/** A cover with soft folds: its top is at the height h, its edges are round and reach down to 0. */
export function cover(w: number, h: number, d: number, seed = 1, folds = 0.014): THREE.BufferGeometry {
  const edge = 0.07, near = [0, 0.008, 0.024, 0.045, edge], across = rowsOf(w, near, 18), along = rowsOf(d, near, 18);
  const g = new THREE.PlaneGeometry(w, d, across.length - 1, along.length - 1).rotateX(-Math.PI / 2), at = g.attributes.position!;
  for (let i = 0; i < at.count; i++) {
    const x = across[i % across.length]!, z = along[Math.floor(i / across.length)]!, inside = Math.max(0, Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)));
    const drop = inside < edge ? 1 - Math.sqrt(Math.max(0, 1 - (1 - inside / edge) ** 2)) : 0;
    const fold = Math.sin(x * 9 + seed + Math.sin(z * 5 + seed) * 1.4) * 0.5 + Math.sin(z * 13 + x * 4 + seed * 2) * 0.35 + Math.sin((x + z) * 21 + seed) * 0.15;
    at.setXYZ(i, x, (h - folds) * (1 - drop) + fold * folds * Math.min(1, inside / 0.12), z);
  }
  g.computeVertexNormals();
  return inMetres(g);
}

/** One leaf: a bent, pointed blade along +z. */
export function leaf(length: number, width: number, bend = 0.35, steps = 6): THREE.BufferGeometry {
  const position: number[] = [], index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, half = (width * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.06)) ** 0.8) / 2, y = -bend * length * t * t, a = i * 3;
    position.push(-half, y + half * 0.7, length * t, 0, y, length * t, half, y + half * 0.7, length * t);
    if (i < steps) index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index); g.computeVertexNormals();
  return inMetres(g);
}

/** Moves a body, after turning it around x, y and z (radians). */
export function put(g: THREE.BufferGeometry, x: number, y: number, z: number, turn: Point = [0, 0, 0]): THREE.BufferGeometry {
  if (turn.some(a => a)) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn, 'YXZ')));
  return g.translate(x, y, z);
}

/** All bodies as one geometry. The single ones are given back. */
export function joined(list: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (list.length === 1) return list[0]!;
  const same = list.every(g => g.index) ? list : list.map(g => { if (!g.index) return g; const loose = g.toNonIndexed(); g.dispose(); return loose; });
  const all = mergeGeometries([...same]);
  same.forEach(g => g.dispose());
  return all;
}

/** Numbers between 0 and 1 that look like thrown dice, but are the same ones every time. */
export function dice(seed: number): () => number {
  let t = seed >>> 0;
  return () => { t += 0x6d2b79f5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
