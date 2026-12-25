// The four floors that can be chosen while drawing. All the others are in the list of colours, in the place Furnish.
import { STYLES, usualMaterial } from '../../design/styles.ts';
import type { Design } from '../../design/types.ts';
import { surfacesOf } from '../../geometry/surfaces.ts';
import { materialsById } from '../../materials/library.ts';
import type { Home } from '../../plan/home.ts';
import type { TextKey } from '../texts.ts';

export type Floor = 'wood' | 'tile' | 'stone' | 'carpet';

/** Its small picture: 88 by 44 px, in the colours of the material. */
function picture(material: string, draw: (light: string, dark: string) => string): string {
  const { color, color2, groutColor } = materialsById.get(material)!, drawn = `<rect width="88" height="44" fill="${color}"/>${draw(color2 ?? color, groutColor ?? color2 ?? color)}`;
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 88 44">${drawn}</svg>`)}`;
}
const lines = (path: string, color: string, width: number): string => `<path d="${path}" fill="none" stroke="${color}" stroke-width="${width}"/>`;

/** The wood that a new room has already. */
const WOOD = STYLES[0].floors.living;

export const FLOORS: readonly { category: Floor; words: TextKey; material: string; picture: string }[] = [
  {
    category: 'wood', words: 'paint.wood', material: WOOD,
    picture: picture(WOOD, dark => `<path d="M0 0h52v11H0zM30 22h58v11H30z" fill="${dark}" opacity=".18"/>${lines('M0 11h88M0 22h88M0 33h88M52 0v11M22 11v11M74 11v11M30 22v11M60 33v11', dark, 0.8)}`),
  },
  { category: 'tile', words: 'paint.tile', material: 'ceramic-white', picture: picture('ceramic-white', (_, joint) => lines('M0 22h88M22 0v44M44 0v44M66 0v44', joint, 1)) },
  { category: 'stone', words: 'paint.stone', material: 'stone-travertine', picture: picture('stone-travertine', (_, joint) => lines('M0 15h88M0 30h88M34 0v15M70 0v15M16 15v15M52 15v15M34 30v14M70 30v14', joint, 0.8)) },
  {
    category: 'carpet', words: 'draw.carpet', material: 'carpet-cream',
    picture: picture('carpet-cream', () => `<pattern id="p" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 1h2M2 3h2" stroke="#16302B" stroke-width="1" opacity=".13"/></pattern><rect width="88" height="44" fill="url(#p)"/>`),
  },
];

/** Every kind of wood is wood here: only the kind of floor is shown, not which one it is. Null: a picture of one's own. */
export function floorOf(home: Home, design: Design, room: string): Floor | null {
  const surface = surfacesOf(home).get(`${room}.floor`), material = design.surfaces[`${room}.floor`]?.materialId ?? (surface && usualMaterial(home, surface));
  const category = material && materialsById.get(material)?.category, kind = category === 'parquet' ? 'wood' : category;
  return FLOORS.find(f => f.category === kind)?.category ?? null;
}
