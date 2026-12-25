// Everything in a home that can be painted, by name. The scene, the panels and the file reader share this list.
import type { FixtureKind, Side } from '../plan/types.ts';
import type { Home, Room } from '../plan/home.ts';
import { fixtureNames, sideNames, type Lang } from '../plan/words.ts';

export type SurfaceType = 'wall' | 'floor' | 'ceiling' | 'rail' | 'frame' | 'leaf' | 'glass' | 'fixture' | 'counter' | 'cabinet' | 'skirting' | 'outside' | 'top' | 'step';

export interface Surface {
  id: string;
  type: SurfaceType;
  /** The room it belongs to. */
  room: string | null;
  /** The door, window or fixture it is a part of. */
  owner?: string;
  side?: Side;
  /** Can people paint it? */
  editable: boolean;
}

/** The parts every kind of fixture is made of. */
export const FIXTURE_PARTS: Record<FixtureKind, Record<string, SurfaceType>> = {
  toilet: { body: 'fixture' },
  basin: { body: 'fixture' },
  bathtub: { body: 'fixture' },
  shower: { tray: 'fixture', glass: 'glass' },
  'kitchen-sink': { cabinet: 'cabinet', counter: 'counter' },
};

/** Tiled rooms have no skirting boards. */
export const hasSkirting = (room: Room): boolean => room.walls.length > 0 && !['kitchen', 'bathroom', 'laundry', 'storage'].includes(room.use);

const cache = new WeakMap<Home, Map<string, Surface>>();

/** All surfaces of a home in a fixed order: room by room, then doors, windows, fixtures and the building itself. */
export function surfacesOf(home: Home): Map<string, Surface> {
  const known = cache.get(home);
  if (known) return known;
  const map = new Map<string, Surface>();
  const add = (s: Surface) => { map.set(s.id, s); };
  for (const room of home.rooms) {
    add({ id: `${room.id}.floor`, type: 'floor', room: room.id, editable: true });
    for (const w of room.walls) add({ id: w.id, type: 'wall', room: room.id, side: w.side, editable: true });
    if (hasSkirting(room)) add({ id: `${room.id}.skirting`, type: 'skirting', room: room.id, editable: true });
    if (room.ceiling !== null) add({ id: `${room.id}.ceiling`, type: 'ceiling', room: room.id, editable: true });
    if (room.rails.some(r => r.visible)) add({ id: `${room.id}.rail`, type: 'rail', room: room.id, editable: true });
  }
  for (const d of home.doors) {
    if (d.kind === 'open') continue;
    add({ id: `${d.id}.frame`, type: 'frame', room: null, owner: d.id, editable: true });
    add({ id: `${d.id}.${d.kind === 'slide' ? 'glass' : 'leaf'}`, type: d.kind === 'slide' ? 'glass' : 'leaf', room: null, owner: d.id, editable: true });
  }
  for (const w of home.windows) {
    add({ id: `${w.id}.frame`, type: 'frame', room: null, owner: w.id, editable: true });
    add({ id: `${w.id}.glass`, type: 'glass', room: null, owner: w.id, editable: true });
  }
  for (const f of home.fixtures) for (const [part, type] of Object.entries(FIXTURE_PARTS[f.kind])) add({ id: `${f.id}.${part}`, type, room: f.room || null, owner: f.id, editable: true });
  add({ id: 'building.outside', type: 'outside', room: null, editable: true });
  add({ id: 'building.top', type: 'top', room: null, editable: true });
  add({ id: 'building.step', type: 'step', room: null, editable: false });
  cache.set(home, map);
  return map;
}

const partNames: Record<Lang, Partial<Record<SurfaceType, string>>> = {
  en: { frame: 'frame', leaf: 'leaf', glass: 'glass', counter: 'worktop', cabinet: 'cabinet' },
  ar: { frame: 'إطار', leaf: 'درفة', glass: 'زجاج', counter: 'سطح', cabinet: 'خزانة' },
};

/** "Living room, north wall" */
export function surfaceName(home: Home, surface: Surface, lang: Lang): string {
  const ar = lang === 'ar';
  if (surface.owner) {
    const fixture = home.fixtures.find(f => f.id === surface.owner);
    const owner = home.doorsById.get(surface.owner)?.names[lang] ?? home.windowsById.get(surface.owner)?.names[lang] ?? (fixture ? fixtureNames[lang][fixture.kind] : '');
    const part = partNames[lang][surface.type];
    if (!part) return owner.charAt(0).toUpperCase() + owner.slice(1);
    return ar ? `${part} ${owner}` : `${owner.charAt(0).toUpperCase()}${owner.slice(1)}, ${part}`;
  }
  const room = surface.room ? home.roomsById.get(surface.room)?.names[lang] ?? '' : '';
  switch (surface.type) {
    case 'wall': {
      // two walls that face the same way are told apart by a number, as in their names
      const nth = /-(\d+)$/.exec(surface.id.split('.')[2] ?? '')?.[1];
      const side = sideNames[lang][surface.side ?? 'north'];
      return ar ? `الجدار ${side}${nth ? ` ${nth}` : ''} في ${room}` : `${room}, ${side} wall${nth ? ` ${nth}` : ''}`;
    }
    case 'floor': return ar ? `أرضية ${room}` : `${room}, floor`;
    case 'ceiling': return ar ? `سقف ${room}` : `${room}, ceiling`;
    case 'skirting': return ar ? `وزرة ${room}` : `${room}, skirting board`;
    case 'rail': return ar ? `سور ${room}` : `${room}, parapet`;
    case 'top': return ar ? 'أعلى الجدران' : 'Top of the walls';
    default: return ar ? 'الجدران الخارجية' : 'Outside walls';
  }
}
