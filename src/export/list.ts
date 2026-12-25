// The furniture as a table for a spreadsheet. Pure text, tested in Node.
import type { Home } from '../plan/home.ts';
import type { Lang } from '../plan/words.ts';
import type { Design, FurnitureItem } from '../design/types.ts';
import { roomOf } from '../plan/settle.ts';
import { catalogById, standOf } from '../furniture/catalog.ts';

export const itemName = (item: Pick<FurnitureItem, 'name' | 'catalogId'>, lang: Lang): string => item.name ?? catalogById.get(item.catalogId)?.names[lang] ?? item.catalogId;

const HEAD: Record<Lang, string[]> = {
  en: ['Room', 'Item', 'Width (cm)', 'Depth (cm)', 'Height (cm)', 'Price', 'Currency', 'Notes'],
  ar: ['الغرفة', 'القطعة', 'العرض (سم)', 'العمق (سم)', 'الارتفاع (سم)', 'السعر', 'العملة', 'ملاحظات'],
};

/** A cell. A text that a spreadsheet would run as a formula gets a mark in front, because names may come from strangers. */
function cell(v: string | number): string {
  if (typeof v === 'number') return String(v);
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Comma-separated values, sorted by room. The mark at the beginning makes spreadsheets read Arabic correctly. */
export function furnitureList(home: Home, design: Design, lang: Lang): string {
  const order = new Map(home.rooms.map((r, i) => [r.id, i]));
  const rows = design.furniture.map(item => ({ item, room: roomOf(item, standOf(item), home) }))
    .sort((a, b) => (a.room ? order.get(a.room.id)! : 999) - (b.room ? order.get(b.room.id)! : 999))
    .map(({ item, room }) => [room?.names[lang] ?? '', itemName(item, lang), ...[0, 2, 1].map(k => Math.round(item.size[k] * 100)), item.price ?? '', item.price === undefined ? '' : design.currency, item.notes ?? '']);
  return `\ufeff${[HEAD[lang], ...rows].map(r => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
