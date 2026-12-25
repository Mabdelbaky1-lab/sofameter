// Flat lines and sheets that mark something on a floor or on a wall. They lie at height 0 and are seen from above.
import * as THREE from 'three';
import type { Vec2, WallFace } from '../plan/home.ts';

/** Triangles that all look up, whichever way around their corners were given. */
function flat(points: readonly Vec2[], triangles: readonly (readonly number[])[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), index = triangles.flatMap(([a, b, c]) => {
    const [ax, az] = points[a!]!, [bx, bz] = points[b!]!, [cx, cz] = points[c!]!;
    return (bz - az) * (cx - ax) > (bx - ax) * (cz - az) ? [a!, b!, c!] : [a!, c!, b!];
  });
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(([x, z]) => [x, 0, z]), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(points.flatMap(() => [0, 1, 0]), 3));
  return g.setIndex(index);
}

/** The corners of a closed edge, moved inwards. */
function inwards(points: readonly Vec2[], by: number): Vec2[] {
  const last = points.length - 1, turn = Math.sign(points.reduce((sum, [x, z], i) => { const [nx, nz] = points[i === last ? 0 : i + 1]!; return sum + x * nz - nx * z; }, 0));
  const side = (a: Vec2, b: Vec2): Vec2 => { const length = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(-(b[1] - a[1]) / length) * turn, ((b[0] - a[0]) / length) * turn]; };
  return points.map((p, i) => {
    const [ax, az] = side(points[i ? i - 1 : last]!, p), [bx, bz] = side(p, points[i === last ? 0 : i + 1]!), far = by / (1 + ax * bx + az * bz);
    return [p[0] + (ax + bx) * far, p[1] + (az + bz) * far];
  });
}

/** A line along the inside of a closed edge. */
export function band(points: readonly Vec2[], width: number): THREE.BufferGeometry {
  const n = points.length;
  return flat([...points, ...inwards(points, width)], points.flatMap((_, i) => { const next = (i + 1) % n; return [[i, next, n + next], [i, n + next, n + i]]; }));
}

/** Everything inside a closed edge, but for a line of this width. */
export function sheet(points: readonly Vec2[], line: number): THREE.BufferGeometry {
  const inner = line ? inwards(points, line) : points;
  return flat(inner, THREE.ShapeUtils.triangulateShape(inner.map(([x, z]) => new THREE.Vector2(x, z)), []));
}

/** The directions between two that stand at a right angle. */
const STEPS = 32, between = ([ax, az]: Vec2, [bx, bz]: Vec2, length: number): Vec2[] => Array.from({ length: STEPS + 1 }, (_, i) => {
  const c = Math.cos((i / STEPS) * (Math.PI / 2)) * length, s = Math.sin((i / STEPS) * (Math.PI / 2)) * length;
  return [ax * c + bx * s, az * c + bz * s];
});

/** What a leaf sweeps over when it turns from one direction to another around 0, 0. */
export const fan = (radius: number, from: Vec2, to: Vec2): THREE.BufferGeometry =>
  flat([...between(from, to, radius), [0, 0]], Array.from({ length: STEPS }, (_, i) => [i, i + 1, STEPS + 1]));

/** The way of the outer end of that leaf, as a line. */
export function arc(radius: number, from: Vec2, to: Vec2, width: number): THREE.BufferGeometry {
  const n = STEPS + 1;
  return flat([...between(from, to, radius), ...between(from, to, radius - width)], Array.from({ length: STEPS }, (_, i) => [[i, i + 1, n + i + 1], [i, n + i + 1, n + i]]).flat());
}

const NARROW = 0.12;

/** The edges of what stands of a wall, in metres along it and above the floor. `heightAt`: how high it stands there now. */
export function outlineOf({ spans, openings }: Pick<WallFace, 'spans' | 'openings'>, heightAt: (s: number) => number): Vec2[][] {
  const through = openings.filter(o => o.z0 < 0.05), pieces: { s0: number; s1: number; low: number; high: number }[][] = [];
  for (const [from, to] of spans) {
    // a strip beside a door that is hardly wider than two lines belongs to the door
    const edges = [from, ...through.flatMap(o => [o.s0, o.s1]), to], beside = (s: number) => edges.find(e => e !== s && Math.abs(e - s) < NARROW) ?? s;
    const doors = through.map(o => ({ s0: Math.min(o.s0, beside(o.s0)), s1: Math.max(o.s1, beside(o.s1)), z1: o.z1 }));
    const cuts = [from, to, ...doors.flatMap(d => [d.s0, d.s1])].filter(s => s >= from && s <= to);
    // where the wall changes its height
    for (let s = from + 0.05; s < to; s += 0.05) if (heightAt(s) !== heightAt(s - 0.05)) {
      let [a, b] = [s - 0.05, s];
      while (b - a > 1e-4) { const middle = (a + b) / 2; if (heightAt(middle) === heightAt(a)) a = middle; else b = middle; }
      cuts.push(Math.round(b * 1000) / 1000);
    }
    const list = [...new Set(cuts)].sort((a, b) => a - b);
    let piece: (typeof pieces)[number] = [];
    for (let i = 1; i < list.length; i++) {
      const s0 = list[i - 1]!, s1 = list[i]!, middle = (s0 + s1) / 2, high = heightAt(middle), low = doors.find(d => d.s0 < middle && d.s1 > middle)?.z1 ?? 0;
      if (high - low < 0.01) { if (piece.length) pieces.push(piece); piece = []; continue; }
      piece.push({ s0, s1, low, high });
    }
    if (piece.length) pieces.push(piece);
  }
  return pieces.filter(list => list[list.length - 1]!.s1 - list[0]!.s0 > NARROW).map(list => {
    const around: Vec2[] = [...list.flatMap(({ s0, s1, low }): Vec2[] => [[s0, low], [s1, low]]), ...[...list].reverse().flatMap(({ s0, s1, high }): Vec2[] => [[s1, high], [s0, high]])];
    // only real corners
    const once = around.filter(([s, z], i) => { const [ps, pz] = around[(i || around.length) - 1]!; return s !== ps || z !== pz; });
    return once.filter(([s, z], i) => { const [ps, pz] = once[(i || once.length) - 1]!, [ns, nz] = once[(i + 1) % once.length]!; return !((s === ps && s === ns) || (z === pz && z === nz)); });
  });
}
