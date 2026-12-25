// What can be painted with what: the rules behind the card of a wall and the list of all materials.
import { usualMaterial } from '../../design/styles.ts';
import type { Design, SurfaceAssignment } from '../../design/types.ts';
import { surfacesOf, type Surface, type SurfaceType } from '../../geometry/surfaces.ts';
import { MATERIALS, categoryNames, materialsById, type MaterialCategory, type MaterialDef, type SurfaceKind } from '../../materials/library.ts';
import type { Home } from '../../plan/home.ts';
import type { TextKey } from '../texts.ts';

const KINDS: Partial<Record<SurfaceType, SurfaceKind>> = { wall: 'wall', outside: 'wall', floor: 'floor', ceiling: 'ceiling', glass: 'glass' };
/** Which materials make sense on it. Doors, frames and worktops take those of the furniture. */
export const kindOf = ({ type }: Pick<Surface, 'type'>): SurfaceKind => KINDS[type] ?? 'furniture';

export type Scope = 'one' | 'room' | 'home';

/** Two that people mean when they say "all of them": inner walls and not those of the courtyard, inner doors and not the front door. */
function alike(home: Home, a: Surface, b: Surface): boolean {
  if (a.type !== b.type || !b.editable) return false;
  const groupOf = ({ owner, room }: Surface): string => {
    const door = owner ? home.doorsById.get(owner) : undefined;
    if (door) return door.exterior ? 'front door' : 'door';
    return owner ? (home.windowsById.has(owner) ? 'window' : 'fixture') : home.roomsById.get(room ?? '')?.outdoor ? 'outdoors' : 'indoors';
  };
  return groupOf(a) === groupOf(b);
}

/** The surfaces that get the paint. */
export function asked(home: Home, surface: Surface, scope: Scope): string[] {
  if (scope === 'one') return [surface.id];
  return [...surfacesOf(home).values()].filter(s => alike(home, surface, s) && (scope === 'home' || s.room === surface.room)).map(s => s.id);
}

/** The scopes that make a difference: a room has one floor, but several walls. */
export function scopesOf(home: Home, surface: Surface): Scope[] {
  const inRoom = surface.owner || !surface.room ? 1 : asked(home, surface, 'room').length, inHome = asked(home, surface, 'home').length;
  const alone: Scope = surface.type === 'floor' || surface.type === 'ceiling' ? 'room' : 'one';
  return [alone, ...(inRoom > 1 ? ['room' as const] : []), ...(inHome > inRoom ? ['home' as const] : [])];
}

/** The one that somebody has chosen before, if this thing has it. At first it is the whole room: nobody paints a single wall by accident. */
export const scopeOf = (scopes: readonly Scope[], wanted: Scope | null): Scope => (wanted && scopes.includes(wanted) ? wanted : scopes.includes('room') ? 'room' : scopes[0]);

export type Side = 'wall' | 'floor' | 'ceiling';
export const SIDES: readonly Side[] = ['wall', 'floor', 'ceiling'];

/** Another side of the same room. A ceiling cannot be clicked from outside. */
export function sideOf(home: Home, { room: id, owner }: Surface, side: Side): string | null {
  const room = id && !owner ? home.roomsById.get(id) : undefined;
  if (!room || (side === 'ceiling' && room.ceiling === null)) return null;
  return side === 'wall' ? room.walls.reduce((a, b) => (b.length > a.length ? b : a), room.walls[0])?.id ?? null : `${room.id}.${side}`;
}

interface MaterialChoice { def: MaterialDef; /** null: it goes by its own name. */ words: TextKey | null }

const CHOICES: Record<SurfaceKind, [id: string, words?: TextKey][]> = {
  wall: [['paint-white', 'paint.paint'], ['plaster-lime', 'paint.plaster'], ['wallpaper-stripe', 'paint.stripes'], ['wallpaper-lattice', 'paint.lattice'], ['ceramic-white', 'paint.tile'], ['wood-oak', 'paint.wood'], ['stone-travertine', 'paint.stone'], ['concrete', 'paint.concrete']],
  floor: [['wood-oak', 'paint.wood'], ['parquet-herringbone-oak'], ['porcelain-greige', 'paint.tile'], ['marble-carrara'], ['stone-travertine', 'paint.stone'], ['terrazzo'], ['carpet-cream'], ['concrete', 'paint.concrete']],
  ceiling: [['paint-white', 'paint.paint'], ['plaster-lime', 'paint.plaster'], ['concrete', 'paint.concrete']],
  furniture: [['paint-white', 'paint.paint'], ['oak'], ['walnut'], ['walnut-dark'], ['marble-carrara'], ['ceramic-plain'], ['metal-brushed'], ['metal-black']],
  glass: [['glass-clear'], ['glass-smoked']],
};

/** The materials that the card shows by itself. */
export const choicesFor = (kind: SurfaceKind): MaterialChoice[] => CHOICES[kind].map(([id, words]) => ({ def: materialsById.get(id)!, words: words ?? null }));

/** Which of them is on it: the very same, or one of the same kind. */
export function chosenOf(choices: readonly MaterialChoice[], { materialId }: SurfaceAssignment): MaterialChoice | undefined {
  return choices.find(c => c.def.id === materialId) ?? choices.find(c => c.def.category === materialsById.get(materialId)?.category);
}

export const paintNow = (home: Home, design: Pick<Design, 'surfaces'>, surface: Surface): SurfaceAssignment =>
  design.surfaces[surface.id] ?? { materialId: usualMaterial(home, surface) };

export const colourOf = ({ materialId, color }: SurfaceAssignment): string => color ?? materialsById.get(materialId)?.color ?? '#ffffff';

const isPlain = ({ category }: MaterialDef): boolean => category === 'paint' || category === 'plaster';

/** Another material. A colour that somebody chose for the paint also suits plaster, but not wood or stone. */
export function withMaterial(now: SurfaceAssignment, materialId: string): SurfaceAssignment {
  if (now.materialId === materialId) return now;
  const from = materialsById.get(now.materialId)!, to = materialsById.get(materialId)!;
  // the other paints of the library are colours themselves
  const takesColour = isPlain(from) && (to.id === 'paint-white' || to.category === 'plaster');
  const color = now.color ?? (from.category === 'paint' && from.id !== 'paint-white' ? from.color : undefined);
  return takesColour && color ? { materialId, color } : { materialId };
}

/** The same material in another colour. A picture has none, so it becomes paint. */
export const withColour = (now: SurfaceAssignment, color: string): SurfaceAssignment =>
  (materialsById.get(now.materialId)?.generator === 'custom' ? { materialId: 'paint-white', color } : { ...now, color });

/** The words of a text as they are compared: in Arabic without vowel signs and article, and with one form for letters that people mix up. */
const wordsOf = (text: string): string[] => text.toLowerCase().normalize('NFKD').replace(/[\p{M}\u0640]/gu, '').replace(/[\u0629\u0647]/g, 'h').replace(/[\u0649\u064a]/g, 'y')
  .split(/[^\p{L}\p{N}]+/u).map(word => word.replace(/^\u0627\u0644/, '')).filter(Boolean);

const known = new Map(MATERIALS.map(({ id, names, category }) => [id, wordsOf([names.en, names.ar, categoryNames[category].en, categoryNames[category].ar].join(' '))]));

/** Materials for such a place whose name or kind has all of the typed words. */
export function findMaterials(text: string, kind: SurfaceKind): MaterialDef[] {
  const typed = wordsOf(text);
  return MATERIALS.filter(m => m.suits.includes(kind) && m.generator !== 'custom' && typed.every(word => known.get(m.id)!.some(name => name.startsWith(word))));
}

export function groupsFor(kind: SurfaceKind, text: string): { category: MaterialCategory; materials: MaterialDef[] }[] {
  const found = findMaterials(text, kind);
  return (Object.keys(categoryNames) as MaterialCategory[]).map(category => ({ category, materials: found.filter(m => m.category === category) })).filter(g => g.materials.length);
}
