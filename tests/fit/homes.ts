// Invented homes for the tests: small problems with an answer that can be worked out by hand, and one whole plan.
import type { Plan, PlanDoor, Point, Side } from '../../src/fit/plan-grid.ts';
import type { FloorPart, Piece, Pose, Problem } from '../../src/fit/types.ts';

/** Two halls of the same width that meet at a right angle. */
export const corner = (width: number, piece: Piece, poses: Pose[] = ['flat']): Problem => ({
  id: 'corner', piece, poses,
  floor: [{ rect: [0, 0, 700, width], top: 250, name: 'first hall' }, { rect: [0, 0, width, 700], top: 250, name: 'second hall' }],
  start: [[300, 0, 700, width]], goal: [[0, 300, width, 700]],
});

/** Two rooms side by side with a door in the wall between them. */
export const twoRooms = (piece: Piece, poses: Pose[], { door = 86, head = 205, ceiling = 270 } = {}): Problem => ({
  id: 'two rooms', piece, poses,
  floor: [
    { rect: [0, 0, 400, 400], top: ceiling, name: 'left room' }, { rect: [400, 120, 415, 120 + door], top: head, name: 'door' },
    { rect: [415, 0, 815, 400], top: ceiling, name: 'right room' },
  ],
  start: [[0, 0, 400, 400]], goal: [[415, 0, 815, 400]],
});

/** A hall with rows of thin pillars, a hard case for the search: everywhere there are many ways to squeeze through. */
export function pillars(rows: number): Problem {
  const pitch = 150, thick = 15, size = (rows + 1) * pitch, floor: FloorPart[] = [];
  for (let y = 0; y < size; y += pitch) {
    floor.push({ rect: [0, y, size, y + pitch - thick], top: 400 });
    if (y + pitch < size) for (let x = 0; x < size; x += pitch) floor.push({ rect: [x, y + pitch - thick, x + pitch - thick, y + pitch], top: 400 });
  }
  return {
    id: 'pillars', floor, start: [[0, 0, size, pitch - thick]], goal: [[0, size - pitch, size, size - thick]],
    piece: { length: 300, depth: 100, height: 90 }, poses: ['flat', 'back', 'end'],
  };
}

const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const swing = (id: string, from: Point, to: Point, hinge: 'from' | 'to', opens: Side, height = 210): PlanDoor => ({ id, kind: 'swing', from, to, height, hinge, opens });

/**
 * A flat of 12 x 12 m with ten rooms, in the format of the planner. From the front door in the south a hall leads north to a
 * corridor in front of the bedrooms. The door of the store opens into the corridor.
 */
export const flat = (): Plan => ({
  ceiling: 280,
  walls: { outer: 20 },
  rooms: [
    { id: 'hall', use: 'hall', corners: [[20, 400], [1180, 400], [1180, 520], [630, 520], [630, 1180], [500, 1180], [500, 520], [20, 520]] },
    { id: 'living', use: 'living', corners: box(20, 810, 490, 1180) },
    { id: 'dining', use: 'dining', corners: box(20, 530, 490, 800) },
    { id: 'kitchen', use: 'kitchen', corners: box(640, 710, 1180, 1180) },
    { id: 'store', use: 'storage', corners: box(640, 530, 800, 700) },
    { id: 'bath', use: 'bathroom', corners: box(810, 530, 1180, 700), ceiling: 240 },
    { id: 'bed1', use: 'bedroom', corners: box(20, 20, 400, 390) },
    { id: 'bed2', use: 'bedroom', corners: box(410, 20, 790, 390) },
    { id: 'study', use: 'study', corners: box(800, 20, 1180, 390) },
    { id: 'balcony', use: 'balcony', corners: box(-150, 850, 0, 1150) },
  ],
  doors: [
    swing('front', [510, 1200], [610, 1200], 'from', 'north'),
    swing('living-door', [490, 900], [490, 1000], 'to', 'west'),
    { id: 'passage', kind: 'open', from: [150, 800], to: [350, 800], height: 230, hinge: 'from', opens: 'north' },
    swing('kitchen-door', [630, 800], [630, 890], 'from', 'east'),
    swing('store-door', [680, 520], [760, 520], 'from', 'north', 200),
    swing('bath-door', [900, 520], [980, 520], 'from', 'south'),
    swing('bed1-door', [250, 390], [340, 390], 'from', 'north'),
    swing('bed2-door', [560, 390], [650, 390], 'from', 'north'),
    swing('study-door', [1080, 390], [1170, 390], 'to', 'north'),
    { id: 'balcony-door', kind: 'slide', from: [0, 900], to: [0, 1100], height: 220, hinge: 'from', opens: 'west' },
  ],
  windows: [], fixtures: [
    { corner: [1120, 710], size: [60, 470] },   // the kitchen
    { corner: [1010, 620], size: [170, 80] },   // the bathtub
    { corner: [820, 645], size: [40, 55] },     // the toilet
  ],
});
