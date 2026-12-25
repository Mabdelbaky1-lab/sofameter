// The numbers of a material, as people read them: which of them do something for it, what they are now, and how one is changed.
import type { SurfaceAssignment } from '../../design/types.ts';
import { materialsById } from '../../materials/library.ts';

export type Tuning =
  | { name: 'size' | 'width'; /** Centimetres. */ value: number }
  | { name: 'joint'; /** Millimetres. */ value: number }
  | { name: 'turn'; /** Degrees. */ value: number }
  | { name: 'shine' | 'relief' | 'metal' | 'clear'; /** Percent. */ value: number }
  | { name: 'pattern'; value: 'grid' | 'brick' }
  | { name: 'jointColour'; value: string };

/** What the 3D picture takes when a joint is not set. */
const JOINT = { width: 0.003, colour: '#b0aca3' };
/** Below that nobody could see it any more, and so nobody could click it. */
const LEAST_OPACITY = 0.05;

const LAID: readonly string[] = ['tiles', 'marble', 'terrazzo', 'stone'];
const JOINTS: readonly string[] = [...LAID, 'paving'];
const REPEATS: readonly string[] = [...JOINTS, 'planks', 'herringbone', 'lattice', 'stripes'];
const DEEP: readonly string[] = [...JOINTS, 'planks', 'herringbone', 'plaster', 'concrete', 'carpet'];
/** Where one can see which way a pattern lies. */
const TURNS: readonly string[] = [...REPEATS, 'grain', 'sadu', 'custom'];

const percent = (share: number): number => Math.round(share * 100);

export function tuningOf(paint: SurfaceAssignment): Tuning[] {
  const def = materialsById.get(paint.materialId)!, { generator } = def, own = generator === 'custom';
  const all: (Tuning | false)[] = [
    own && { name: 'width', value: Math.round((paint.textureSize ?? 1) * 1000) / 10 },
    REPEATS.includes(generator) && { name: 'size', value: Math.round((paint.scale ?? def.scale) * 1000) / 10 },
    TURNS.includes(generator) && { name: 'turn', value: paint.rotation ?? 0 },
    LAID.includes(generator) && { name: 'pattern', value: (paint.pattern ?? def.pattern) === 'brick' ? 'brick' : 'grid' },
    JOINTS.includes(generator) && { name: 'joint', value: Math.round((paint.groutWidth ?? def.groutWidth ?? JOINT.width) * 10_000) / 10 },
    JOINTS.includes(generator) && { name: 'jointColour', value: paint.groutColor ?? def.groutColor ?? JOINT.colour },
    { name: 'shine', value: 100 - percent(paint.roughness ?? def.roughness) },
    DEEP.includes(generator) && { name: 'relief', value: percent(paint.normalIntensity ?? def.normalIntensity ?? 0.5) },
    generator !== 'glass' && { name: 'metal', value: percent(paint.metalness ?? def.metalness) },
    { name: 'clear', value: 100 - percent(paint.opacity ?? def.opacity ?? 1) },
  ];
  return all.filter((t): t is Tuning => t !== false);
}

/** The same paint with one other number. */
export function tuned(paint: SurfaceAssignment, name: Tuning['name'], value: Tuning['value']): SurfaceAssignment {
  const number = Number(value);
  switch (name) {
    case 'size': return { ...paint, scale: number / 100 };
    case 'width': return { ...paint, textureSize: number / 100 };
    case 'joint': return { ...paint, groutWidth: number / 1000 };
    case 'turn': return { ...paint, rotation: ((number % 360) + 360) % 360 };
    case 'shine': return { ...paint, roughness: 1 - number / 100 };
    case 'relief': return { ...paint, normalIntensity: number / 100 };
    case 'metal': return { ...paint, metalness: number / 100 };
    case 'clear': return { ...paint, opacity: Math.max(LEAST_OPACITY, 1 - number / 100) };
    case 'pattern': return { ...paint, pattern: value === 'brick' ? 'brick' : 'grid' };
    case 'jointColour': return { ...paint, groutColor: String(value) };
  }
}
