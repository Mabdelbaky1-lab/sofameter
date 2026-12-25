// A home as the 3D scene, the walker and the furniture need it: everything that can be worked out from a plan.
// Nothing here is ever saved. All lengths are metres; x is east, the second number of a point is south.
import type { DoorKind, FixtureKind, Rect, RoomUse, Side } from './types.ts';
import type { Lang } from './words.ts';

export type Vec2 = [number, number];
export type Names = Record<Lang, string>;

export interface WallOpening {
  id: string;
  type: 'door' | 'window';
  /** Along the wall, measured from the wall's first point. */
  s0: number;
  s1: number;
  /** Lower and upper edge. */
  z0: number;
  z1: number;
}

/** One side of a room, seen from inside the room. Where a yard goes past the house, a side is several walls: each one has one height. */
export interface WallFace {
  /** Stable name such as "living.wall.north" or "living.wall.north-2"; paint is stored under it. */
  id: string;
  room: string;
  side: Side;
  /** Position of this side in the room's outline, for an editor that moves walls. */
  edge: number;
  a: Vec2;
  b: Vec2;
  length: number;
  height: number;
  /** Unit vector from the wall into the room. */
  inward: Vec2;
  /** The parts where there really is a wall. Where two rooms are open to each other there is none. */
  spans: [number, number][];
  openings: WallOpening[];
}

/** A railing around a balcony, or the invisible edge of a terrace that keeps the walker in. */
export interface Rail { id: string; rect: Rect; height: number; visible: boolean }

export interface Room {
  id: string;
  use: RoomUse;
  names: Names;
  outdoor: boolean;
  /** Clockwise on the drawing. */
  polygon: Vec2[];
  /** Every rectangle that fits into the room and cannot grow. They overlap; used to keep furniture inside. */
  rects: Rect[];
  /** Square metres of clear floor. */
  area: number;
  bounds: Rect;
  /** Metres; null for balconies and terraces. */
  ceiling: number | null;
  floorLevel: number;
  /** The part of the room with the most space; the name stands in its middle. */
  labelRect: Rect;
  labelPos: Vec2;
  walls: WallFace[];
  rails: Rail[];
}

export interface Ring { exterior: Vec2[]; holes: Vec2[][] }

/** A box of wall above a door, or above and below a window; or the strip of floor under a door. */
export interface Block { id: string; kind: 'lintel' | 'sill' | 'threshold'; rect: Rect; z0: number; z1: number }

export interface Structure {
  /** Top of the walls. */
  height: number;
  /** Full-height walls, seen from above, without the openings. */
  rings: Ring[];
  blocks: Block[];
  /** The same walls as plain rectangles that block the walker. Windows count as wall, doors do not. */
  solids: Rect[];
  /** The lower walls around a courtyard, without the openings, and their height. */
  yard: Rect[];
  yardHeight: number;
}

export interface Door {
  id: string;
  names: Names;
  kind: DoorKind;
  /** x: the wall runs along x, its faces are at y = faceA and faceB. y: the other way round. */
  axis: 'x' | 'y';
  faceA: number;
  faceB: number;
  s0: number;
  s1: number;
  width: number;
  height: number;
  hinge: 's0' | 's1';
  /** Which way the leaf swings: 1 = towards larger coordinates (east or south), -1 = towards smaller ones. */
  swingTo: 1 | -1;
  /** 2 for wide doors, on hinges as well as sliding. */
  leaves: 1 | 2;
  /** Leads out of the home. */
  exterior: boolean;
  /** The rooms beyond faceA and faceB; null = outside. */
  rooms: [string | null, string | null];
}

export interface Window {
  id: string;
  names: Names;
  axis: 'x' | 'y';
  faceA: number;
  faceB: number;
  s0: number;
  s1: number;
  width: number;
  sill: number;
  head: number;
  rooms: [string | null, string | null];
}

export interface Fixture {
  id: string;
  kind: FixtureKind;
  names: Names;
  room: string;
  rect: Rect;
  back: Side;
  height: number;
}

/** The small floor in front of an outside door, so that the walker can step out but not wander off. */
export interface Landing { id: string; rect: Rect; barriers: Rect[] }

export interface Home {
  name: string;
  /** Usual ceiling height, for places without a room. */
  ceiling: number;
  rooms: Room[];
  doors: Door[];
  windows: Window[];
  fixtures: Fixture[];
  structure: Structure;
  landings: Landing[];
  start: { position: Vec2; yaw: number };
  /** Everything including walls and balconies. An empty plan gets a small default area. */
  bounds: Rect;
  center: Vec2;
  /** Distance from the centre to the farthest corner. */
  radius: number;
  /** Clear floor in square metres. */
  area: { indoor: number; outdoor: number };
  roomsById: Map<string, Room>;
  doorsById: Map<string, Door>;
  windowsById: Map<string, Window>;
  facesById: Map<string, WallFace>;
}
