// The 3D body of a home: floors, ceilings, walls with their openings, doors, windows, railings and fixtures.
// It is built from a derived home and nothing else, so a changed plan simply gets a new shell. The meshes carry the
// names of their surfaces (see surfaces.ts); the scene gives them their materials.
// The walls come in parts (see parts.ts), and every part can stand at another height. Cut walls are built, not hidden: they have
// a top, and what hangs in them is cut with them.
import * as THREE from 'three';
import type { Door, Home, Room, Vec2, WallFace } from '../plan/home.ts';
import { bodies, box, Quads, type Body } from './bodies.ts';
import { buildFixture, type Fit } from './fittings.ts';
import { buildDoor, buildWindow, type MakeMesh } from './openings.ts';
import { GROUND, WAYS, wallsOf, type Block, type WallPart } from './parts.ts';
import { hasSkirting, surfacesOf, type Surface } from './surfaces.ts';

/** What a mouse click finds on a mesh of the building. `fixed` = a small part with its own material, such as a tap. */
export interface SurfaceMeta extends Surface { kind: 'surface'; fixed?: string; color?: string }

/** `off`: the leaf is taken out of its hinges. `show` brings the leaves to where `open` and `off` say. */
export interface DoorRig { door: Door; open: number; target: number; off: boolean; show: () => void }

/** A part of the walls, built up to one height. */
interface Version { group: THREE.Group; meshes: THREE.Mesh[]; faces: THREE.Mesh[]; bodies: THREE.Mesh[]; doors: Map<string, (open: number, off: boolean) => void> }
/** Where a part of the walls comes from and goes to. `share` = how much of the way is done, `pace` = how much more in a second,
 *  `risen` = how much of its height the wall of a new room has. */
interface Standing { part: WallPart; versions: Map<number, Version>; from: number; to: number; share: number; pace: number; risen: number }

/** The painted face of a wall stands this far in front of the wall's body. */
const SKIN = 0.004;
/** The face beside a joint is never farther away than this, in metres. */
const JOINT = 0.6;
const blank = new THREE.MeshStandardMaterial({ color: '#cfcac0' });
/** Only throws a shadow. */
const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });

export class Shell {
  readonly home: Home;
  readonly group = new THREE.Group();
  /** All meshes of a surface. A door frame or a wall can have several. */
  readonly surfaces = new Map<string, THREE.Mesh[]>();
  readonly meshes = new Set<THREE.Mesh>();
  readonly parts: readonly WallPart[];
  readonly doors = new Map<string, DoorRig>();
  readonly ceilings = new THREE.Group();
  /** The slabs in front of the outside doors. */
  readonly steps = new THREE.Group();
  /** Never seen, only keeps the light out. It stands higher than the ceilings; otherwise the sun shines in as thin bright lines. */
  readonly roof: THREE.Mesh;
  /** Everything flat that throws a shadow: the roof, and the floors under the free sky. */
  readonly slabs: THREE.Mesh[] = [];

  private known: ReadonlyMap<string, Surface>;
  private blockAt: (x: number, y: number) => Block | null;
  private standing = new Map<WallPart, Standing>();
  private fits: Fit[] = [];

  /** `added`: rooms that are new, whose walls can grow. */
  constructor(home: Home, added: readonly string[] = []) {
    this.home = home;
    this.known = surfacesOf(home);
    const { parts, blockAt } = wallsOf(home, added);
    this.parts = parts; this.blockAt = blockAt;
    this.group.add(this.ceilings, this.steps);
    for (const part of parts) this.standing.set(part, { part, versions: new Map(), from: part.height, to: part.height, share: 1, pace: 1, risen: 1 });

    for (const room of home.rooms) {
      const floor = this.make(`${room.id}.floor`, floorOf(room, home), this.group, { cast: room.outdoor });
      floor.geometry.setAttribute('open', new THREE.BufferAttribute(new Float32Array(floor.geometry.getAttribute('position').count), 1));
      if (room.outdoor) this.slabs.push(floor);
      // a ceiling is lit by the floor below it. With shadows every sofa would leave a dark cloud on it
      if (room.ceiling !== null) this.make(`${room.id}.ceiling`, ceilingOf(room, home), this.ceilings, { cast: false }).receiveShadow = false;
      const skirting = hasSkirting(room) ? skirtingOf(room) : null;
      if (skirting) this.make(`${room.id}.skirting`, skirting, this.group, { cast: false });
    }
    if (home.landings.length) this.slabs.push(this.make('building.step', bodies(home.landings.map(({ rect: [x0, y0, x1, y1] }) => box((x0 + x1) / 2, (GROUND - 0.02) / 2, (y0 + y1) / 2, x1 - x0, -0.02 - GROUND, y1 - y0))), this.steps));
    for (const door of home.doors) if (door.kind !== 'open') {
      const rig: DoorRig = { door, open: 0, target: 0, off: false, show: () => this.standing.forEach(s => s.versions.forEach(v => v.doors.get(door.id)?.(rig.open, rig.off))) };
      this.doors.set(door.id, rig);
    }
    for (const f of home.fixtures) {
      const fit = buildFixture(f, home, this.make, this.group);
      if (fit) this.fits.push(fit);
    }
    const { height, rings, blocks } = home.structure, roof = new Quads();
    const covers = [...rings.map(r => r.exterior), ...blocks.filter(b => b.kind === 'lintel' && b.z1 === height).map(({ rect: [x0, y0, x1, y1] }): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), ...home.rooms.filter(r => !r.outdoor).map(r => r.polygon)];
    covers.forEach(ring => outline(roof, ring, false, height, height + 0.4));
    this.roof = new THREE.Mesh(covers.length ? join(roof.geometry(), flat(covers.map(ring => shapeOf(ring)), height + 0.4).toNonIndexed()) : new THREE.BufferGeometry(), unseen);
    this.roof.castShadow = true;
    this.group.add(this.roof);
    this.slabs.push(this.roof);
  }

  /** Tells the floor of each room how much more or less light of the sky it gets than the average floor. */
  openFloors(share: (room: string) => number): void {
    for (const { id } of this.home.rooms) for (const { geometry } of this.surfaces.get(`${id}.floor`) ?? []) {
      const open = geometry.getAttribute('open') as THREE.BufferAttribute;
      open.array.fill(share(id)); open.needsUpdate = true;
    }
  }

  /** Every part of the walls gets ready to stand at these heights and nothing else is kept. Gives back everything new that throws a
   *  shadow: the bodies of the walls and what is in them. All new meshes still need their materials. */
  prepare(heights: (part: WallPart) => readonly number[]): THREE.Mesh[] {
    const fresh: THREE.Mesh[] = [];
    for (const s of this.standing.values()) {
      const wanted = new Set(heights(s.part));
      for (const [height, version] of s.versions) if (!wanted.has(height)) { this.free(version); s.versions.delete(height); }
      for (const height of wanted) if (!s.versions.has(height)) { const version = this.build(s.part, height); s.versions.set(height, version); fresh.push(...version.bodies); }
    }
    return fresh;
  }

  /** Lets the walls stand at heights they are prepared for. They get there in `seconds`, or at once. True when something changed. */
  stand(height: (part: WallPart) => number, seconds = 0): boolean {
    let changed = false;
    for (const s of this.standing.values()) {
      const to = height(s.part);
      if (to === s.to && (seconds || s.share === 1) && [...s.versions].every(([h, { group }]) => group.visible === (h === to) || s.share < 1)) continue;
      // a wall that turns back halfway starts from where it is
      s.from = this.now(s); s.to = to; s.share = seconds ? 0 : 1; s.pace = 1 / (seconds || 1); changed = true;
      this.show(s);
    }
    if (changed) for (const fit of this.fits) fit(point => this.heightAt(...point));
    return changed;
  }

  /** Moves walls and doors towards where they should be. Says what has moved and whether more is to come. */
  move(dt: number): { doors: boolean; walls: boolean } {
    const moved = { doors: false, walls: false };
    for (const rig of this.doors.values()) {
      if (rig.open === rig.target) continue;
      const step = dt * 2.2, left = rig.target - rig.open;
      rig.open = Math.abs(left) <= step ? rig.target : rig.open + Math.sign(left) * step;
      rig.show(); moved.doors = true;
    }
    for (const s of this.standing.values()) {
      if (s.share === 1) continue;
      s.share = Math.min(1, s.share + dt * s.pace);
      this.show(s); moved.walls = true;
    }
    return moved;
  }

  /** Lets the walls of the new rooms stand up to a share of their height, whatever that is. */
  rise(share: number): void { for (const s of this.standing.values()) if (s.part.added) { s.risen = share; this.show(s); } }

  /** How high the wall at a point of the plan stands, 0 where there is none. */
  heightAt(x: number, y: number): number {
    const block = this.blockAt(x, y);
    return block ? Math.min(this.standing.get(block.part)!.to, Math.max(0, ...block.solid.map(s => s[1]))) : 0;
  }

  /** Where the wall at a point of the plan is cut, in metres above the floor. Infinity when it stands whole or when there is none. */
  cutAt(x: number, y: number): number {
    const part = this.blockAt(x, y)?.part, height = part ? this.heightOf(part) : 0;
    return part && height < part.height ? height : Infinity;
  }

  /** The height a part of the walls stands at, or moves to. */
  heightOf(part: WallPart): number { return this.standing.get(part)!.to; }

  /** The painted faces of the walls that are in the picture. */
  get faces(): THREE.Mesh[] { return [...this.standing.values()].flatMap(s => [...s.versions.values()].filter(v => v.group.visible).flatMap(v => v.faces)); }

  dispose(): void {
    this.group.removeFromParent();
    this.meshes.forEach(m => m.geometry.dispose());
    this.roof.geometry.dispose();
  }

  /** Adds a mesh under the name of a surface. */
  private make: MakeMesh = (id, geometry, parent, more = {}) => {
    const surface = this.known.get(id);
    if (!surface) throw new Error(`No surface called ${id}`);
    const m = new THREE.Mesh(geometry, blank);
    m.userData = { ...surface, kind: 'surface', ...(more.fixed ? { fixed: more.fixed, color: more.color } : {}) } satisfies SurfaceMeta;
    m.castShadow = more.cast ?? true; m.receiveShadow = true;
    parent.add(m); this.meshes.add(m);
    if (!more.fixed) this.surfaces.set(id, [...(this.surfaces.get(id) ?? []), m]);
    return m;
  };

  private build(part: WallPart, height: number): Version {
    const group = new THREE.Group(), version: Version = { group, meshes: [], faces: [], bodies: [], doors: new Map() };
    const make: MakeMesh = (id, geometry, parent, more) => { const m = this.make(id, geometry, parent, more); version.meshes.push(m); return m; };
    group.visible = false;
    this.group.add(group);
    const sides = new Map<string, Quads>(), tops = new Quads();
    bodyOf(part, height, id => sides.get(id) ?? sides.set(id, new Quads()).get(id)!, tops);
    for (const [id, q] of sides) make(id, q.geometry(), group);
    if (!tops.empty) make('building.top', tops.geometry(), group, { cast: false });
    const painted = new Map<string, Quads>(), faceOf = (id: string) => painted.get(id) ?? painted.set(id, new Quads()).get(id)!;
    for (const { face, from, to } of part.faces) paint(face, from, to, Math.min(face.height, height), faceOf(face.id));
    paintJoints(part, this.parts.flatMap(p => p.faces), height, faceOf);
    for (const [id, q] of painted) if (!q.empty) version.faces.push(make(id, q.geometry(), group, { cast: false }));
    for (const door of part.doors) if (door.kind !== 'open') {
      const show = buildDoor(door, Math.min(height, part.height), make, group);
      const { open, off } = this.doors.get(door.id)!;
      version.doors.set(door.id, show); show(open, off);
    }
    for (const win of part.windows) buildWindow(win, height, make, group);
    version.bodies = version.meshes.filter(m => m.castShadow);
    return version;
  }

  private free(version: Version): void {
    version.group.removeFromParent();
    for (const m of version.meshes) {
      const { id } = m.userData as SurfaceMeta, left = this.surfaces.get(id)?.filter(x => x !== m);
      this.meshes.delete(m); m.geometry.dispose();
      if (left?.length) this.surfaces.set(id, left); else this.surfaces.delete(id);
    }
  }

  private now(s: Standing): number { return s.from + (s.to - s.from) * s.share; }

  /** While a wall moves, its higher version is pressed down; it keeps its foot on the ground. */
  private show(s: Standing): void {
    const now = this.now(s), heights = [...s.versions.keys()].sort((a, b) => a - b), height = s.share === 1 ? s.to : heights.find(h => h >= now - 1e-6) ?? heights[heights.length - 1], squeeze = ((now - GROUND) * s.risen) / (height - GROUND);
    for (const [h, { group }] of s.versions) group.visible = h === height;
    const { group } = s.versions.get(height)!;
    group.scale.y = squeeze; group.position.y = GROUND * (1 - squeeze);
  }
}

/** The body of a part of the walls up to a height: its sides, the inner sides of its openings, and its top. */
function bodyOf(part: WallPart, height: number, sidesOf: (surface: string) => Quads, tops: Quads): void {
  const cut = (b: Block) => b.solid.filter(([z0]) => z0 < height).map(([z0, z1]): [number, number] => [z0, Math.min(z1, height)]);
  // the same cuts everywhere, so that no corner of one piece lies on the edge of another: that would show as thin bright lines
  const levels = [...new Set(part.blocks.flatMap(b => cut(b).flat()))].sort((a, b) => a - b), filled = (b: Block, z: number) => cut(b).some(([z0, z1]) => z > z0 && z < z1);
  for (const b of part.blocks) {
    const [x0, y0, x1, y1] = b.rect, sides = sidesOf(b.rail ? `${b.rail}.rail` : 'building.outside');
    const edges: [Vec2, Vec2, Vec2, number][] = [[[x0, y0], [x1, y0], [0, -1], x0], [[x1, y0], [x1, y1], [1, 0], y0], [[x0, y1], [x1, y1], [0, 1], x0], [[x0, y0], [x0, y1], [-1, 0], y0]];
    for (let k = 0; k + 1 < levels.length; k++) {
      const [z0, z1] = [levels[k], levels[k + 1]], z = (z0 + z1) / 2;
      if (!filled(b, z)) continue;
      // another part may stand lower, so there the side is needed
      edges.forEach(([from, to, out, along], way) => { const next = b.near[way]; if (!(next?.part === part && filled(next, z))) sides.wall(from, to, z0, z1, out, along); });
    }
    for (const [z0, z1] of cut(b)) {
      if (z0 > 0) sides.add([[x0, z0, y0], [x1, z0, y0], [x1, z0, y1], [x0, z0, y1]], [0, -1, 0], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
      (b.rail || z1 < Math.min(height, b.solid[b.solid.length - 1][1]) ? sides : tops).level(b.rect, z1);
    }
  }
}

/** Where another wall of the house meets this part, no room has a face. When that wall is cut lower, the gap would show the paint of
 *  the outside, so a face goes on over it: of the one that ends here and the one that begins here the higher one. */
function paintJoints(part: WallPart, faces: WallPart['faces'], height: number, faceOf: (id: string) => Quads): void {
  for (const b of part.blocks) b.near.forEach((next, way) => {
    if (!next || next.part === part || next.part.kind === 'yard') return;
    const [x0, y0, x1, y1] = b.rect, n = WAYS[way], p: Vec2 = [way === 1 ? x1 : x0, way === 2 ? y1 : y0], q: Vec2 = [way === 3 ? x0 : x1, way === 0 ? y0 : y1];
    const nearest = (end: 'from' | 'to'): WallFace | null => {
      let found: WallFace | null = null, far = JOINT;
      for (const { face, [end]: s } of faces) if (face.inward[0] === n[0] && face.inward[1] === n[1]) {
        const [dx, dy] = [0, 1].map(k => face.a[k] + ((face.b[k] - face.a[k]) / face.length) * s - (p[k] + q[k]) / 2), off = Math.hypot(dx, dy);
        if (Math.abs(dx * n[0] + dy * n[1]) < 1e-6 && off < far) { found = face; far = off; }
      }
      return found;
    };
    const face = [nearest('to'), nearest('from')].reduce((one, other) => (other && other.height > (one?.height ?? 0) ? other : one));
    if (!face) return;
    // the pattern of the paint goes on without a step
    const { id, a, b: end, length } = face, along = ([x, y]: Vec2) => ((x - a[0]) * (end[0] - a[0]) + (y - a[1]) * (end[1] - a[1])) / length;
    const [first, last] = along(p) < along(q) ? [p, q] : [q, p], skin = (at: Vec2) => at.map((v, k) => v + n[k] * SKIN), top = Math.min(height, face.height);
    for (const [z0, z1] of b.solid) if (Math.min(z1, top) > Math.max(0, z0)) faceOf(id).wall(skin(first), skin(last), Math.max(0, z0), Math.min(z1, top), n, along(first));
  });
}

/** Paints a stretch of the face of a wall in plain rectangles around its openings. */
function paint(face: WallFace, from: number, to: number, height: number, q: Quads): void {
  const ux = (face.b[0] - face.a[0]) / face.length, uy = (face.b[1] - face.a[1]) / face.length;
  const at = (s: number): Vec2 => [face.a[0] + ux * s + face.inward[0] * SKIN, face.a[1] + uy * s + face.inward[1] * SKIN];
  const sorted = (v: number[]) => [...new Set(v.map(x => Math.round(x * 1e4) / 1e4))].sort((a, b) => a - b);
  const levels = sorted([0, height, ...face.openings.flatMap(o => [o.z0, o.z1]).filter(z => z > 0 && z < height)]);
  for (const span of face.spans) {
    const t0 = Math.max(from, span[0]), t1 = Math.min(to, span[1]);
    if (t1 - t0 < 1e-6) continue;
    const cuts = sorted([t0, t1, ...face.openings.flatMap(o => [o.s0, o.s1]).filter(s => s > t0 && s < t1)]);
    for (let i = 0; i + 1 < cuts.length; i++) for (let j = 0; j + 1 < levels.length; j++) {
      const s = (cuts[i] + cuts[i + 1]) / 2, z = (levels[j] + levels[j + 1]) / 2;
      if (face.openings.some(o => s > o.s0 && s < o.s1 && z > o.z0 && z < o.z1)) continue;
      q.wall(at(cuts[i]), at(cuts[i + 1]), levels[j], levels[j + 1], face.inward, cuts[i]);
    }
  }
}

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
