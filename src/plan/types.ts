// The plan of a home, exactly as people save and load it.
//
// Every length is a whole number of centimetres. x grows to the right (east), y grows downwards (south),
// as on a drawing; "up" on the drawing is north. Nothing in this file is derived: areas, wall bodies,
// neighbours and so on are worked out by derive.ts and never stored.
//
// The files in src/plan/ use no browser features and no packages, and only TypeScript that Node can strip,
// so `node --test` runs them as they are.

export const PLAN_FORMAT = 'home-plan';
export const PLAN_VERSION = 1;

/** A point on the drawing: [x, y] in whole centimetres. */
export type Point = [number, number];
/** left, top, right, bottom. In centimetres inside src/plan/, in metres in a derived home. */
export type Rect = [number, number, number, number];
export type Side = 'north' | 'east' | 'south' | 'west';

export const ROOM_USES = [
  'living', 'dining', 'kitchen', 'bedroom', 'bathroom', 'hall', 'guest', 'study', 'laundry', 'storage',
  'balcony', 'terrace', 'other', 'entrance', 'kids', 'courtyard',
] as const;
export type RoomUse = (typeof ROOM_USES)[number];

export const DOOR_KINDS = ['swing', 'slide', 'open'] as const;
/** swing = on hinges, slide = sliding glass, open = a passage without a door leaf. */
export type DoorKind = (typeof DOOR_KINDS)[number];

export const FIXTURE_KINDS = ['toilet', 'basin', 'kitchen-sink', 'shower', 'bathtub'] as const;
export type FixtureKind = (typeof FIXTURE_KINDS)[number];

export const SIDES = ['north', 'east', 'south', 'west'] as const;

export interface PlanRoom {
  id: string;
  /** Any language. Without a name the app shows the name of the use in the reader's language. */
  name?: string;
  use: RoomUse;
  /** The clear inner size, corner by corner: what a tape measure gives. Right angles only. */
  corners: Point[];
  /** Only when it differs from the ceiling of the home. */
  ceiling?: number;
  /** The sides whose length a person typed: side 0 runs from the first corner to the second, and so on. See typed.ts. */
  typed?: number[];
}

export interface PlanDoor {
  id: string;
  kind: DoorKind;
  /** The two ends of the opening, on the line of the wall. */
  from: Point;
  to: Point;
  height: number;
  /** The end with the hinges. Only used by "swing". */
  hinge: 'from' | 'to';
  /** The side the door leaf opens to. Only used by "swing". */
  opens: Side;
  /** What a tape measures between the open leaf and the frame opposite. Missing: nobody has measured it. */
  clearWidth?: number;
}

export interface PlanWindow {
  id: string;
  from: Point;
  to: Point;
  /** Lower and upper edge of the glass, measured from the floor. */
  sill: number;
  top: number;
}

export interface PlanFixture {
  id: string;
  kind: FixtureKind;
  /** The corner nearest to the top left of the drawing. */
  corner: Point;
  /** Size along x and along y, as it stands on the drawing. */
  size: Point;
  /** The side that stands against the wall. */
  back: Side;
}

/** One long size, measured across several rooms. Both ends lie on walls, on one line along x or y. See checks.ts. */
export interface PlanCheck {
  id: string;
  from: Point;
  to: Point;
  /** What the tape said. */
  cm: number;
}

export interface PlanStart {
  at: Point;
  /** Compass direction in degrees: 0 = north, 90 = east, 180 = south, 270 = west. */
  look: number;
}

export interface Plan {
  name: string;
  /** Height of the ceilings. */
  ceiling: number;
  walls: {
    /** Thickness of the walls around the home. */
    outer: number;
    /** The gap an editor leaves between two rooms. What gets built is the real gap: up to 60 cm between two rooms is one wall. */
    inner: number;
  };
  rooms: PlanRoom[];
  doors: PlanDoor[];
  windows: PlanWindow[];
  fixtures: PlanFixture[];
  checks?: PlanCheck[];
  /** Where the walk starts. Without it, the walk starts just inside the front door. */
  start?: PlanStart;
}

/** Limits. They keep plans buildable and stop a hostile file from freezing the page. */
export const LIMITS = {
  fileChars: 60_000_000,        // a saved home may carry pictures and models
  rooms: 60,
  corners: 40,                  // per room
  allCorners: 400,              // all rooms together
  openings: 200,                // doors; and as many windows
  fixtures: 80,
  checks: 40,
  nameLength: 60,
  coordinate: 10_000,           // 100 m from the origin in every direction
  extent: 6_000,                // the whole home
  roomSide: 60,                 // narrowest room
  wall: [5, 60],
  ceiling: [200, 600],
  doorWidth: [50, 600],
  doorHeight: [180, 400],
  clearWidth: [30, 600],
  checkLength: [30, 6_000],
  windowWidth: [20, 1_000],
  windowHeight: [20, 500],      // from the sill to the top
  fixtureSide: [20, 400],
} as const;

/** Under the open sky: no ceiling, and the floor lies a little lower. */
export const isOutdoor = (use: RoomUse): boolean => use === 'balcony' || use === 'terrace' || use === 'courtyard';
/** Rooms with walls around them. A courtyard has them although it is outdoors. */
export const hasWalls = (use: RoomUse): boolean => use !== 'balcony' && use !== 'terrace';

export function emptyPlan(name = ''): Plan {
  return { name, ceiling: 270, walls: { outer: 20, inner: 10 }, rooms: [], doors: [], windows: [], fixtures: [] };
}

// ---------- problems ----------

export type IssueLevel = 'error' | 'warning';

/**
 * One problem in a plan. It holds facts, not sentences: messages.ts turns it into plain English or Arabic.
 * error = the plan cannot be used like this; warning = it works, but something is probably not meant that way.
 */
export interface Issue {
  code: IssueCode;
  level: IssueLevel;
  /** Ids of the rooms, doors, windows and fixtures concerned, so that a drawing can mark them. */
  ids: string[];
  /** The place in the file, for problems of form, for example "rooms[2].corners[0]". */
  path?: string;
  data?: Record<string, string | number>;
}

export type IssueCode =
  // the file
  | 'not-json' | 'too-big' | 'not-a-plan' | 'no-version' | 'newer-version'
  | 'missing' | 'wrong-type' | 'not-whole' | 'out-of-range' | 'unknown-choice' | 'unknown-field'
  | 'bad-id' | 'duplicate-id' | 'too-many' | 'more-problems'
  // rooms
  | 'no-rooms' | 'outline-corners' | 'outline-slanted' | 'outline-crosses' | 'room-small' | 'rooms-overlap'
  | 'wall-thin' | 'home-large' | 'room-closed' | 'outdoor-open'
  // doors and windows
  | 'opening-slanted' | 'opening-off-wall' | 'opening-past-end' | 'opening-width' | 'openings-overlap'
  | 'opening-high' | 'opening-over-yard' | 'window-flat' | 'window-inside' | 'door-direction' | 'clear-wide'
  // typed sizes and long sizes
  | 'typed-lost' | 'clear-lost' | 'check-off'
  // fixtures and start
  | 'fixture-outside' | 'fixtures-overlap' | 'start-outside'
  // furniture, paint and pictures: always warnings, because a home can be shown without them
  | 'left-out' | 'unknown-item' | 'unknown-material' | 'unknown-surface' | 'bad-picture';
