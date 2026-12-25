// The route as a film in three dimensions: where is the piece after so many seconds, and how is it turned? Plain numbers, for
// any 3D library. The piece stays where the solver has checked that there is room: it glides from stop to stop in a straight
// line and turns evenly, and where it is tipped over it turns around its middle, with the lowest edge on the floor.
import type { Piece, Pose, Position } from './types.ts';
import { RAD } from './walls.ts';

export type Quaternion = [x: number, y: number, z: number, w: number];

export interface Picture {
  /** The middle of the piece: x and y of the plan, and how high it is above the floor. Centimetres. */
  x: number; y: number; up: number;
  /**
   * How it is turned, for a scene in which the x of the plan goes along X, its y along Z, and Y points up, as in three.js.
   * Without any turn the length of the piece lies along X, its height along Y and its depth along Z, with the front towards +Z.
   */
  turned: Quaternion;
}

export interface Film {
  seconds: number;
  /** The picture at this second. Before the beginning and after the end it stands still. */
  at(second: number): Picture;
}

/** Centimetres and degrees per second, and seconds for tipping it over once. */
const WALK = 90, TURN = 45, TIP = 1.5;

const HALF = Math.SQRT1_2;
const HELD: Record<Pose, Quaternion> = { flat: [0, 0, 0, 1], back: [-HALF, 0, 0, HALF], end: [0, 0, HALF, HALF] };

/** First as it is held, then turned on the floor. */
function turnedAt({ angle, pose }: Position): Quaternion {
  const [x, y, z, w] = HELD[pose], sin = Math.sin(-angle * RAD / 2), cos = Math.cos(-angle * RAD / 2);
  return [cos * x + sin * z, cos * y + sin * w, cos * z - sin * x, cos * w - sin * y];
}

/** From one direction to the other by the shortest turn, evenly. */
function turnedBetween(p: Quaternion, q: Quaternion, t: number): Quaternion {
  const dot = p.reduce((sum, v, k) => sum + v * q[k], 0), half = Math.acos(Math.min(1, Math.abs(dot)));
  if (half < 1e-9) return p;
  const a = Math.sin((1 - t) * half) / Math.sin(half), b = Math.sign(dot) * Math.sin(t * half) / Math.sin(half);
  return p.map((v, k) => a * v + b * q[k]) as Quaternion;
}

/** undefined: there is no route to show. */
export function filmOf(route: readonly Position[], { length, depth, height }: Piece): Film | undefined {
  if (!route.length) return undefined;
  const ends = [0];
  for (let i = 1; i < route.length; i++) {
    const p = route[i - 1], q = route[i];
    ends.push(ends[i - 1] + (p.pose === q.pose ? Math.max(Math.hypot(q.x - p.x, q.y - p.y) / WALK, Math.abs(q.angle - p.angle) / TURN) : TIP));
  }
  const seconds = ends[ends.length - 1];
  const at = (second: number): Picture => {
    const now = Math.min(seconds, Math.max(0, second)), i = Math.max(1, ends.findIndex(end => end >= now));
    const p = route[i - 1], q = route[i] ?? p, t = ends[i] > ends[i - 1] ? (now - ends[i - 1]) / (ends[i] - ends[i - 1]) : 0;
    const turned = p.pose === q.pose ? turnedAt({ ...p, angle: p.angle + (q.angle - p.angle) * t }) : turnedBetween(turnedAt(p), turnedAt(q), t);
    // half of what the three sides reach upwards: so the lowest corner is on the floor
    const [x, y, z, w] = turned, reach = length * Math.abs(2 * (x * y + w * z)) + height * Math.abs(1 - 2 * (x * x + z * z)) + depth * Math.abs(2 * (y * z - w * x));
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, up: reach / 2, turned };
  };
  return { seconds, at };
}
