// The colours that the cards offer, those that somebody mixed before, and what has to be painted when a piece gets another colour.
import { COLOURS_MOST } from '../../core/settings.ts';
import type { FurnitureItem } from '../../design/types.ts';
import { catalogById } from '../../furniture/catalog.ts';
import { page, setSettings } from '../state.ts';
import type { TextKey } from '../texts.ts';
import { colourOf } from './paint.ts';

export interface Tone { color: string; name: TextKey }

export const WALL_TONES: readonly Tone[] = [
  { color: '#f3f0e8', name: 'tone.white' }, { color: '#b4c3b0', name: 'tone.sage' }, { color: '#ddb7a0', name: 'tone.clay' }, { color: '#b9c7cf', name: 'tone.sky' }, { color: '#e6d3ae', name: 'tone.sand' },
];
export const PIECE_TONES: readonly Tone[] = [
  { color: '#e4daca', name: 'tone.linen' }, { color: '#8e9a92', name: 'tone.mist' }, { color: '#5c7480', name: 'tone.slate' }, { color: '#a15f52', name: 'tone.brick' }, { color: '#3e4b45', name: 'tone.forest' },
];

/** "#B4C3B0" as people copy it: with or without the sign, with three or six digits. null: this is no colour code. */
export function readCode(text: string): string | null {
  const code = text.normalize('NFKC').replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x660)).trim().replace(/^#/, '').toLowerCase();
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/.test(code)) return null;
  return `#${code.length === 3 ? [...code].map(c => c + c).join('') : code}`;
}

/** Remembers an own colour. The last one comes first. */
export function keepColour(color: string): void {
  const { colours } = page.getState().settings;
  setSettings({ colours: [color, ...colours.filter(c => c !== color)].slice(0, COLOURS_MOST) });
}

/** The parts of a piece, each with its usual material. */
export function usualOf({ catalogId, size }: Pick<FurnitureItem, 'catalogId' | 'size'>): Map<string, string> {
  const usual = new Map<string, string>();
  if (catalogId !== 'own-model') for (const { part, mat } of catalogById.get(catalogId)?.build(size) ?? []) if (!usual.has(part)) usual.set(part, mat);
  return usual;
}

/** Where the largest part is not what people mean by the colour of the piece. */
const MAIN: Record<string, string[]> = {
  'bed-single': ['cover'], 'bed-double': ['cover'], 'bed-king': ['cover'], cot: ['base', 'headboard', 'frame', 'legs'], bookshelf: ['frame', 'shelves'], plant: ['pot'], 'plant-small': ['pot'],
};

/** The parts that get the colour of the card: everything made of the material that there is most of. */
export function mainParts(item: Pick<FurnitureItem, 'catalogId' | 'size'>): string[] {
  const usual = usualOf(item), known = MAIN[item.catalogId]?.filter(part => usual.has(part));
  if (known || !usual.size) return known ?? [];
  const amount = new Map<string, number>();
  for (const { part, w, h, d } of catalogById.get(item.catalogId)!.build(item.size)) amount.set(usual.get(part)!, (amount.get(usual.get(part)!) ?? 0) + w * h * d);
  const [most] = [...amount].reduce((a, b) => (b[1] > a[1] ? b : a));
  return [...usual].filter(([, material]) => material === most).map(([part]) => part);
}

export function colourOfPiece(item: Pick<FurnitureItem, 'catalogId' | 'size' | 'materials'>): string | null {
  const [part] = mainParts(item);
  return part ? colourOf(item.materials?.[part] ?? { materialId: usualOf(item).get(part)! }) : null;
}
