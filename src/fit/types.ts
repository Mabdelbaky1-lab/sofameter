// The question "will it get in?" as plain data. All lengths are centimetres, seen from above:
// x to the right, y downwards. Angles are degrees; 0 = the long side of the footprint lies along x.

/** left, top, right, bottom */
export type Rect = [number, number, number, number];

/** Ways to hold the piece: as it stands, lying on its back, standing on its end. */
export type Pose = 'flat' | 'back' | 'end';
export const POSES: readonly Pose[] = ['flat', 'back', 'end'];

export interface Piece { length: number; depth: number; height: number }

export interface FloorPart {
  rect: Rect;
  /** Height of the ceiling, or of the door head for a door opening. */
  top: number;
  name?: string;
}

export interface Problem {
  id: string;
  /** Rectangles that touch or overlap. Everything outside them is wall. */
  floor: FloorPart[];
  /** The piece starts somewhere inside these rectangles, in any allowed pose and direction. */
  start: Rect[];
  /** It has arrived when it stands "flat" inside these rectangles, in any direction. */
  goal: Rect[];
  piece: Piece;
  poses: Pose[];
}

/** One picture of the film: where the centre of the piece is, how it is turned and how it is held. */
export interface Position { x: number; y: number; angle: number; pose: Pose }
