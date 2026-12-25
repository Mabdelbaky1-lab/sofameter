// The 3D body of a home: floors, ceilings, walls with their openings, doors, windows, railings and fixtures.
// It is built from a derived home and nothing else, so a changed plan simply gets a new shell. The meshes carry the
// names of their surfaces (see surfaces.ts); the scene gives them their materials.
import * as THREE from 'three';
import type { Door, Fixture, Home, Room, Vec2, WallFace, Window } from '../plan/home.ts';
import type { Rect } from '../plan/types.ts';
import { bodies, Quads, type Body } from './bodies.ts';
import { DOOR_FRAME, angleOf, doorLeaves, leafDirection } from './doors.ts';
import { SCREEN_HEIGHT, fixtureFrame, showerScreens } from './fixtures.ts';
import { hasSkirting, surfacesOf, type Surface } from './surfaces.ts';

/** What a mouse click finds on a mesh of the building. `fixed` = a small part with its own material, such as a tap. */
export interface SurfaceMeta extends Surface { kind: 'surface'; fixed?: string }

export interface DoorRig { door: Door; open: number; target: number; show: (open: number) => void }

export interface Shell {
  home: Home;
  group: THREE.Group;
  /** All meshes of a surface. A door frame or a wall can have several. */
  surfaces: Map<string, THREE.Mesh[]>;
  meshes: THREE.Mesh[];
  floors: THREE.Mesh[];
  walls: THREE.Mesh[];
  ceilings: THREE.Group;
  /** The pieces of wall above doors and windows; hidden in the view from above so that openings can be seen. */
  lintels: THREE.Group;
  /** Arcs of the doors and lines of the windows, only for the view from above. */
  marks: THREE.LineSegments;
  /** Never seen, only throws the shadow of the building. Both sides of every wall count and the roof stands higher than
   *  the ceilings; otherwise the sun shines in as thin bright lines along ceilings and corners. */
  hull: { group: THREE.Group; walls: THREE.Mesh; lintels: THREE.Mesh; roof: THREE.Mesh };
  doors: Map<string, DoorRig>;
  dispose: () => void;
}

/** Level of the ground around the home. */
export const GROUND = -0.12;
/** The painted face of a wall stands this far in front of the wall's body. */
const SKIN = 0.004;
const blank = new THREE.MeshStandardMaterial({ color: '#cfcac0' });
const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
const caster = (): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BufferGeometry(), unseen); m.castShadow = true; return m; };

const box = (x: number, y: number, z: number, w: number, h: number, d: number): Body => ({ type: 'box', x, y, z, w, h, d });
const cyl = (x: number, y: number, z: number, radius: number, h: number, r = 1, turn?: Body['turn']): Body => ({ type: 'cyl', x, y, z, w: radius * 2, h, d: radius * 2, r, turn });
const soft = (x: number, y: number, z: number, w: number, h: number, d: number, r: number): Body => ({ type: 'soft', x, y, z, w, h, d, r });

/** `cut`: build everything only up to this height, so that all rooms can be seen from outside. */
export function buildShell(home: Home, cut = Infinity): Shell {
  const known = surfacesOf(home), group = new THREE.Group();
  const shell: Shell = {
    home, group, surfaces: new Map(), meshes: [], floors: [], walls: [], ceilings: new THREE.Group(), lintels: new THREE.Group(),
    marks: new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#7c8794' })), doors: new Map(),
    hull: { group: new THREE.Group(), walls: caster(), lintels: caster(), roof: caster() },
    dispose: () => {
      group.removeFromParent(); shell.hull.group.removeFromParent();
      [shell.hull.walls, shell.hull.lintels, shell.hull.roof].forEach(m => m.geometry.dispose());
      shell.meshes.forEach(m => m.geometry.dispose());
      shell.marks.geometry.dispose(); (shell.marks.material as THREE.Material).dispose();
    },
  };
  group.add(shell.ceilings, shell.lintels, shell.marks);
  shell.hull.group.add(shell.hull.walls, shell.hull.lintels, shell.hull.roof);

  /** Adds a mesh under the name of a surface. */
  const mesh = (id: string, geometry: THREE.BufferGeometry, parent: THREE.Object3D = group, more: { fixed?: string; cast?: boolean } = {}): THREE.Mesh => {
    const surface = known.get(id);
    if (!surface) throw new Error(`No surface called ${id}`);
    const m = new THREE.Mesh(geometry, blank);
    m.userData = { ...surface, kind: 'surface', ...(more.fixed ? { fixed: more.fixed } : {}) } satisfies SurfaceMeta;
    m.castShadow = more.cast ?? true; m.receiveShadow = true;
    parent.add(m); shell.meshes.push(m);
    if (!more.fixed) shell.surfaces.set(id, [...(shell.surfaces.get(id) ?? []), m]);
    return m;
  };

  for (const room of home.rooms) {
    shell.floors.push(mesh(`${room.id}.floor`, floorOf(room, home), group, { cast: room.outdoor }));
    if (room.ceiling !== null && cut === Infinity) mesh(`${room.id}.ceiling`, ceilingOf(room, home), shell.ceilings);
    for (const face of room.walls) shell.walls.push(mesh(face.id, wallOf(face, Math.min(face.height, cut)), group, { cast: false }));
    if (hasSkirting(room)) { const g = skirtingOf(room); if (g) mesh(`${room.id}.skirting`, g, group, { cast: false }); }
    const rails = room.rails.filter(r => r.visible);
    if (rails.length) mesh(`${room.id}.rail`, bodies(rails.map(r => onPlan(r.rect, GROUND, Math.min(r.height, cut)))));
  }

  // the body of the walls: outside faces, the inner sides of openings, and the top
  const { rings } = home.structure, height = Math.min(home.structure.height, cut);
  const blocks = home.structure.blocks.filter(b => b.kind === 'sill' || b.z0 < height).map(b => ({ ...b, z1: Math.min(b.z1, height) }));
  const sides = new Quads(), tops: THREE.Shape[] = [];
  for (const ring of rings) {
    outline(sides, ring.exterior, false, GROUND, height);
    ring.holes.forEach(h => outline(sides, h, true, GROUND, height));
    tops.push(shapeOf(ring.exterior, ring.holes));
  }
  if (!sides.empty) { mesh('building.outside', sides.geometry(), group, { cast: false }); mesh('building.top', flat(tops, height), group, { cast: false }); }
  const lintels = blocks.filter(b => b.kind === 'lintel'), sills = blocks.filter(b => b.kind === 'sill');
  const fence = home.structure.yard, fenceTop = Math.min(home.structure.yardHeight, height);
  if (fence.length) {
    const side = new Quads(), top = new Quads();
    for (const r of fence) { side.sides(r, GROUND, fenceTop); top.level(r, fenceTop); }
    mesh('building.outside', side.geometry(), group, { cast: true }); mesh('building.top', top.geometry(), group, { cast: false });
  }
  if (lintels.length) {
    const side = new Quads(), top = new Quads();
    for (const b of lintels) { side.sides(b.rect, b.z0, b.z1); underside(side, b.rect, b.z0); top.level(b.rect, b.z1); }
    mesh('building.outside', side.geometry(), shell.lintels, { cast: false }); mesh('building.top', top.geometry(), shell.lintels, { cast: false });
  }
  if (sills.length) {
    const q = new Quads();
    for (const b of sills) { q.sides(b.rect, GROUND, b.z1); q.level(b.rect, b.z1); }
    mesh('building.outside', q.geometry(), group, { cast: false });
  }
  const { hull } = shell, corners = ([x0, y0, x1, y1]: Rect): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const solid = (parts: { ring: readonly Vec2[]; holes?: readonly (readonly Vec2[])[]; z0: number; z1: number }[]): THREE.BufferGeometry => {
    const q = new Quads();
    for (const p of parts) { outline(q, p.ring, false, p.z0, p.z1); p.holes?.forEach(h => outline(q, h, true, p.z0, p.z1)); }
    return parts.length ? join(q.geometry(), ...parts.map(p => flat([shapeOf(p.ring, p.holes)], p.z1).toNonIndexed())) : new THREE.BufferGeometry();
  };
  hull.walls.geometry = solid([...rings.map(r => ({ ring: r.exterior, holes: r.holes, z0: GROUND, z1: height })), ...sills.map(b => ({ ring: corners(b.rect), z0: GROUND, z1: b.z1 }))]);
  hull.lintels.geometry = solid(lintels.map(b => ({ ring: corners(b.rect), z0: b.z0, z1: b.z1 })));
  hull.roof.geometry = solid([...rings.map(r => r.exterior), ...lintels.map(b => corners(b.rect)), ...home.rooms.filter(r => !r.outdoor).map(r => r.polygon)].map(ring => ({ ring, z0: height, z1: height + 0.4 })));
  hull.roof.visible = false;
  if (home.landings.length) mesh('building.step', bodies(home.landings.map(l => onPlan(l.rect, GROUND, -0.02))));

  const arcs: number[] = [];
  for (const door of home.doors) if (door.kind !== 'open') shell.doors.set(door.id, buildDoor(door, mesh, group, arcs, height));
  for (const w of home.windows) if (w.sill < height) buildWindow(w, mesh, group, arcs, height);
  shell.marks.geometry.setAttribute('position', new THREE.Float32BufferAttribute(arcs, 3));
  shell.marks.visible = false;
  for (const f of home.fixtures) buildFixture(f, home, mesh, group, height);
  return shell;
}

type MakeMesh = (id: string, geometry: THREE.BufferGeometry, parent?: THREE.Object3D, more?: { fixed?: string; cast?: boolean }) => THREE.Mesh;

const onPlan = ([x0, y0, x1, y1]: Rect, low: number, high: number): Body => box((x0 + x1) / 2, (low + high) / 2, (y0 + y1) / 2, x1 - x0, high - low, y1 - y0);
/** The plan as three.js wants it: y upwards on the sheet. */
const shapeOf = (corners: readonly Vec2[], holes: readonly (readonly Vec2[])[] = []): THREE.Shape => {
  const line = (points: readonly Vec2[]) => points.map(([x, y]) => new THREE.Vector2(x, -y)), shape = new THREE.Shape(line(corners));
  shape.holes.push(...holes.map(h => new THREE.Path(line(h))));
  return shape;
};

/** Level shapes at one height, seen from above. Patterns run in metres. */
function flat(shapes: THREE.Shape[], y: number): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(shapes);
  g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
  return g;
}

function underside(q: Quads, [x0, z0, x1, z1]: Rect, y: number): void {
  q.add([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, -1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
}

/** The sides of a wall body along one closed line. The walls lie inside of it, or around it when it is a hole. */
function outline(q: Quads, ring: readonly Vec2[], hole: boolean, y0: number, y1: number): void {
  const area = ring.reduce((sum, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return sum + x * v - u * y; }, 0);
  const s = area > 0 !== hole ? 1 : -1;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length > 1e-6) q.wall(a, b, y0, y1, [(s * (b[1] - a[1])) / length, (-s * (b[0] - a[0])) / length]);
  });
}

/** A floor with the strips under its doors. Balconies and terraces are slabs. */
function floorOf(room: Room, home: Home): THREE.BufferGeometry {
  const strips = home.structure.blocks.filter(b => {
    if (b.kind !== 'threshold') return false;
    const [a, c] = home.doorsById.get(b.id.split('.')[0])?.rooms ?? [null, null];
    const inside = [a, c].filter((r): r is string => r !== null && !home.roomsById.get(r)?.outdoor);
    return (inside[0] ?? a ?? c) === room.id;
  });
  const q = new Quads();
  for (const s of strips) { q.level(s.rect, s.z1); q.sides(s.rect, GROUND, s.z1); }
  if (room.outdoor) outline(q, room.polygon, false, GROUND, room.floorLevel);
  const top = flat([shapeOf(room.polygon)], room.floorLevel).toNonIndexed();
  return q.empty ? top : join(top, q.geometry());
}

function join(...parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
    g.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap(p => Array.from(p.attributes[name].array)), size));
  }
  parts.forEach(p => p.dispose());
  return g;
}

/** A ceiling, and the step where an open room next to it has a lower one. */
function ceilingOf(room: Room, home: Home): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(new THREE.Shape(room.polygon.map(([x, y]) => new THREE.Vector2(x, y))));
  g.rotateX(Math.PI / 2); g.translate(0, room.ceiling!, 0);
  const steps = new Quads();
  for (const other of home.rooms) {
    if (other === room || other.ceiling === null || other.ceiling >= room.ceiling!) continue;
    room.polygon.forEach((a, i) => {
      const b = room.polygon[(i + 1) % room.polygon.length], k = a[0] === b[0] ? 0 : 1, along = 1 - k;
      other.polygon.forEach((c, j) => {
        const d = other.polygon[(j + 1) % other.polygon.length];
        if (c[k] !== a[k] || d[k] !== a[k] || Math.sign(d[along] - c[along]) === Math.sign(b[along] - a[along])) return;
        const lo = Math.max(Math.min(a[along], b[along]), Math.min(c[along], d[along])), hi = Math.min(Math.max(a[along], b[along]), Math.max(c[along], d[along]));
        if (hi - lo < 1e-6) return;
        // the room lies to the right of a side that runs clockwise on the drawing
        const inward: Vec2 = [-Math.sign(b[1] - a[1]), Math.sign(b[0] - a[0])];
        const p: Vec2 = k === 0 ? [a[0], lo] : [lo, a[1]], q: Vec2 = k === 0 ? [a[0], hi] : [hi, a[1]];
        steps.wall(p, q, other.ceiling!, room.ceiling!, inward);
      });
    });
  }
  return steps.empty ? g : join(g.toNonIndexed(), steps.geometry());
}

/** The painted face of a wall, cut into plain rectangles around its openings. */
function wallOf(face: WallFace, height: number): THREE.BufferGeometry {
  const q = new Quads(), ux = (face.b[0] - face.a[0]) / face.length, uy = (face.b[1] - face.a[1]) / face.length;
  const at = (s: number): Vec2 => [face.a[0] + ux * s + face.inward[0] * SKIN, face.a[1] + uy * s + face.inward[1] * SKIN];
  const sorted = (v: number[]) => [...new Set(v.map(x => Math.round(x * 1e4) / 1e4))].sort((a, b) => a - b);
  // the same cuts everywhere, so that no corner of one piece lies on the edge of another: that would show as thin bright lines
  const levels = sorted([0, height, ...face.openings.flatMap(o => [o.z0, o.z1]).filter(z => z > 0 && z < height)]);
  for (const [t0, t1] of face.spans) {
    const cuts = sorted([t0, t1, ...face.openings.flatMap(o => [o.s0, o.s1]).filter(s => s > t0 && s < t1)]);
    for (let i = 0; i + 1 < cuts.length; i++) for (let j = 0; j + 1 < levels.length; j++) {
      const s = (cuts[i] + cuts[i + 1]) / 2, z = (levels[j] + levels[j + 1]) / 2;
      if (face.openings.some(o => s > o.s0 && s < o.s1 && z > o.z0 && z < o.z1)) continue;
      q.wall(at(cuts[i]), at(cuts[i + 1]), levels[j], levels[j + 1], face.inward, cuts[i]);
    }
  }
  return q.geometry();
}

function skirtingOf(room: Room): THREE.BufferGeometry | null {
  const list: Body[] = [], high = 0.07, thick = 0.012;
  for (const face of room.walls) {
    const ux = (face.b[0] - face.a[0]) / face.length, uy = (face.b[1] - face.a[1]) / face.length;
    const gaps = face.openings.filter(o => o.z0 < high).map(o => [o.s0 - 0.055, o.s1 + 0.055]);
    for (const [t0, t1] of face.spans) {
      let from = t0;
      for (const [g0, g1] of [...gaps, [t1, t1]].sort((a, b) => a[0] - b[0])) {
        const to = Math.min(g0, t1);
        if (to - from > 0.01) {
          const s = (from + to) / 2, x = face.a[0] + ux * s + face.inward[0] * (thick / 2), z = face.a[1] + uy * s + face.inward[1] * (thick / 2);
          list.push(box(x, high / 2, z, ux ? to - from : thick, high, ux ? thick : to - from));
        }
        from = Math.max(from, g1);
      }
    }
  }
  return list.length ? bodies(list) : null;
}

/** A group in the middle of an opening: x along the wall, z across it. */
function inWall(o: { axis: 'x' | 'y'; s0: number; s1: number; faceA: number; faceB: number }, parent: THREE.Object3D): THREE.Group {
  const g = new THREE.Group(), s = (o.s0 + o.s1) / 2, a = (o.faceA + o.faceB) / 2;
  g.position.set(o.axis === 'x' ? s : a, 0, o.axis === 'x' ? a : s);
  g.rotation.y = o.axis === 'x' ? 0 : -Math.PI / 2;
  parent.add(g);
  return g;
}

function buildDoor(door: Door, mesh: MakeMesh, parent: THREE.Object3D, arcs: number[], top: number): DoorRig {
  const w = door.width, t = door.faceB - door.faceA, f = DOOR_FRAME, g = inWall(door, parent), markHeight = top + 0.05;
  // where the walls are cut low, the door is cut with them and has no upper frame
  const whole = door.height + 0.055 <= top, h = whole ? door.height : top, c = whole ? h + 0.055 : h;
  const casing = (z: number): Body[] => [
    box(-w / 2 - 0.0275, c / 2, z, 0.055, c, 0.014), box(w / 2 + 0.0275, c / 2, z, 0.055, c, 0.014), ...(whole ? [box(0, h + 0.0275, z, w, 0.055, 0.014)] : []),
  ];
  mesh(`${door.id}.frame`, bodies([
    box(-w / 2 + f / 2, h / 2, 0, f, h, t), box(w / 2 - f / 2, h / 2, 0, f, h, t), ...(whole ? [box(0, h - f / 2, 0, w - 2 * f, f, t)] : []),
    ...casing(t / 2 + 0.007), ...casing(-t / 2 - 0.007),
  ]), g);
  const rig: DoorRig = { door, open: 0, target: 0, show: () => {} };

  if (door.kind === 'slide') {
    // two glass panels; the first one slides in front of the second
    const half = w / 2 - f + 0.03, panels = [0, 1].map(k => {
      const panel = new THREE.Group(), post = 0.045, tall = h - f - 0.01;
      panel.position.set(k === 0 ? -w / 2 + f + half / 2 : w / 2 - f - half / 2, 0.005, k === 0 ? 0.026 : -0.026);
      g.add(panel);
      mesh(`${door.id}.frame`, bodies([box(-half / 2 + post / 2, tall / 2, 0, post, tall, 0.04), box(half / 2 - post / 2, tall / 2, 0, post, tall, 0.04), box(0, post / 2, 0, half - 2 * post, post, 0.04), box(0, tall - post / 2, 0, half - 2 * post, post, 0.04)]), panel);
      mesh(`${door.id}.glass`, bodies([box(0, tall / 2, 0, half - 2 * post, tall - 2 * post, 0.012)]), panel, { cast: false });
      return panel;
    });
    const from = panels[0].position.x, by = panels[1].position.x - from;
    rig.show = open => { panels[0].position.x = from + by * open; };
    return rig;
  }

  const leaves = doorLeaves(door).map(leaf => {
    const pivot = new THREE.Group(), thick = 0.04, tall = h - f - 0.012, angle = angleOf(leaf.along);
    // the closed leaf lies inside the wall, flush with the side it opens to
    const into = Math.sin(angle) * leaf.into[0] + Math.cos(angle) * leaf.into[1] > 0 ? 1 : -1;
    pivot.position.set(leaf.hinge[0], 0.006, leaf.hinge[1]);
    parent.add(pivot);
    mesh(`${door.id}.leaf`, bodies([box(leaf.width / 2, tall / 2, (-into * thick) / 2, leaf.width, tall, thick)]), pivot);
    if (h > 1.1) mesh(`${door.id}.leaf`, bodies([1, -1].flatMap(s => {
      const z = (-into * thick) / 2 + s * (thick / 2);
      return [cyl(leaf.width - 0.07, 1.02, z + s * 0.004, 0.025, 0.008, 1, [Math.PI / 2, 0, 0]), box(leaf.width - 0.07, 1.02, z + s * 0.022, 0.016, 0.016, 0.044), box(leaf.width - 0.125, 1.02, z + s * 0.045, 0.125, 0.018, 0.012)];
    })), pivot, { fixed: 'metal-brushed' });
    const step = 14;
    for (let i = 0; i < step; i++) for (const k of [i / step, (i + 1) / step]) { const d = leafDirection(leaf, k); arcs.push(leaf.hinge[0] + d[0] * leaf.width, markHeight, leaf.hinge[1] + d[1] * leaf.width); }
    return { pivot, leaf };
  });
  rig.show = open => leaves.forEach(({ pivot, leaf }) => { pivot.rotation.y = angleOf(leafDirection(leaf, open)); });
  rig.show(0);
  return rig;
}

function buildWindow(win: Window, mesh: MakeMesh, parent: THREE.Object3D, marks: number[], top: number): void {
  // on the drawing a window is three thin lines in the wall
  for (const a of [win.faceA + 0.01, (win.faceA + win.faceB) / 2, win.faceB - 0.01]) for (const s of [win.s0, win.s1]) marks.push(win.axis === 'x' ? s : a, top + 0.05, win.axis === 'x' ? a : s);
  const w = win.width, h = Math.min(win.head, top) - win.sill, y = win.sill, f = 0.05, d = 0.06, t = win.faceB - win.faceA, g = inWall(win, parent);
  const above = win.head <= top ? f : 0, glass = h - f - above;
  const panes = Math.max(1, Math.round(w / 0.9)), frame: Body[] = [
    box(-w / 2 + f / 2, y + h / 2, 0, f, h, d), box(w / 2 - f / 2, y + h / 2, 0, f, h, d), box(0, y + f / 2, 0, w - 2 * f, f, d),
  ];
  if (above) frame.push(box(0, y + h - f / 2, 0, w - 2 * f, f, d));
  if (glass < 0.02) { mesh(`${win.id}.frame`, bodies(frame), g); return; }
  for (let i = 1; i < panes; i++) frame.push(box(-w / 2 + (w / panes) * i, y + f + glass / 2, 0, 0.045, glass, d));
  if (y > 0.2) frame.push(box(0, y + 0.008, 0, w + 0.06, 0.022, t + 0.06));
  mesh(`${win.id}.frame`, bodies(frame), g);
  mesh(`${win.id}.glass`, bodies([box(0, y + f + glass / 2, 0, w - 2 * f, glass, 0.008)]), g, { cast: false });
}

function buildFixture(f: Fixture, home: Home, mesh: MakeMesh, parent: THREE.Object3D, top: number): void {
  const { back, width: w, depth: d, rotationY } = fixtureFrame(f), h = f.height, g = new THREE.Group();
  g.position.set(back[0], home.roomsById.get(f.room)?.floorLevel ?? 0, back[1]);
  g.rotation.y = THREE.MathUtils.degToRad(rotationY);
  parent.add(g);
  const add = (part: string, list: Body[], fixed?: string) => mesh(`${f.id}.${part}`, bodies(list), g, { fixed, cast: part !== 'glass' });
  const tap = (z: number, y: number): Body[] => [cyl(0, y + 0.1, z, 0.013, 0.2), box(0, y + 0.19, z + 0.07, 0.022, 0.018, 0.16), box(0.045, y + 0.03, z, 0.06, 0.014, 0.014)];
  switch (f.kind) {
    case 'toilet':
      add('body', [soft(0, 0.6, 0.085, Math.min(w, 0.4), 0.42, 0.17, 0.03), soft(0, h / 2, 0.17 + (d - 0.17) * 0.42, w * 0.62, h, (d - 0.17) * 0.84, 0.05), { ...cyl(0, h - 0.05, 0.17 + (d - 0.17) / 2, w * 0.46, 0.1, 1.04), d: d - 0.19 }, { ...cyl(0, h + 0.012, 0.17 + (d - 0.17) / 2, w * 0.47, 0.024), d: d - 0.18 }]);
      add('body', [cyl(0, 0.815, 0.085, 0.022, 0.012)], 'metal-brushed');
      break;
    case 'basin':
      add('body', [soft(0, h - 0.07, d / 2, w, 0.14, d, 0.03), cyl(0, (h - 0.14) / 2, d * 0.42, Math.min(0.11, w * 0.25), h - 0.14, 1.15)]);
      add('body', [{ ...cyl(0, h + 0.001, d * 0.56, w * 0.36, 0.004), d: d * 0.58 }], 'paint-warm-grey');
      add('body', tap(d * 0.14, h), 'metal-brushed');
      break;
    case 'bathtub': {
      const rim = 0.07, deep = h - 0.12;
      add('body', [box(0, h / 2, rim / 2, w, h, rim), box(0, h / 2, d - rim / 2, w, h, rim), box(-w / 2 + rim / 2, h / 2, d / 2, rim, h, d - 2 * rim), box(w / 2 - rim / 2, h / 2, d / 2, rim, h, d - 2 * rim), box(0, h - deep, d / 2, w - 2 * rim, 0.06, d - 2 * rim)]);
      add('body', tap(rim / 2, h), 'metal-brushed');
      break;
    }
    case 'shower':
      add('tray', [box(0, h / 2, d / 2, w, h, d)]);
      add('tray', [cyl(0, h + 0.002, d / 2, 0.05, 0.006), ...(top > 2.2 ? [cyl(0, 2.08, 0.26, 0.11, 0.015), box(0, 2.1, 0.13, 0.02, 0.02, 0.26), box(0, 1.1, 0.015, 0.14, 0.05, 0.03), cyl(0, 1.58, 0.02, 0.009, 1)] : [])], 'metal-brushed');
      { const panes = showerScreens(home, f); if (panes.length) mesh(`${f.id}.glass`, bodies(panes.map(r => onPlan(r, h, Math.min(SCREEN_HEIGHT, top)))), parent, { cast: false }); }
      break;
    case 'kitchen-sink': {
      const n = Math.max(1, Math.round(w / 0.5)), dw = w / n, low = 0.1, top = h - 0.036;
      add('cabinet', [box(0, low + (top - low) / 2, (d - 0.04) / 2, w, top - low, d - 0.04), ...Array.from({ length: n }, (_, i) => box(-w / 2 + dw * (i + 0.5), low + (top - low) / 2, d - 0.03, dw - 0.006, top - low - 0.012, 0.02))]);
      add('cabinet', [box(0, low / 2, d / 2 - 0.05, w - 0.02, low, d - 0.1)], 'paint-charcoal');
      add('cabinet', Array.from({ length: n }, (_, i) => box(-w / 2 + dw * (i + 0.5) + (i % 2 ? -1 : 1) * (dw / 2 - 0.045), h - 0.26, d - 0.008, 0.012, 0.3, 0.018)), 'metal-black');
      // the worktop goes around the bowl
      const bw = Math.min(w - 0.12, 0.5), bz0 = 0.13, bz1 = d - 0.08, y = h - 0.018;
      add('counter', [box(0, y, bz0 / 2, w, 0.036, bz0), box(0, y, (bz1 + d) / 2, w, 0.036, d - bz1), box(-(w + bw) / 4, y, (bz0 + bz1) / 2, (w - bw) / 2, 0.036, bz1 - bz0), box((w + bw) / 4, y, (bz0 + bz1) / 2, (w - bw) / 2, 0.036, bz1 - bz0)]);
      const bowl = h - 0.17, bm = (bz0 + bz1) / 2;
      add('counter', [box(0, bowl, bm, bw, 0.01, bz1 - bz0), box(-bw / 2, bowl + 0.08, bm, 0.008, 0.17, bz1 - bz0), box(bw / 2, bowl + 0.08, bm, 0.008, 0.17, bz1 - bz0), box(0, bowl + 0.08, bz0, bw, 0.17, 0.008), box(0, bowl + 0.08, bz1, bw, 0.17, 0.008), ...tap(bz0 / 2, h)], 'metal-brushed');
      break;
    }
  }
}

/** Moves the doors towards where they should be. True while one is still moving. */
export function moveDoors(shell: Shell, dt: number): boolean {
  let moving = false;
  for (const rig of shell.doors.values()) {
    if (rig.open === rig.target) continue;
    const step = dt * 2.2, left = rig.target - rig.open;
    rig.open = Math.abs(left) <= step ? rig.target : rig.open + Math.sign(left) * step;
    rig.show(rig.open); moving = true;
  }
  return moving;
}
