// Usual materials by the use of a room, and ready-made styles for a whole home. No room of any one home is named here.
import type { RoomUse } from '../plan/types.ts';
import type { Home, Names } from '../plan/home.ts';
import { surfacesOf, type Surface, type SurfaceType } from '../geometry/surfaces.ts';
import type { SurfaceAssignment } from './types.ts';

/** Rooms that are usually finished alike. */
export type Zone = 'living' | 'sleeping' | 'kitchen' | 'wet' | 'outdoor';

export const zoneOf: Record<RoomUse, Zone> = {
  living: 'living', dining: 'living', hall: 'living', guest: 'living', study: 'living', other: 'living',
  bedroom: 'sleeping', kitchen: 'kitchen', storage: 'kitchen', bathroom: 'wet', laundry: 'wet', balcony: 'outdoor', terrace: 'outdoor', courtyard: 'outdoor', entrance: 'living', kids: 'sleeping',
};

export interface Style { id: string; names: Names; floors: Record<Zone, string>; walls: Record<Zone, SurfaceAssignment>; ceiling: string }

const all = (materialId: string, color?: string): SurfaceAssignment => (color ? { materialId, color } : { materialId });

export const STYLES: Style[] = [
  {
    id: 'light', names: { en: 'Light and simple', ar: 'فاتح وبسيط' }, ceiling: 'paint-white',
    floors: { living: 'wood-ash', sleeping: 'wood-ash', kitchen: 'ceramic-white', wet: 'ceramic-white', outdoor: 'stone-travertine' },
    walls: { living: all('paint-white'), sleeping: all('paint-white'), kitchen: all('paint-white'), wet: all('ceramic-white'), outdoor: all('paint-white') },
  },
  {
    id: 'warm', names: { en: 'Warm modern', ar: 'عصري دافئ' }, ceiling: 'paint-white',
    floors: { living: 'wood-walnut', sleeping: 'wood-walnut', kitchen: 'porcelain-dark', wet: 'stone-dark-slate', outdoor: 'stone-travertine' },
    walls: { living: all('plaster-lime'), sleeping: all('plaster-lime', '#d9cfc0'), kitchen: all('plaster-lime'), wet: all('plaster-micro'), outdoor: all('plaster-lime') },
  },
  {
    id: 'classic', names: { en: 'Quiet classic', ar: 'كلاسيكي هادئ' }, ceiling: 'paint-white',
    floors: { living: 'parquet-herringbone-oak', sleeping: 'parquet-herringbone-oak', kitchen: 'marble-carrara', wet: 'marble-carrara', outdoor: 'stone-travertine' },
    walls: { living: all('paint-warm-grey', '#ded8cd'), sleeping: all('paint-warm-grey', '#d5d9d3'), kitchen: all('paint-white'), wet: all('ceramic-white'), outdoor: all('paint-white') },
  },
  {
    id: 'nordic', names: { en: 'Cool and calm', ar: 'بارد وهادئ' }, ceiling: 'paint-white',
    floors: { living: 'wood-ash', sleeping: 'wood-ash', kitchen: 'concrete', wet: 'ceramic-grey', outdoor: 'concrete' },
    walls: { living: all('paint-white', '#eef0ef'), sleeping: all('paint-sage', '#c9d1c4'), kitchen: all('paint-white', '#eef0ef'), wet: all('ceramic-white'), outdoor: all('paint-white') },
  },
];

const PLAIN: Record<Exclude<SurfaceType, 'wall' | 'floor'>, string> = {
  ceiling: 'paint-white', skirting: 'paint-white', rail: 'paint-white', outside: 'plaster-lime', top: 'paint-charcoal', step: 'concrete',
  frame: 'paint-white', leaf: 'paint-white', glass: 'glass-clear', fixture: 'ceramic-plain', counter: 'marble-carrara', cabinet: 'paint-white',
};

/** The material a surface has as long as nobody paints it. */
export function usualMaterial(home: Home, surface: Surface): string {
  // everything with glass in it has slim dark frames, only doors on hinges have white ones
  if (surface.type === 'frame' && home.doorsById.get(surface.owner!)?.kind !== 'swing') return 'metal-black';
  if (surface.type !== 'wall' && surface.type !== 'floor') return PLAIN[surface.type];
  const zone = zoneOf[(surface.room ? home.roomsById.get(surface.room)?.use : undefined) ?? 'other'];
  return surface.type === 'floor' ? STYLES[0].floors[zone] : STYLES[0].walls[zone].materialId;
}

/** The paint for every floor, wall and ceiling of a home in one style. */
export function stylePaint(home: Home, style: Style): Record<string, SurfaceAssignment> {
  const paint: Record<string, SurfaceAssignment> = {};
  for (const s of surfacesOf(home).values()) {
    if (!s.room) continue;
    const zone = zoneOf[home.roomsById.get(s.room)!.use];
    if (s.type === 'floor') paint[s.id] = { materialId: style.floors[zone] };
    if (s.type === 'wall') paint[s.id] = { ...style.walls[zone] };
    if (s.type === 'ceiling') paint[s.id] = { materialId: style.ceiling };
  }
  return paint;
}
