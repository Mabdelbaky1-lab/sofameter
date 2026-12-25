// What people put into a home: furniture, paint and light. One design is one way to furnish the same plan.

export type Vec3 = [number, number, number];

/** A material on a wall, a floor or a part of a piece of furniture. Everything but the material is optional. */
export interface SurfaceAssignment {
  /** Id in the material library. */
  materialId: string;
  /** "#a3b18a" */
  color?: string;
  roughness?: number;
  metalness?: number;
  normalIntensity?: number;
  opacity?: number;
  /** Real size of a tile or plank in metres. */
  scale?: number;
  /** Degrees. */
  rotation?: number;
  /** Metres. */
  groutWidth?: number;
  groutColor?: string;
  pattern?: 'grid' | 'brick' | 'herringbone' | 'planks';
  /** The person's own picture, and its real width in metres. */
  textureAssetId?: string;
  textureSize?: number;
}

export interface FurnitureItem {
  /** Only valid while the page is open; not saved. */
  id: string;
  catalogId: string;
  /** Only when the person gave it a name of its own. */
  name?: string;
  /** Scene metres: x east, y up, z south. See Thing in plan/settle.ts for what the point means. */
  position: Vec3;
  /** Degrees; 0 = the front faces south. */
  rotationY: number;
  /** Width, height, depth in metres. */
  size: Vec3;
  locked?: boolean;
  /** Paint by part, for example "cushions". */
  materials?: Record<string, SurfaceAssignment>;
  notes?: string;
  price?: number;
  /** The person's own 3D model. */
  modelId?: string;
  /** Only for lamps whose setting differs from the catalogue. */
  light?: { on: boolean; intensity: number; kelvin: number };
}

export type TimeOfDay = 'day' | 'evening' | 'night';

export interface Lighting {
  time: TimeOfDay;
  exposure: number;
  /** Compass direction of the sun: 0 = north, 90 = east, 180 = south, 270 = west. */
  sunFrom: number;
  sunElevation: number;
  sunIntensity: number;
  skyIntensity: number;
  lamps: boolean;
  lampLevel: number;
}

export interface Design {
  /** Only valid while the page is open; not saved. */
  id: string;
  name: string;
  /** Paint by surface, for example "living.wall.north". Surfaces without an entry have the usual material of the room. */
  surfaces: Record<string, SurfaceAssignment>;
  furniture: FurnitureItem[];
  lighting: Lighting;
  openDoors: string[];
  /** Currency of the prices. */
  currency: string;
}

export const LIGHTING: Record<TimeOfDay, Lighting> = {
  day: { time: 'day', exposure: 1, sunFrom: 120, sunElevation: 44, sunIntensity: 2.8, skyIntensity: 0.9, lamps: false, lampLevel: 1 },
  evening: { time: 'evening', exposure: 0.95, sunFrom: 250, sunElevation: 30, sunIntensity: 1.6, skyIntensity: 0.45, lamps: true, lampLevel: 1 },
  night: { time: 'night', exposure: 0.85, sunFrom: 130, sunElevation: 38, sunIntensity: 0.05, skyIntensity: 0.12, lamps: true, lampLevel: 1 },
};

export const emptyDesign = (id: string, name: string): Design =>
  ({ id, name, surfaces: {}, furniture: [], lighting: { ...LIGHTING.day }, openDoors: [], currency: 'SAR' });

/** Limits for one file. Far above what a home needs; they keep a broken or hostile file from freezing the page. */
export const DESIGN_LIMITS = { designs: 12, furniture: 600, paint: 1500, pictures: 40, pictureChars: 34_000_000, notes: 500, side: [1, 1200], up: [0, 600] } as const;

/**
 * Positions and sizes are kept in whole centimetres and turns in whole degrees, because that is what a file holds:
 * a home looks exactly the same after saving and loading.
 */
export function tidyItem(item: FurnitureItem, floor = 0): FurnitureItem {
  const cm = (v: number) => Math.round(v * 100) / 100 || 0;
  const position: Vec3 = [cm(item.position[0]), Math.round((cm(item.position[1] - floor) + floor) * 1e4) / 1e4 || 0, cm(item.position[2])];
  const size = item.size.map(v => Math.max(0.01, cm(v))) as Vec3;
  const rotationY = ((Math.round(item.rotationY) % 360) + 360) % 360;
  const same = rotationY === item.rotationY && position.every((v, i) => v === item.position[i]) && size.every((v, i) => v === item.size[i]);
  return same ? item : { ...item, position, size, rotationY };
}
