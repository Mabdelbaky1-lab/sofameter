// Where the leaves of a door are. The 3D door, the walker's collision and the drawn plan all use these numbers.
import type { Door, Vec2 } from '../plan/home.ts';

/** Width of the frame on each side of a door. */
export const DOOR_FRAME = 0.05;
/** How far a leaf swings open, in radians. */
export const DOOR_ANGLE = (88 * Math.PI) / 180;
/** 0 is closed and 1 is as far as people open a door. This is a little more: the leaf stands at a right angle to the wall. */
export const RIGHT_ANGLE = Math.PI / 2 / DOOR_ANGLE;

export interface DoorLeaf {
  /** The hinge: on the face of the wall on the side the leaf swings to. */
  hinge: Vec2;
  /** Unit vector from the hinge along the closed leaf. */
  along: Vec2;
  /** Unit vector from the wall to the side the leaf swings to. */
  into: Vec2;
  width: number;
}

const at = (door: Door, s: number, a: number): Vec2 => (door.axis === 'x' ? [s, a] : [a, s]);

/** The leaves of a door on hinges: one, or two for wide doors. Sliding doors have panels, see slidingPanels(). */
export function doorLeaves(door: Door): DoorLeaf[] {
  if (door.kind !== 'swing') return [];
  const face = door.swingTo > 0 ? door.faceB : door.faceA;
  const into = at(door, 0, door.swingTo);
  const free = door.width - 2 * DOOR_FRAME - 0.01;
  const leaf = (atStart: boolean, width: number): DoorLeaf => ({
    hinge: at(door, atStart ? door.s0 + DOOR_FRAME : door.s1 - DOOR_FRAME, face),
    along: at(door, atStart ? 1 : -1, 0), into, width,
  });
  return door.leaves === 2 ? [leaf(true, free / 2 - 0.002), leaf(false, free / 2 - 0.002)] : [leaf(door.hinge === 's0', free)];
}

/** How far the two panels of a wide sliding door overlap when it is shut, and what is left of a narrow one that is pushed aside, in metres. */
const OVERLAP = 0.06, PUSHED = 0.08;

/** From where to where the panels of a sliding door reach along the wall when it is open by this much, the one at the hinge first. A wide door
 *  has two: the first one stays, the other one goes in front of it. A narrow one is pushed together at the hinge, so that people get through. */
export function slidingPanels(door: Door, open: number): [from: number, to: number][] {
  const s0 = door.s0 + DOOR_FRAME, s1 = door.s1 - DOOR_FRAME, all = s1 - s0, isFirst = door.hinge === 's0';
  const from = (gone: number, width: number): [number, number] => (isFirst ? [s0 + gone, s0 + gone + width] : [s1 - gone - width, s1 - gone]);
  if (door.leaves === 1) return [from(0, all + (PUSHED - all) * open)];
  const width = (all + OVERLAP) / 2;
  return [from(0, width), from((all - width) * (1 - open), width)];
}

/** Rotation around the vertical axis that turns the x axis of an object into this direction on the plan. */
export const angleOf = (direction: Vec2): number => Math.atan2(-direction[1], direction[0]);

/** Direction of a leaf that is open by this much: 0 = closed, 1 = fully open. */
export function leafDirection(leaf: DoorLeaf, open: number): Vec2 {
  const c = Math.cos(DOOR_ANGLE * open), s = Math.sin(DOOR_ANGLE * open);
  return [leaf.along[0] * c + leaf.into[0] * s, leaf.along[1] * c + leaf.into[1] * s];
}
