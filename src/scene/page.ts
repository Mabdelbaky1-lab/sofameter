// What the page and the film may ask of the 3D picture. The class Studio has all of it. Points are plan centimetres [x, y],
// heights are centimetres, angles are degrees, times are seconds.
import type * as THREE from 'three';
import type { FurnitureItem } from '../design/types.ts';
import type { Insets } from './studio.ts';

export type XY = readonly [number, number];

export interface CameraState {
  /** The point of the floor in the middle of the free part of the picture. */
  at: [number, number];
  /** 0 = from the south, 90 = from the east. */
  azimuth: number;
  /** 90 = from straight above. */
  elevation: number;
  /** How far away. */
  distance: number;
}

/** A yellow (or red) tape that lies in the picture. Its sign is drawn by the page, see toScreen(). */
export interface Tape { from: XY; to: XY; height?: number; tone: 'measure' | 'wrong' }
/** The outline of a piece on the floor. */
export interface Outline { at: XY; size: readonly [number, number]; /** As the turn of a piece. */ angle: number; tone: 'measure' | 'wrong'; filled?: boolean }

export interface WalkSettings {
  way: 'click' | 'game' | 'thumbs';
  eye: number;
  /** Times the usual speed. */
  speed: number;
  look: number;
  steps: boolean;
  /** Half the width of the walker, centimetres. */
  body: number;
}

export interface PageStudio {
  camera(): CameraState;
  /** False when somebody took hold of the picture on the way. With 0 seconds it is a cut. */
  moveCamera(to: Partial<CameraState>, seconds: number): Promise<boolean>;
  /** The camera from which all these points can be seen in the part of the picture that the insets leave free. `height`: also what stands
   *  there up to this height, for a room about 260 for its walls. */
  cameraFor(points: readonly XY[], look: { azimuth: number; elevation: number; height?: number }, insets?: Insets): CameraState;
  setTapes(tapes: readonly Tape[]): void;
  setOutlines(outlines: readonly Outline[]): void;
  /** Walks to a point of the floor by itself. False when no way leads there. */
  glideTo(point: XY): boolean;
  /** A button that is held down: 1 = walk ahead, -1 = back, 0 = stop. */
  hold(way: -1 | 0 | 1): void;
  /** Null when nobody walks. look: 0 = to the north, 90 = to the east. */
  walker(): { at: [number, number]; look: number; room: string | null } | null;
  setWalking(settings: WalkSettings): void;
  /** Where a point of the home is in the picture, in pixels from its upper left corner; null behind the camera. */
  screenOf(point: XY, height?: number): [number, number] | null;
  /** A small second view inside the same picture, in pixels from its upper left corner: the home in 3D while somebody draws,
   *  the drawing while somebody looks at 3D. Null: none. */
  setSecond(place: { left: number; top: number; width: number; height: number } | null): void;
  /** The long tape measure that lies in front of the home. It belongs to the first visit only. */
  setBigTape(on: boolean): void;
  /** moving: simple light. settling: the soft light is added up. done: nothing more is drawn. */
  readonly rest: 'moving' | 'settling' | 'done';
  /** Called after every picture, so that what lies over it can move along. Gives back the way to stop it. */
  onDrawn(listener: () => void): () => void;
  /** The present view as a picture of this size, with the soft light, without marks and names. A data address. */
  still(width: number, height: number, type: 'image/png' | 'image/webp', quality?: number): Promise<string>;
}

/** What the film changes in the picture. Every change is taken back by the function that comes back. */
export interface FilmStage extends Pick<PageStudio, 'camera' | 'moveCamera' | 'cameraFor' | 'setOutlines' | 'setTapes' | 'screenOf' | 'onDrawn'> {
  /** The shape of a piece, turned and placed as its item says. It is not in the picture yet: give it to add(). Taking it out
   *  again with the function from add() also frees it. */
  piece(item: FurnitureItem): THREE.Object3D;
  add(thing: THREE.Object3D): () => void;
  /** Pieces that stand on the way become pale and let the film through. */
  pale(items: readonly string[]): () => void;
  /** These doors stand open at a right angle, those in `off` have no leaf, and every other door is shut. */
  open(doors: readonly string[], off?: readonly string[]): () => void;
  /** All walls only so high. The outer ones behind the home hide nothing inside, so they stay, unless the way comes from `behind` them. */
  cut(height: number, behind?: boolean): () => void;
  hide(items: readonly string[]): () => void;
  /** Called before every picture with the seconds since the last one, as long as it is needed. */
  each(step: (seconds: number) => void): () => void;
}
