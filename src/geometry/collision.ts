// The world of the walker: a circle on a flat floor against rectangles that may be turned. No three.js in here,
// so that walking can be tested without a browser.
import type { Rect } from '../plan/types.ts';
import type { Door, Home } from '../plan/home.ts';
import { angleOf, doorLeaves, leafDirection } from './doors.ts';
import { SCREEN_HEIGHT, showerScreens } from './fixtures.ts';

export interface Collider {
  id: string;
  kind: 'wall' | 'rail' | 'barrier' | 'fixture' | 'door' | 'furniture';
  /** Centre: x and z of the scene, which are x and y of the plan. */
  cx: number;
  cz: number;
  /** Half the size along the rectangle's own axes. */
  hx: number;
  hz: number;
  /** Rotation around the vertical axis, as in three.js. */
  angle: number;
  /** Lower and upper edge. The walker steps over low things and passes below high ones. */
  y0: number;
  y1: number;
  /** The leaf of a door that is open or moving: it does not push a walker away whom it already touches. See yielding(). */
  loose?: boolean;
  /** Only things nearer than this are kept away, for a loose leaf that touches somebody. */
  reach?: number;
}

/** Things lower than this do not stop the walker (rugs, thresholds, shower trays). */
export const STEP_HEIGHT = 0.35;
export const HEAD_HEIGHT = 1.75;

const upright = (id: string, kind: Collider['kind'], r: Rect, y0: number, y1: number): Collider =>
  ({ id, kind, cx: (r[0] + r[2]) / 2, cz: (r[1] + r[3]) / 2, hx: (r[2] - r[0]) / 2, hz: (r[3] - r[1]) / 2, angle: 0, y0, y1 });

/** Everything that belongs to the building and never moves: walls, windows, railings, fixtures, the edge of the world. */
export function homeColliders(home: Home): Collider[] {
  const top = home.structure.height;
  return [
    ...home.structure.solids.map((r, i) => upright(`wall-${i + 1}`, 'wall', r, 0, top)),
    ...home.rooms.flatMap(room => room.rails.map(rail => upright(rail.id, 'rail', rail.rect, 0, rail.height))),
    ...home.landings.flatMap(l => l.barriers.map((r, i) => upright(`${l.id}-${i + 1}`, 'barrier', r, 0, top))),
    ...home.fixtures.map(f => upright(f.id, 'fixture', f.rect, 0, f.height)),
    ...home.fixtures.flatMap(f => showerScreens(home, f).map((r, i) => upright(`${f.id}-glass-${i + 1}`, 'fixture', r, 0, SCREEN_HEIGHT))),
  ];
}

/** The leaves or panels of a door, open by `open` (0 to 1). A passage without a door has none. */
export function doorColliders(door: Door, open: number): Collider[] {
  const base = { id: door.id, kind: 'door' as const, y0: 0, y1: door.height, loose: door.kind === 'swing' && open > 0 };
  if (door.kind === 'open') return [];
  if (door.kind === 'slide') {
    // the panel on the side of the hinge stays, the other slides in front of it
    const middle = (door.faceA + door.faceB) / 2, half = door.width / 4;
    const s = open < 0.5 ? (door.s0 + door.s1) / 2 : door.hinge === 's0' ? door.s0 + half : door.s1 - half, reach = open < 0.5 ? door.width / 2 : half + 0.03;
    return [door.axis === 'x' ? { ...base, cx: s, cz: middle, hx: reach, hz: 0.04, angle: 0 } : { ...base, cx: middle, cz: s, hx: 0.04, hz: reach, angle: 0 }];
  }
  return doorLeaves(door).map(leaf => {
    const d = leafDirection(leaf, open);
    return { ...base, cx: leaf.hinge[0] + (d[0] * leaf.width) / 2, cz: leaf.hinge[1] + (d[1] * leaf.width) / 2, hx: leaf.width / 2, hz: 0.03, angle: angleOf(d) };
  });
}

/** The box of a piece of furniture. Things on a wall start at the wall and reach forward. */
export function furnitureCollider(item: { id: string; position: [number, number, number]; rotationY: number; size: [number, number, number] }, onWall = false): Collider {
  const [w, h, d] = item.size, angle = (item.rotationY * Math.PI) / 180, ahead = onWall ? d / 2 : 0;
  return {
    id: item.id, kind: 'furniture', cx: item.position[0] + Math.sin(angle) * ahead, cz: item.position[2] + Math.cos(angle) * ahead,
    hx: w / 2, hz: d / 2, angle, y0: item.position[1], y1: item.position[1] + h,
  };
}

/** Rugs, thresholds and lamps on the ceiling stop nobody. */
export const stops = (c: Collider): boolean => c.y1 >= STEP_HEIGHT && c.y0 < HEAD_HEIGHT;

/** The distance from a point to a rectangle; 0 inside of it. */
export function distanceTo(x: number, z: number, c: Collider): number {
  const dx = x - c.cx, dz = z - c.cz, cs = Math.cos(c.angle), sn = Math.sin(c.angle);
  return Math.hypot(Math.max(0, Math.abs(dx * cs - dz * sn) - c.hx), Math.max(0, Math.abs(dx * sn + dz * cs) - c.hz));
}

/** An open leaf that touches the walker: they may stay so near, move along it and away from it, but not come nearer. */
export const yielding = (x: number, z: number, r: number, colliders: readonly Collider[]): Collider[] =>
  colliders.map(c => { if (!c.loose) return c; const reach = distanceTo(x, z, c); return reach < r ? { ...c, reach } : c; });

/** The shortest way out of a rectangle for a circle, or null when they do not touch. */
function push(x: number, z: number, radius: number, c: Collider): [number, number] | null {
  const r = c.reach === undefined ? radius : Math.min(radius, c.reach);
  const dx = x - c.cx, dz = z - c.cz;
  const far = r + c.hx + c.hz;
  if (Math.abs(dx) > far || Math.abs(dz) > far) return null;
  const cs = Math.cos(c.angle), sn = Math.sin(c.angle);
  const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
  const ex = lx - Math.max(-c.hx, Math.min(c.hx, lx)), ez = lz - Math.max(-c.hz, Math.min(c.hz, lz));
  const distance = Math.hypot(ex, ez);
  if (distance >= r - 1e-9) return null;
  let px = 0, pz = 0;
  if (distance > 1e-6) { px = (ex / distance) * (r - distance); pz = (ez / distance) * (r - distance); }
  else {
    // the centre is inside the rectangle: leave through the nearest side
    const ox = c.hx - Math.abs(lx), oz = c.hz - Math.abs(lz);
    if (ox < oz) px = (lx >= 0 ? 1 : -1) * (ox + r); else pz = (lz >= 0 ? 1 : -1) * (oz + r);
  }
  return [px * cs + pz * sn, -px * sn + pz * cs];
}

/** Moves a circle out of everything it touches. Returns the ids of the things it touched. */
export function resolveCircle(pos: { x: number; z: number }, r: number, colliders: readonly Collider[]): string[] {
  const touched: string[] = [];
  for (let round = 0; round < 4; round++) {
    let any = false;
    for (const c of colliders) {
      if (!stops(c)) continue;
      const out = push(pos.x, pos.z, r, c);
      if (!out) continue;
      pos.x += out[0]; pos.z += out[1];
      if (!touched.includes(c.id)) touched.push(c.id);
      any = true;
    }
    if (!any) break;
  }
  return touched;
}

/** Does a circle here touch anything? */
export const blocked = (x: number, z: number, r: number, colliders: readonly Collider[]): boolean => colliders.some(c => stops(c) && push(x, z, r, c) !== null);

/** Does a circle touch a rectangle while it goes straight from one point to another? */
export function touches([ax, az]: readonly [number, number], [bx, bz]: readonly [number, number], r: number, c: Collider): boolean {
  // most things are far away: a circle around the rectangle is enough to know that
  const wide = bx - ax, deep = bz - az, along = Math.max(0, Math.min(1, ((c.cx - ax) * wide + (c.cz - az) * deep) / (wide * wide + deep * deep || 1)));
  if (Math.hypot(ax + wide * along - c.cx, az + deep * along - c.cz) > Math.hypot(c.hx, c.hz) + r) return false;
  if (distanceTo(ax, az, c) < r || distanceTo(bx, bz, c) < r) return true;
  const cs = Math.cos(c.angle), sn = Math.sin(c.angle), own = (x: number, z: number): [number, number] => [(x - c.cx) * cs - (z - c.cz) * sn, (x - c.cx) * sn + (z - c.cz) * cs];
  const [px, pz] = own(ax, az), [qx, qz] = own(bx, bz), dx = qx - px, dz = qz - pz;
  // through the rectangle: between the two sides across x and the two across z at the same time
  const across = (p: number, d: number, half: number): [number, number] => (Math.abs(d) < 1e-12 ? (Math.abs(p) < half ? [0, 1] : [2, 2]) : [(-half - p) / d, (half - p) / d].sort((m, n) => m - n) as [number, number]);
  const [x0, x1] = across(px, dx, c.hx), [z0, z1] = across(pz, dz, c.hz);
  if (Math.max(x0, z0, 0) < Math.min(x1, z1, 1)) return true;
  // past one of its corners
  const length = dx * dx + dz * dz || 1;
  return [[c.hx, c.hz], [c.hx, -c.hz], [-c.hx, c.hz], [-c.hx, -c.hz]].some(([x, z]) => { const t = Math.max(0, Math.min(1, ((x - px) * dx + (z - pz) * dz) / length)); return Math.hypot(px + dx * t - x, pz + dz * t - z) < r; });
}

/** Do two rectangles overlap on the plan? A negative margin makes the first one smaller. */
export function rectsOverlap(a: Collider, b: Collider, margin = 0): boolean {
  const corners = (c: Collider, m: number): [number, number][] => {
    const cs = Math.cos(c.angle), sn = Math.sin(c.angle), hx = Math.max(0, c.hx + m), hz = Math.max(0, c.hz + m);
    return [[hx, hz], [hx, -hz], [-hx, -hz], [-hx, hz]].map(([x, z]) => [c.cx + x * cs + z * sn, c.cz - x * sn + z * cs]);
  };
  const p = corners(a, margin), q = corners(b, 0);
  for (const { angle } of [a, b]) {
    for (const [ax, az] of [[Math.cos(angle), -Math.sin(angle)], [Math.sin(angle), Math.cos(angle)]]) {
      const pa = p.map(v => v[0] * ax + v[1] * az), qa = q.map(v => v[0] * ax + v[1] * az);
      if (Math.max(...pa) <= Math.min(...qa) + 1e-6 || Math.max(...qa) <= Math.min(...pa) + 1e-6) return false;
    }
  }
  return true;
}
