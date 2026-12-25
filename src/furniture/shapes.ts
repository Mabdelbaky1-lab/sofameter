// The soft shapes: what the pieces that people use most look like up close. They have the same parts, made of the same usual
// materials, as the plain bodies of the catalogue, and exactly the size that was asked for: the film shows a sofa pass a door with
// two centimetres to spare, and that has to be true.
import * as THREE from 'three';
import type { Vec3 } from '../design/types.ts';
import { block, cover, cushion, dice, inMetres, joined, leaf, pipe, put, rod, roundBlock, seenFrom, turnedBody } from '../geometry/round.ts';
import { catalogById } from './catalog.ts';

/** What a body is made of. */
interface Stuff {
  part: string;
  mat: string;
  /** Another colour than the usual one of the material. */
  color?: string;
  /** Glows when the lamp is on. */
  glow?: boolean;
  /** Keeps its look when somebody paints the part: brass knobs, books on a table. */
  own?: boolean;
  /** Reaches above the height of the piece, like a tap above a basin. */
  above?: boolean;
}
export interface ShapePart extends Stuff { geometry: THREE.BufferGeometry }

type Size = readonly [number, number, number];
type Add = (stuff: Stuff, body: THREE.BufferGeometry, x?: number, y?: number, z?: number, turn?: Vec3) => void;
/** Builds a piece of this width, height and depth: it stands on y = 0, its front looks to +z. `variant`: pictures are not all the same. */
type Build = (size: Size, add: Add, variant: number) => void;

const LINEN = '#e4daca', MADDER = '#a15f52', DUSK = '#5c7480', CLAY = '#b96a45', CREAM = '#efe6d6';
const SIDES = [-1, 1] as const;
/** The middles of n equal pieces side by side. */
const row = (width: number, n: number): number[] => Array.from({ length: n }, (_, i) => width * ((i + 0.5) / n - 0.5));
/** Half the height of something that leans back by this angle. */
const leaning = (tall: number, thick: number, angle: number): number => (tall * Math.cos(angle) + thick * Math.sin(Math.abs(angle))) / 2;

const cloth = (part: string, color?: string): Stuff => ({ part, mat: 'fabric-linen', color });
const wooden = (part: string): Stuff => ({ part, mat: 'oak' });
const black = (part: string): Stuff => ({ part, mat: 'metal-black' });
const brass = (part: string): Stuff => ({ part, mat: 'metal-brass' });
const china = (part: string, color?: string): Stuff => ({ part, mat: 'ceramic-plain', color });
const painted = (part: string, color: string): Stuff => ({ part, mat: 'paint-white', color });
const own = (stuff: Stuff): Stuff => ({ ...stuff, own: true });
const onTop = (stuff: Stuff): Stuff => ({ ...stuff, own: true, above: true });

/** A round top with a soft edge. */
function disc(radius: number, thick: number): THREE.BufferGeometry {
  const e = Math.min(0.012, thick / 2.2), t = thick / 2;
  return inMetres(turnedBody([[0, -t], [radius - e, -t], [radius - e * 0.3, -t + e * 0.4], [radius, 0], [radius - e * 0.3, t - e * 0.4], [radius - e, t], [0, t]], 56));
}
function legs(add: Add, stuff: Stuff, w: number, d: number, h: number, radius: number, inset = 0.06, splay = 0.05): void {
  for (const x of SIDES) for (const z of SIDES) add(stuff, rod(radius, radius * 0.65, h, 12), x * (w / 2 - inset), h / 2, z * (d / 2 - inset), [z * splay, 0, -x * splay]);
}
/** The shade of a lamp: a ring that is open above and below. */
const shade = (above: number, below: number, h: number): THREE.BufferGeometry => turnedBody([[below, 0], [above, h], [above - 0.004, h], [below - 0.004, 0], [below, 0]], 40);
/** Blades of grass: each one leans to the side with more room and is as long as the size of the plant lets it be.
 *  `up`: how steep they may stand, in radians from the ground. */
function blades(add: Add, stuff: Stuff, n: number, [w, h, d]: Size, throws: () => number, from: () => Vec3, width: number, up: readonly [number, number], bend: number): void {
  for (let i = 0; i < n; i++) {
    const at = from(), steep = up[0] + throws() * (up[1] - up[0]), [s, c] = [Math.sin(steep), Math.cos(steep)];
    const room = (a: number): number => Math.min((w / 2 - Math.sign(Math.sin(a)) * at[0]) / Math.abs(Math.sin(a)), (d / 2 - Math.sign(Math.cos(a)) * at[2]) / Math.abs(Math.cos(a)));
    const to = throws() * 2 * Math.PI, turn = room(to) < room(to + Math.PI) ? to + Math.PI : to;
    // the tip hangs, so the highest point may lie before it
    const highest = Math.min(1, s / c / (2 * bend)), high = highest * s - bend * highest ** 2 * c;
    add(stuff, leaf(Math.min(room(turn) / (c + bend * s), (h - at[1]) / high) * (0.7 + throws() * 0.3), width, bend, 4), ...at, [-steep, turn, 0]);
  }
}

// ---------- to sit on ----------
const sofa: Build = ([w, h, d], add) => {
  const foot = 0.11, arm = Math.min(0.2, w * 0.12), inner = w - 2 * arm - 0.02, n = Math.max(1, Math.round(inner / 0.72)), lean = 0.24, tall = Math.min(0.42, h * 0.52);
  legs(add, wooden('legs'), w, d, foot, 0.022, 0.12, 0);
  add(cloth('frame', LINEN), roundBlock(w - 0.02, 0.2, d - 0.03, 0.05, 3), 0, foot + 0.1, 0);
  for (const side of SIDES) add(cloth('arms', LINEN), roundBlock(arm, h * 0.6, d, 0.085, 4), side * (w / 2 - arm / 2), foot + h * 0.3, 0);
  add(cloth('back', LINEN), roundBlock(w - 0.04, h - foot - 0.03, 0.24, 0.1, 4), 0, (foot + h) / 2 - 0.015, -d / 2 + 0.13, [-0.07, 0, 0]);
  for (const x of row(inner, n)) {
    add(cloth('cushions', LINEN), cushion(inner / n - 0.012, 0.17, d - 0.27, 0.05, 0.018), x, foot + 0.275, 0.1);
    add(cloth('cushions', LINEN), cushion(inner / n - 0.03, tall, 0.17, 0.07, 0.03), x, h - leaning(tall, 0.15, lean), -d / 2 + 0.31, [-lean, 0, 0]);
  }
  // pillows
  const y = h - 0.01 - leaning(0.42, 0.11, 0.46);
  add(cloth('cushions', MADDER), cushion(0.43, 0.42, 0.13, 0.05, 0.04), -w / 2 + arm + 0.24, y, 0.03, [-0.46, 0.3, 0.05]);
  if (w > 1.9) add(cloth('cushions', DUSK), cushion(0.42, 0.41, 0.13, 0.05, 0.04), w / 2 - arm - 0.25, y, 0.02, [-0.46, -0.34, -0.06]);
};

/** One piece of the round back of the armchair, from one angle to another. */
function bow(radius: number, from: number, to: number, y: number): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(radius, 0.09, 12, Math.max(6, Math.round((to - from) * 11)), to - from);
  return g.rotateZ(from).scale(1, 1, 2.3).rotateX(Math.PI / 2).translate(0, y, 0);
}
const armchair: Build = ([w, h, d], add) => {
  const radius = w / 2 - 0.09, y = h - 0.21, arm = 0.88, end = 0.06;
  legs(add, wooden('legs'), w, d, 0.16, 0.02, 0.13, 0.12);
  add(cloth('frame', MADDER), roundBlock(w - 0.08, 0.17, d - 0.1, 0.07, 4), 0, 0.24, 0);
  // half a ring behind the seat: its middle is the back, its ends are the arms
  add(cloth('back', MADDER), bow(radius, Math.PI - end + arm, 2 * Math.PI + end - arm, y), 0, 0, -0.02);
  for (const side of SIDES) {
    const tip = side < 0 ? Math.PI - end : 2 * Math.PI + end;
    add(cloth('arms', MADDER), side < 0 ? bow(radius, tip, tip + arm, y) : bow(radius, tip - arm, tip, y), 0, 0, -0.02);
    add(cloth('arms', MADDER), new THREE.SphereGeometry(0.09, 16, 12).scale(1, 2.3, 1), radius * Math.cos(tip), y, radius * Math.sin(tip) - 0.02);
  }
  add(cloth('cushions', MADDER), cushion(w - 0.26, 0.15, d - 0.24, 0.06, 0.02), 0, 0.385, 0.06);
  add(own(cloth('cushions', LINEN)), cushion(0.4, 0.3, 0.12, 0.05, 0.035), 0, 0.59, -d / 2 + 0.27, [-0.35, 0, 0]);
};

const majlis: Build = ([w, h, d], add) => {
  const n = Math.max(1, Math.round(w)), seat = 0.18, lean = 0.13, tall = h - seat;
  add({ part: 'base', mat: 'walnut-dark' }, block(w - 0.06, 0.02, d - 0.06), 0, 0.01, 0);
  for (const x of row(w, n)) {
    add(cloth('frame', MADDER), cushion(w / n - 0.012, seat - 0.01, d, 0.05, 0.012), x, 0.01 + seat / 2, 0);
    add({ part: 'cushions', mat: 'fabric-sadu' }, cushion(w / n - 0.03, tall, 0.17, 0.06, 0.022), x, h - leaning(tall, 0.15, lean), -d / 2 + 0.12, [-lean, 0, 0]);
  }
  for (let i = 1; i <= n; i++) add(cloth('arms', '#ede3d0'), cushion(0.24, 0.24, Math.min(0.42, d * 0.6), 0.05, 0.015), -w / 2 + (w / n) * i - (i === n ? 0.13 : 0), seat + 0.12, 0);
};

const chair: Build = ([w, h, d], add) => {
  const seat = 0.45, side = w / 2 - 0.05, back = -d / 2;
  add(cloth('seat', '#d8c6a4'), roundBlock(w - 0.05, 0.035, d - 0.07, 0.016), 0, seat, 0.01);
  for (const x of SIDES) {
    add(wooden('legs'), rod(0.017, 0.012, seat, 10), x * side, seat / 2, d / 2 - 0.03, [0.05, 0, -x * 0.05]);
    add(wooden('legs'), pipe([[x * (side + 0.005), 0, back + 0.03], [x * side, seat, back + 0.07], [x * side, h - 0.05, back + 0.03]], 0.015, 10), 0, 0, 0);
  }
  // the bent rail around the back carries the arms too
  const rail: Vec3[] = [[-w / 2 + 0.03, h - 0.09, 0.08], [-w / 2 + 0.02, h - 0.05, back + 0.1], [-w * 0.24, h - 0.02, back + 0.02], [0, h - 0.015, back + 0.015], [w * 0.24, h - 0.02, back + 0.02], [w / 2 - 0.02, h - 0.05, back + 0.1], [w / 2 - 0.03, h - 0.09, 0.08]];
  add(wooden('frame'), pipe(rail, 0.017, 30), 0, 0, 0);
  add(wooden('back'), roundBlock(0.1, h - seat - 0.02, 0.014, 0.006, 1), 0, (h + seat) / 2 - 0.01, back + 0.035, [-0.06, 0, 0]);
};

// ---------- tables ----------
/** Dates in a bowl or on a plate. */
function dates(add: Add, n: number, size: number, x: number, y: number, z: number): void {
  const throws = dice(4);
  for (let i = 0; i < n; i++) add(onTop(china('top', '#6b3a1d')), new THREE.SphereGeometry(size, 10, 8), x + (throws() - 0.5) * 0.09, y + throws() * 0.012, z + (throws() - 0.5) * 0.09);
}
/** A round table of stone with books and dates on it. */
const stoneTable: Build = ([w, h, d], add) => {
  const stone = (part: string): Stuff => ({ part, mat: 'stone-travertine', color: '#e3d5bd' }), r = Math.min(w, d) / 2;
  add(stone('top'), disc(r, 0.045), 0, h - 0.0225, 0);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5; add(stone('legs'), roundBlock(0.1, h - 0.04, 0.3, 0.045, 3), Math.cos(a) * r * 0.54, (h - 0.04) / 2, Math.sin(a) * r * 0.54, [0, -a, 0]); }
  add(onTop(painted('top', DUSK)), roundBlock(0.26, 0.026, 0.19, 0.004, 1), -0.13, h + 0.013, 0.08, [0, 0.35, 0]);
  add(onTop(painted('top', CREAM)), roundBlock(0.23, 0.022, 0.165, 0.004, 1), -0.125, h + 0.037, 0.08, [0, 0.22, 0]);
  add(onTop(china('top', '#8c3a2b')), turnedBody([[0, 0.012], [0.05, 0.012], [0.105, 0.05], [0.112, 0.062], [0.1, 0.055], [0.045, 0.022], [0, 0.02]], 32), 0.16, h, -0.1);
  dates(add, 7, 0.021, 0.16, h + 0.05, -0.1);
};
/** A brass tray on a low stand, with a coffee pot, cups and dates: the small table of a majlis. */
const tray: Build = ([w, h, d], add) => {
  const r = Math.min(w, d) / 2, top = h - 0.034, pot: Stuff = onTop(brass('top'));
  add(brass('top'), turnedBody([[0, top], [r - 0.03, top], [r, h - 0.002], [r - 0.006, h], [r - 0.034, top + 0.008], [0, top + 0.008]], 56));
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2, at = (share: number, y: number): Vec3 => [Math.cos(a) * r * share, y, Math.sin(a) * r * share]; add({ part: 'legs', mat: 'walnut' }, pipe([at(0.72, 0.011), at(0.52, h / 2), at(0.68, top)], 0.011, 10)); }
  const k = Math.min(1, r / 0.3), x = -0.1 * k, z = -0.05 * k, y = top + 0.008;
  // the coffee pot: its body, its handle and the long beak
  add(pot, turnedBody([[0, 0], [0.056, 0], [0.066, 0.02], [0.052, 0.075], [0.032, 0.115], [0.036, 0.15], [0.046, 0.17], [0.03, 0.19], [0.012, 0.235], [0.008, 0.26], [0, 0.265]], 28), x, y, z);
  add(pot, pipe([[x - 0.036, y + 0.155, z], [x - 0.105, y + 0.17, z], [x - 0.115, y + 0.1, z], [x - 0.058, y + 0.03, z]], 0.0065, 12));
  add(pot, new THREE.ConeGeometry(0.03, 0.13, 12).scale(0.5, 1, 0.6), x + 0.075, y + 0.155, z, [0, 0, -1.95]);
  for (let i = 0; i < 4; i++) { const a = 0.4 + i * 0.62; add(onTop(china('top', CREAM)), turnedBody([[0, 0], [0.016, 0], [0.03, 0.038], [0.033, 0.046], [0.028, 0.044], [0.014, 0.008], [0, 0.007]], 16), Math.cos(a) * r * 0.62, y, Math.sin(a) * r * 0.62); }
  add(onTop(china('top', CREAM)), turnedBody([[0, 0.003], [0.05, 0.003], [0.07, 0.03], [0.074, 0.036], [0.06, 0.03], [0, 0.01]], 24), r * 0.4, y, -r * 0.55);
  dates(add, 7, 0.016, r * 0.4, y + 0.026, -r * 0.55);
};

/** A vase with a few leaves, and two plates. */
function laid(add: Add, w: number, h: number): void {
  const throws = dice(12);
  add(onTop(china('top', '#e9e2d4')), turnedBody([[0, 0], [0.04, 0], [0.065, 0.05], [0.06, 0.13], [0.028, 0.2], [0.034, 0.235], [0.026, 0.235], [0.022, 0.2], [0, 0.19]], 28), 0.02, h, 0.02);
  blades(add, onTop({ part: 'top', mat: 'leaf-green', color: '#7e9a6a' }), 12, [0.42, h + 0.54, 0.42], throws, () => [0.02, h + 0.22, 0.02], 0.05, [0.82, 1.32], 0.3);
  for (const [x, z] of [[-0.283, 0.2], [0.275, -0.18]] as const) add(onTop(china('top', '#efe8db')), turnedBody([[0, 0.006], [0.1, 0.006], [0.128, 0.018], [0.13, 0.022], [0.1, 0.014], [0, 0.012]], 36), x * w, h, z);
}
const longTable: Build = ([w, h, d], add) => {
  add(wooden('top'), roundBlock(w, 0.034, d, 0.014), 0, h - 0.017, 0);
  add(wooden('frame'), block(w - 0.3, 0.06, d - 0.3), 0, h - 0.06, 0);
  legs(add, wooden('legs'), w, d, h - 0.034, 0.032, 0.09, 0.03);
  laid(add, w, h);
};
const roundTable: Build = ([w, h, d], add) => {
  const r = Math.min(w, d) / 2;
  add(wooden('top'), disc(r, 0.034), 0, h - 0.017, 0);
  add(wooden('legs'), turnedBody([[0, 0], [r * 0.52, 0], [r * 0.5, 0.03], [r * 0.22, 0.16], [0.07, h * 0.6], [0.05, h - 0.03]], 40));
  laid(add, w, h);
};
const desk: Build = ([w, h, d], add) => {
  add(wooden('top'), roundBlock(w, 0.03, d, 0.012), 0, h - 0.015, 0);
  add(wooden('drawer'), block(w - 0.14, 0.09, d - 0.1), 0, h - 0.075, -0.01);
  legs(add, wooden('legs'), w, d, h - 0.03, 0.022, 0.06, 0.04);
  // a computer and a cup
  add(onTop({ part: 'top', mat: 'metal-brushed' }), roundBlock(0.34, 0.012, 0.24, 0.006, 1), -0.1, h + 0.006, 0.05);
  add(onTop(black('top')), roundBlock(0.34, 0.22, 0.008, 0.004, 1), -0.1, h + 0.112, -0.1, [-0.28, 0, 0]);
  add(onTop(china('top', DUSK)), rod(0.04, 0.035, 0.09, 20), w * 0.32, h + 0.045, -0.08);
};
const sideTable: Build = ([w, h], add) => {
  add(wooden('top'), disc(w / 2, 0.025), 0, h - 0.0125, 0);
  add(black('legs'), rod(0.018, 0.018, h - 0.03, 14), 0, h / 2, 0);
  add(black('legs'), rod(w * 0.34, w * 0.34, 0.016, 36), 0, 0.008, 0);
};

// ---------- to sleep in ----------
const bed: Build = ([w, h, d], add) => {
  const wood: Stuff = { part: 'base', mat: 'oak' }, white = cloth('mattress', '#f3eee4'), n = Math.max(2, Math.round(w / 0.42)), pairs = w > 1.2 ? 2 : 1, long = d * 0.66, foot = d / 2 - 0.03, wide = w - 0.05;
  add(wood, roundBlock(w, 0.17, d - 0.06, 0.03), 0, 0.215, 0.03);
  legs(add, { ...wood, part: 'legs' }, w, d, 0.14, 0.03, 0.14, 0);
  for (const x of row(w, n)) add(cloth('headboard', MADDER), cushion(w / n - 0.006, h - 0.22, 0.11, 0.045, 0.022, 3), x, (h + 0.22) / 2, -d / 2 + 0.055);
  add(white, roundBlock(wide - 0.04, 0.22, d - 0.16, 0.07, 4), 0, 0.4, 0.04);
  // the cover hangs down on both sides, and a throw lies over its foot
  add(cloth('cover', '#f1ece2'), cover(wide + 0.02, 0.085, long, 2), 0, 0.47, foot - long / 2);
  add(cloth('cover', DUSK), cover(wide + 0.034, 0.1, 0.52, 5, 0.01), 0, 0.475, foot - 0.3);
  for (const x of SIDES) {
    add(cloth('cover', '#f1ece2'), roundBlock(0.03, 0.2, long - 0.04, 0.012, 1), x * (wide / 2 - 0.004), 0.42, foot - long / 2);
    add(cloth('cover', DUSK), roundBlock(0.03, 0.24, 0.5, 0.012, 1), x * (wide / 2 + 0.006), 0.42, foot - 0.3);
  }
  for (const x of row(wide, pairs)) {
    const p = wide / pairs;
    add(cloth('pillows', '#fbf8f2'), cushion(p - 0.12, 0.15, 0.42, 0.06, 0.035), x, 0.6, -d / 2 + 0.36, [-0.3, 0, 0]);
    add(cloth('pillows', '#e9dfcf'), cushion(p - 0.2, 0.13, 0.36, 0.055, 0.035), x, 0.68, -d / 2 + 0.5, [-0.55, 0, 0]);
  }
};
const nightstand: Build = ([w, h, d], add) => {
  const foot = 0.12, tall = (h - foot) / 2, front = d / 2 - 0.02;
  add(wooden('body'), roundBlock(w, h - foot, d - 0.03, 0.02), 0, (h + foot) / 2, -0.015);
  for (const i of [0, 1]) {
    add(wooden('doors'), roundBlock(w - 0.05, tall - 0.03, 0.02, 0.006, 1), 0, foot + tall * (i + 0.5) + (i ? -0.01 : 0.005), front);
    add(own(brass('doors')), new THREE.SphereGeometry(0.013, 12, 8), 0, foot + tall * (i + 0.5), front + 0.016);
  }
  legs(add, wooden('legs'), w, d, foot + 0.01, 0.014, 0.05, 0.04);
};

// ---------- to put things in ----------
const wardrobe: Build = ([w, h, d], add) => {
  const cream = '#ede7db', n = Math.max(2, Math.round(w / 0.5)), foot = 0.07, wide = w - 0.02;
  add(painted('body', cream), block(wide, h - foot - 0.02, d - 0.05), 0, (h + foot) / 2 - 0.01, -0.015);
  add(painted('base', cream), block(wide - 0.02, foot, d - 0.09), 0, foot / 2, -0.03);
  add(own(wooden('body')), roundBlock(w, 0.03, d, 0.008, 1), 0, h - 0.015, 0);
  row(wide, n).forEach((x, i) => {
    add(painted('doors', cream), roundBlock(wide / n - 0.008, h - foot - 0.05, 0.024, 0.006, 1), x, (h + foot) / 2 - 0.012, d / 2 - 0.035);
    // two doors open away from each other, so their handles meet
    add(wooden('handles'), block(0.012, 0.34, 0.02, true), x + (i % 2 ? -1 : 1) * (wide / n / 2 - 0.05), h * 0.5, d / 2 - 0.013);
  });
};
const chest: Build = ([w, h, d], add) => {
  const foot = 0.14, rows = Math.max(2, Math.round((h - foot) / 0.22)), tall = (h - foot) / rows, front = d / 2 - 0.02;
  add(wooden('body'), roundBlock(w, h - foot, d - 0.03, 0.015), 0, (h + foot) / 2, -0.015);
  for (const x of row(w - 0.02, 2)) for (let i = 0; i < rows; i++) {
    const y = foot + tall * (i + 0.5);
    add(wooden('doors'), roundBlock(w / 2 - 0.035, tall - 0.018, 0.02, 0.005, 1), x, y, front);
    add(brass('handles'), roundBlock(0.12, 0.012, 0.018, 0.005, 1), x, y + 0.04, front + 0.011);
  }
  legs(add, wooden('legs'), w, d, foot + 0.01, 0.02, 0.07, 0.04);
};
const bookshelf: Build = ([w, h, d], add) => {
  const colours = ['#9e3328', '#ede4d2', DUSK, '#2f4b44', '#c79a63', CLAY], throws = dice(4), n = Math.max(2, Math.round(h / 0.37)), step = (h - 0.08) / n, pick = (): string => colours[Math.floor(throws() * colours.length)]!;
  for (const x of SIDES) add(wooden('frame'), block(0.025, h, d, true), x * (w / 2 - 0.0125), h / 2, 0);
  for (let i = 0; i <= n; i++) add(wooden('shelves'), block(w - 0.04, 0.025, d), 0, 0.06 + step * i, 0);
  for (let i = 0; i < n; i++) {
    const y = 0.073 + step * i, end = i % 2 ? w * 0.1 : w / 2 - 0.12;
    for (let x = -w / 2 + 0.05; x < end;) {
      const thick = 0.018 + throws() * 0.03, tall = Math.min(step - 0.05, 0.18 + throws() * 0.09);
      add(painted('books', pick()), block(thick - 0.002, tall, d * 0.55), x + thick / 2, y + tall / 2, -0.02);
      x += thick;
    }
    // every other shelf has room for a vase
    if (i % 2) add(own(china('shelves', pick())), turnedBody([[0, 0], [0.05, 0], [0.075, 0.06], [0.045, 0.13], [0.03, 0.16], [0, 0.15]], 20), w * 0.28, y, 0);
  }
};
const tvUnit: Build = ([w, h, d], add) => {
  // a low unit gets the screen on top, a high size is the size of both together
  const both = h > 0.8, low = both ? Math.min(0.44, h * 0.4) : h, foot = 0.12, n = Math.max(2, Math.round(w / 0.6)), front = d / 2 - 0.015;
  add(wooden('body'), roundBlock(w, low - foot, d - 0.02, 0.02), 0, (low + foot) / 2, -0.01);
  for (const x of row(w - 0.012, n)) add(wooden('doors'), roundBlock(w / n - 0.02, low - foot - 0.05, 0.02, 0.006, 1), x, (low + foot) / 2, front - 0.002);
  legs(add, wooden('base'), w, d, foot + 0.01, 0.018, 0.1, 0.03);
  const tall = both ? h - low - 0.045 : 0.71, wide = Math.min(w * 0.9, tall * 1.75), screen: Stuff = { ...black('screen'), above: !both };
  add(screen, roundBlock(wide, tall, 0.035, 0.008, 1), 0, low + 0.045 + tall / 2, -0.06);
  add(screen, block(0.36, 0.012, 0.2), 0, low + 0.006, -0.04);
  add(screen, block(0.07, 0.06, 0.03), 0, low + 0.03, -0.06);
  if (w > 1.2) add(onTop(china('body', CREAM)), turnedBody([[0, 0], [0.045, 0], [0.07, 0.07], [0.05, 0.16], [0.02, 0.2], [0.028, 0.23], [0, 0.22]], 24), w / 2 - 0.12, low, 0.02);
};

// ---------- kitchen and bathroom ----------
/** Fronts under a worktop. The worktop reaches over the handles. */
const kitchen: Build = ([w, h, d], add) => {
  const n = Math.max(1, Math.round(w / 0.6)), front = d / 2 - 0.035, foot = 0.1, tall = h - 0.03;
  add(painted('body', '#efece5'), block(w, tall - foot, d - 0.06), 0, (tall + foot) / 2, -0.03);
  add({ part: 'base', mat: 'paint-charcoal' }, block(w - 0.004, foot, d - 0.12), 0, foot / 2, -0.05);
  for (const x of row(w, n)) {
    add(painted('doors', '#efece5'), roundBlock(w / n - 0.006, tall - foot - 0.012, 0.02, 0.004, 1), x, (tall + foot) / 2, front);
    add(brass('handles'), roundBlock(0.13, 0.012, 0.018, 0.005, 1), x, h - 0.12, front + 0.018);
  }
  add({ part: 'top', mat: 'marble-carrara' }, roundBlock(w, 0.03, d, 0.004, 1), 0, h - 0.015, 0);
};
const counter: Build = (size, add, variant) => {
  kitchen(size, add, variant);
  add({ part: 'splashback', mat: 'ceramic-subway', above: true }, block(size[0], 0.56, 0.012), 0, size[1] + 0.28, -size[2] / 2 + 0.006);
};
const cooker: Build = ([w, h, d], add) => {
  const front = d / 2 - 0.035, hob = h - 0.008;
  add({ part: 'body', mat: 'metal-brushed' }, block(w, h - 0.112, d - 0.05), 0, (h + 0.088) / 2, -0.025);
  add(black('top'), roundBlock(w, 0.03, d, 0.004, 1), 0, h - 0.023, 0);
  add(own({ part: 'body', mat: 'paint-charcoal' }), block(w - 0.02, 0.1, d - 0.09), 0, 0.05, -0.045);
  add(black('oven'), roundBlock(w - 0.012, h - 0.17, 0.02, 0.004, 1), 0, h / 2 + 0.02, front);
  add({ part: 'handles', mat: 'metal-brushed' }, roundBlock(w - 0.1, 0.014, 0.02, 0.006, 1), 0, h - 0.13, front + 0.022);
  add(own(black('oven')), roundBlock(w - 0.03, 0.008, d - 0.11, 0.003, 1), 0, h - 0.004, 0);
  for (const [x, z, r] of [[-0.23, -0.19, 0.09], [0.23, -0.19, 0.07], [-0.23, 0.2, 0.07], [0.23, 0.2, 0.09]] as const) add({ part: 'oven', mat: 'metal-black', color: '#6b7072' }, new THREE.TorusGeometry(r, 0.0022, 4, 36).rotateX(Math.PI / 2), x * w, hob + 0.008, z * d);
  add(onTop(china('top', MADDER)), turnedBody([[0, 0], [0.085, 0], [0.095, 0.02], [0.095, 0.12], [0.085, 0.125], [0.085, 0.02], [0, 0.015]], 32), -0.23 * w, h, -0.19 * d);
};
const fridge: Build = ([w, h, d], add) => {
  const white = '#e9e6de', front = d / 2 - 0.05;
  add(china('body', white), roundBlock(w, h, d - 0.07, 0.02), 0, h / 2, -0.035);
  for (const [y, tall] of [[0.815, 0.36], [0.318, 0.62]] as const) add(china('doors', white), roundBlock(w - 0.006, h * tall, 0.04, 0.014), 0, h * y, front);
  for (const [y, tall] of [[0.72, 0.22], [0.52, 0.34]] as const) add(brass('handles'), roundBlock(0.018, tall, 0.03, 0.008, 1), -w / 2 + 0.06, h * y, front + 0.035);
};
const washer: Build = ([w, h, d], add) => {
  const front = d / 2 - 0.024;
  add(china('body', '#f2f1ec'), roundBlock(w, h, d - 0.024, 0.02), 0, h / 2, -0.012);
  add(black('doors'), new THREE.TorusGeometry(w * 0.29, 0.022, 10, 40), 0, h * 0.46, front);
  add({ part: 'glass', mat: 'glass-smoked' }, rod(w * 0.28, w * 0.28, 0.012, 40).rotateX(Math.PI / 2), 0, h * 0.46, front + 0.004);
  add(own(black('body')), rod(w * 0.26, w * 0.26, 0.004, 40).rotateX(Math.PI / 2), 0, h * 0.46, front);
  add(black('handles'), roundBlock(w * 0.3, 0.05, 0.004, 0.0015, 1), w * 0.24, h - 0.07, front + 0.001);
};
const vanity: Build = ([w, h, d], add) => {
  const top = h - 0.1, foot = 0.12, front = d / 2 - 0.03, tap = brass('handles');
  add(wooden('body'), roundBlock(w - 0.01, top - foot, d - 0.04, 0.012, 1), 0, (top + foot) / 2, -0.02);
  for (const x of row(w - 0.01, 2)) add(wooden('doors'), roundBlock(w / 2 - 0.014, top - foot - 0.04, 0.018, 0.005, 1), x, (top + foot) / 2 - 0.006, front + 0.008);
  add({ part: 'base', mat: 'paint-charcoal' }, block(w - 0.06, foot, d - 0.1), 0, foot / 2, -0.04);
  add(china('top', '#f2eee6'), roundBlock(w, 0.03, d, 0.008, 1), 0, top, 0);
  const r = Math.min(0.19, d * 0.38);
  add(china('basin'), turnedBody([[0, 0.012], [r * 0.63, 0.012], [r * 0.95, 0.078], [r, 0.1], [r * 0.92, 0.096], [r * 0.58, 0.028], [0, 0.024]], 44), 0, top, 0.03);
  add({ ...tap, above: true }, pipe([[0, top, -d / 2 + 0.05], [0, h + 0.17, -d / 2 + 0.05], [0, h + 0.21, -d / 2 + 0.11], [0, h + 0.16, -d / 2 + 0.18]], 0.01, 18));
};
const toilet: Build = ([w, h, d], add) => {
  const white = china('body', '#faf9f5'), front = d / 2 - 0.25;
  add(white, turnedBody([[0, 0], [0.11, 0], [0.12, 0.1], [0.17, 0.3], [0.185, 0.38], [0.18, 0.4], [0, 0.4]], 36).scale(1, 1, 1.25), 0, 0, front);
  add(white, rod(0.186, 0.186, 0.022, 40).scale(1, 1, 1.25), 0, 0.412, front);
  add(white, roundBlock(w, 0.36, 0.17, 0.03, 3), 0, h - 0.188, -d / 2 + 0.085);
  add(white, roundBlock(0.24, 0.42, 0.2, 0.03, 3), 0, 0.21, -d / 2 + 0.12);
  add(own(brass('body')), rod(0.02, 0.02, 0.012, 20), 0, h - 0.006, -d / 2 + 0.085);
};
/** `variant`: its pipe hangs on the wall at the left, at the right, or behind it. */
const shower: Build = ([w, h, d], add, variant) => {
  const x = 0.05 - (variant === 2 ? d : w) / 2, turn: Vec3 = [0, [0, Math.PI, -Math.PI / 2][variant], 0], pipes = own(brass('tray'));
  add(china('tray', '#eeece4'), block(w, 0.03, d), 0, 0.015, 0);
  add(own({ part: 'tray', mat: 'metal-brushed' }), block(w * 0.6, 0.004, 0.06), 0, 0.032, d / 2 - 0.14);
  add(pipes, pipe([[x, 1, 0], [x, h - 0.07, 0], [x + 0.11, h - 0.015, 0], [x + 0.25, h - 0.025, 0]], 0.011, 22), 0, 0, 0, turn);
  add(pipes, rod(0.11, 0.11, 0.014, 32).translate(x + 0.25, h - 0.04, 0), 0, 0, 0, turn);
};
/** The round of a mirror as thin or as thick as wanted, pressed into an oval. */
const mirror: Build = ([w, h, d], add) => {
  const oval = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.scale(1, h / w, 1), r = w / 2 - 0.014;
  add(brass('frame'), oval(new THREE.TorusGeometry(r, 0.014, 8, 56)), 0, h / 2, d / 2);
  add({ part: 'glass', mat: 'mirror' }, oval(rod(r, r, d * 0.4, 56).rotateX(Math.PI / 2)), 0, h / 2, d * 0.2);
};

// ---------- lamps ----------
const floorLamp: Build = ([w, h], add) => {
  add(black('base'), rod(0.14, 0.14, 0.02, 36), 0, 0.01, 0);
  add(black('base'), rod(0.011, 0.011, h - 0.12, 10), 0, (h - 0.12) / 2, 0);
  add({ ...cloth('shade', '#f6ead2'), glow: true }, shade(w / 2 - 0.06, w / 2, 0.27), 0, h - 0.27, 0);
};
/** Canes that cross each other around a shade. `outline`: radius and height, from below to above. */
function weave(outline: readonly (readonly [number, number])[], n: number): THREE.BufferGeometry {
  const steps = 12, position: number[] = [], index: number[] = [];
  for (const way of SIDES) for (let i = 0; i < n; i++) for (let k = 0; k <= steps; k++) {
    const t = (k / steps) * (outline.length - 1), j = Math.min(outline.length - 2, Math.floor(t)), [r, y] = [0, 1].map(c => outline[j]![c]! + (outline[j + 1]![c]! - outline[j]![c]!) * (t - j)), a = (i / n + (way * k) / steps / 6) * Math.PI * 2;
    if (k < steps) { const p = position.length / 3; index.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
    for (const side of SIDES) { const b = a + (side * 0.0022) / r!; position.push(Math.sin(b) * (r! + 0.0015), y!, Math.cos(b) * (r! + 0.0015)); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index); g.computeVertexNormals();
  return inMetres(g);
}
const pendant: Build = ([w, h], add) => {
  const cane: Stuff = { part: 'shade', mat: 'fabric-linen', color: '#c39a62' }, tall = 0.26;
  add(black('cord'), rod(0.004, 0.004, h - tall + 0.02, 6), 0, -(h - tall + 0.02) / 2, 0);
  add(black('cord'), rod(0.05, 0.05, 0.024, 24), 0, -0.012, 0);
  add(cane, turnedBody([[w / 2, 0], [w * 0.4, 0.12], [0.05, 0.24], [0.03, tall], [0.026, tall], [0.046, 0.236], [w * 0.4 - 0.004, 0.116], [w / 2 - 0.004, 0], [w / 2, 0]], 44), 0, -h, 0);
  add(own({ ...cane, color: '#7e5a30' }), weave([[w / 2, 0], [w * 0.4, 0.12], [0.05, 0.24]], 26), 0, -h, 0);
  add(own({ ...china('shade', '#fff0cf'), glow: true }), new THREE.SphereGeometry(0.055, 18, 12), 0, -h + 0.1, 0);
};
const tableLamp: Build = ([w, h], add) => {
  const r = w * 0.27, foot = h * 0.6;
  add(china('base', CLAY), turnedBody([[0, 0], [r * 0.73, 0], [r, foot * 0.16], [r * 0.93, foot * 0.4], [r * 0.4, foot * 0.68], [0.014, foot * 0.76], [0.014, foot], [0, foot]], 32));
  add({ ...cloth('shade', '#f4e6cc'), glow: true }, shade(w / 2 - 0.035, w / 2, h * 0.48), 0, h * 0.52, 0);
};

// ---------- decoration ----------
const rug: Build = ([w, h, d], add) => {
  const wide = w >= d, long = wide ? w : d, short = wide ? d : w, fringe = 0.056, body = long - 2 * fringe, n = Math.floor(short / 0.035), wool: Stuff = { part: 'rug', mat: 'carpet-cream' }, line: Stuff = { part: 'border', mat: 'carpet-grey', color: '#6e7f78' };
  /** The same for a rug that lies across. The pattern runs on from the wool to the lines. */
  const lay = (stuff: Stuff, along: number, tall: number, across: number, x: number, y: number, z: number): void => add(stuff, seenFrom(wide ? block(along, tall, across).translate(x, y, z) : block(across, tall, along).translate(z, y, x), 'above'));
  if (wide) add(wool, roundBlock(body, h - 0.002, short, 0.004, 1), 0, (h - 0.002) / 2, 0); else add(wool, roundBlock(short, h - 0.002, body, 0.004, 1), 0, (h - 0.002) / 2, 0);
  for (const [inset, thick] of [[0.1, 0.014], [0.145, 0.006]] as const) for (const side of SIDES) {
    lay(line, body - 2 * inset + thick, 0.003, thick, 0, h - 0.0015, side * (short / 2 - inset));
    lay(line, thick, 0.003, short - 2 * inset + thick, side * (body / 2 - inset), h - 0.0015, 0);
  }
  for (const side of SIDES) for (const z of row(short - 0.02, n)) lay(own({ ...wool, color: '#ede4d2' }), fringe, 0.004, 0.012, side * (body / 2 + fringe / 2), 0.002, z);
};

/** A flat shape on the sheet of a picture, `z` metres in front of the wall. */
const flat = (points: readonly (readonly [number, number])[], z: number): THREE.BufferGeometry => new THREE.ShapeGeometry(new THREE.Shape(points.map(p => new THREE.Vector2(...p)))).translate(0, 0, z);
/** A hill: a wave through three heights, filled down to the lower edge. */
function hill(w: number, low: number, left: number, middle: number, right: number, z: number): THREE.BufferGeometry {
  const wave = Array.from({ length: 17 }, (_, i) => { const t = i / 16; return [w * (t - 0.5), left * (1 - t) ** 2 + 2 * middle * t * (1 - t) + right * t * t] as const; });
  return flat([[-w / 2, low], [w / 2, low], ...[...wave].reverse()], z);
}
/** The frame and its sheet, with nothing painted on them. */
export const OWN_PICTURE = 2;
const picture: Build = ([w, h, d], add, variant) => {
  const sw = w - 0.05, sh = h - 0.05, paint = (color: string): Stuff => ({ part: 'picture', mat: 'paint-terracotta', color }), z = d - 0.004;
  add(wooden('frame'), block(w, h, d - 0.006), 0, h / 2, (d - 0.006) / 2);
  for (const x of SIDES) { add(wooden('frame'), block(0.02, h, d), x * (w / 2 - 0.01), h / 2, d / 2); add(wooden('frame'), block(w, 0.02, d), 0, h / 2 + x * (h / 2 - 0.01), d / 2); }
  add(china('border', '#f1e9da'), block(sw, sh, 0.002), 0, h / 2, z - 0.001);
  if (variant === OWN_PICTURE) return;
  if (variant === 0) {
    // a red sun over two hills
    add(paint('#9e3328'), new THREE.CircleGeometry(sw * 0.17, 40), sw * 0.12, h / 2 + sh * 0.16, z + 0.001);
    add(paint('#c79a63'), hill(sw, -sh / 2, -sh * 0.12, sh * 0.02, -sh * 0.06, z + 0.0015), 0, h / 2, 0);
    add(paint(DUSK), hill(sw, -sh / 2, -sh * 0.32, -sh * 0.2, -sh * 0.26, z + 0.002), 0, h / 2, 0);
  } else {
    // an arch beside a dark board
    add(paint('#2f4b44'), flat([[-0.32, -0.3], [-0.04, -0.3], [-0.04, 0.3], [-0.32, 0.3]].map(([x, y]) => [x! * sw, y! * sh] as const), z + 0.001), 0, h / 2, 0);
    const arch = Array.from({ length: 21 }, (_, i) => { const a = (Math.PI * i) / 20; return [sw * (0.12 + 0.2 * Math.cos(a)), sw * 0.2 * Math.sin(a)] as const; });
    add(paint(CLAY), flat([[-0.08 * sw, -0.3 * sh], [0.32 * sw, -0.3 * sh], ...arch], z + 0.0015), 0, h / 2, 0);
  }
};

const GREENS: Stuff[] = [{ part: 'leaves', mat: 'leaf-green' }, { part: 'leaves', mat: 'leaf-dark' }, { part: 'leaves', mat: 'leaf-green', color: '#7b9d59' }];
const earth: Stuff = { part: 'soil', mat: 'paint-charcoal', color: '#4a3728' }, bark: Stuff = own({ part: 'leaves', mat: 'walnut', color: '#7a5b3c' });
/** Three stems with broad leaves in a pot. */
const bush: Build = ([w, h], add) => {
  const throws = dice(12), r = Math.min(0.18, w * 0.26), top = 0.33, k = r / 0.18;
  add(china('pot', '#d8cdb8'), turnedBody([[0, 0], [0.13 * k, 0], [0.17 * k, 0.3], [r, top], [0.155 * k, top], [0.15 * k, 0.28], [0, 0.28]], 40));
  add(earth, rod(0.15 * k, 0.15 * k, 0.02, 28), 0, 0.28, 0);
  for (let s = 0; s < 3; s++) {
    const a = s * 2.1 + throws(), high = h * (0.72 + throws() * 0.24), lean = 0.12 + throws() * 0.12, x = Math.cos(a) * lean, z = Math.sin(a) * lean;
    add(bark, pipe([[x * 0.2, 0.28, z * 0.2], [x * 0.6, 0.28 + (high - 0.28) * 0.5, z * 0.6], [x * 1.4, high, z * 1.4]], 0.012, 8));
    for (let i = 0; i < 15; i++) {
      const t = 0.3 + (0.7 * i) / 14, long = (0.17 + throws() * 0.1) * (w / 0.8);
      add(GREENS[Math.floor(throws() * 3)]!, leaf(long, long * 0.62, 0.45, 5), x * (0.2 + 1.2 * t), 0.28 + (high - 0.28) * t, z * (0.2 + 1.2 * t), [-0.75 - t * 0.35 + throws() * 0.5, i * 2.4 + a, 0]);
    }
  }
};
/** A young palm in a pot of clay: the outer fronds bend down to all sides, the inner ones still stand. */
const palm: Build = ([w, h], add) => {
  const throws = dice(6), r = w * 0.29, k = r / 0.345, rim = Math.min(0.5 * k, h * 0.24), top = h * 0.56, crown = h - top, fronds = 26;
  add({ part: 'pot', mat: 'ceramic-plain', color: CLAY }, turnedBody([[0, 0], [0.26 * k, 0], [0.33 * k, rim * 0.9], [r, rim], [0.3 * k, rim], [0.29 * k, rim * 0.86], [0, rim * 0.86]], 44));
  add(earth, rod(0.29 * k, 0.29 * k, 0.02, 32), 0, rim * 0.87, 0);
  for (let i = 0; i < 9; i++) { const t = i / 8; add({ ...bark, color: i % 2 ? '#7c5e41' : '#6a4e34' }, rod(0.085 - 0.014 * t, 0.066 - 0.012 * t, (top - rim) / 8, 12), 0, rim + (top - rim) * t, 0, [0, i * 0.7, 0]); }
  for (let i = 0; i < fronds; i++) {
    const t = i / (fronds - 1), green = GREENS[i % 3]!, reach = (w / 2) * (1 - 0.35 * t) * (0.9 + throws() * 0.1), tip = crown * (1.15 * t - 0.62), bow = [reach * (0.62 - 0.3 * t), crown * (0.42 + 0.75 * t)] as const;
    const at = (s: number): Vec3 => [0, 2 * s * (1 - s) * bow[1] + s * s * tip, 2 * s * (1 - s) * bow[0] + s * s * reach];
    const frond = [pipe(Array.from({ length: 9 }, (_, n) => at(n / 8)), 0.006, 8)];
    for (let n = 2; n <= 19; n++) {
      const s = n / 20, p = at(s), q = at(s + 0.02), slope = Math.atan2(q[1] - p[1], q[2] - p[2]), blade = w * 0.26 * Math.sin(Math.PI * (0.16 + 0.76 * s));
      for (const side of SIDES) frond.push(put(leaf(blade, 0.03, 0.18, 2), ...p, [-slope + 0.12, side * (1.05 - 0.45 * s), 0]));
    }
    add(green, joined(frond), 0, top, 0, [0, i * 2.399, 0]);
  }
};
/** A small pot under long leaves: some hang to all sides, others stand. They start just below the rim, steep enough to clear it. */
const herbs: Build = (size, add) => {
  const throws = dice(2), pot = size[1] * 0.36, soil = pot * 0.95, r = Math.min(size[0], size[2]) * 0.27, wide = size[0] * 0.1;
  add({ part: 'pot', mat: 'paint-terracotta' }, turnedBody([[0, 0], [r * 0.74, 0], [r * 0.96, pot * 0.9], [r, pot], [r * 0.86, pot], [r * 0.84, soil], [0, soil]], 32));
  for (const [mat, color, up, bend] of [['leaf-green', '#76a058', [0.75, 1.05], 0.75], ['leaf-dark', '#5d8a47', [1.15, 1.5], 0.35]] as const) blades(add, { part: 'leaves', mat, color }, 14, size, throws, () => [0, soil, 0], wide, up, bend);
};
const planter: Build = (size, add) => {
  const [w, h, d] = size, throws = dice(22), box = Math.min(0.38, h * 0.55), at = (margin: number, up: number): Vec3 => [(throws() - 0.5) * (w - margin), box + up, (throws() - 0.5) * (d - margin)];
  add({ part: 'pot', mat: 'paint-terracotta', color: '#cdb58d' }, roundBlock(w, box, d, 0.02), 0, box / 2, 0);
  add(earth, block(w - 0.06, 0.01, d - 0.06), 0, box + 0.002, 0);
  for (const [mat, color] of [['leaf-green', '#7e9a6a'], ['leaf-dark', '#5f8450'], ['leaf-green', '#93a877']] as const) blades(add, { part: 'leaves', mat, color }, Math.round(w * 32), size, throws, () => at(0.14, 0), 0.028, [0.75, 1.45], 0.35);
  for (let i = 0; i < w * 9; i++) add(own({ part: 'leaves', mat: 'paint-terracotta', color: '#b8402f' }), new THREE.SphereGeometry(0.019, 8, 6), ...at(0.14, (h - box) * (0.5 + throws() * 0.38)));
};

const SHAPES: Record<string, Build> = {
  'sofa-3': sofa, 'sofa-2': sofa, armchair, majlis, 'dining-chair': chair,
  'coffee-table-round': (size, add, variant) => (size[0] < 0.7 ? tray : stoneTable)(size, add, variant),
  'dining-table': longTable, 'dining-table-round': roundTable, desk, 'side-table': sideTable,
  'bed-single': bed, 'bed-double': bed, 'bed-king': bed, nightstand,
  'wardrobe-2': wardrobe, 'wardrobe-3': wardrobe, chest, bookshelf, 'tv-unit': tvUnit,
  'base-cabinet': kitchen, 'base-cabinet-wide': counter, fridge, cooker, 'washing-machine': washer, vanity, mirror, toilet, shower,
  'floor-lamp': floorLamp, pendant, 'table-lamp': tableLamp, rug, 'art-frame': picture,
  plant: (size, add, variant) => (size[1] >= 1.8 ? palm : bush)(size, add, variant), 'plant-small': herbs, planter,
};
/** The pieces that have a soft shape, and two fixtures of the bathroom. */
export const SOFT: readonly string[] = Object.keys(SHAPES);

/** Makes a shape exactly as large as its piece. The bodies come close to that, but a leaning cushion or a leaf ends where it likes. */
function fit(parts: ShapePart[], [w, h, d]: Size, stand: 'floor' | 'wall' | 'ceiling'): void {
  const is = new THREE.Box3(), low = new THREE.Vector3(-w / 2, stand === 'ceiling' ? -h : 0, stand === 'wall' ? 0 : -d / 2);
  for (const { above, geometry } of parts) if (!above) { geometry.computeBoundingBox(); is.union(geometry.boundingBox!); }
  const has = is.getSize(new THREE.Vector3()), by = new THREE.Vector3(w / has.x, h / has.y, d / has.z);
  for (const { geometry } of parts) {
    geometry.translate(-is.min.x, -is.min.y, -is.min.z).scale(by.x, by.y, by.z).translate(low.x, low.y, low.z);
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  }
}

/** The soft shape of a piece, or null when it only has the plain one of the catalogue. Bodies that belong to one part and look the same are one. */
export function softShape(id: string, size: Vec3, variant = 0): ShapePart[] | null {
  if (!Object.hasOwn(SHAPES, id)) return null;
  const groups = new Map<string, { stuff: Stuff; bodies: THREE.BufferGeometry[] }>();
  SHAPES[id]!(size, (stuff, body, x = 0, y = 0, z = 0, turn) => {
    const key = JSON.stringify(stuff), group = groups.get(key) ?? { stuff, bodies: [] };
    group.bodies.push(put(body, x, y, z, turn));
    groups.set(key, group);
  }, variant);
  const parts = [...groups.values()].map(({ stuff, bodies }) => ({ ...stuff, geometry: joined(bodies) }));
  fit(parts, size, catalogById.get(id)?.stand ?? 'floor');
  return parts;
}
