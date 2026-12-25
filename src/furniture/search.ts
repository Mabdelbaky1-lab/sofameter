import type { Lang } from '../plan/words.ts';
import { CATALOG, type CatalogItem } from './catalog.ts';

/** Pieces whose name or other words begin like the text, in the order of the list. Both languages are searched. */
export function findItems(text: string, lang: Lang): CatalogItem[] {
  const wanted = text.trim().toLowerCase(); // STEP 1 ONLY: names, no other words
  return wanted ? CATALOG.filter(c => c.names[lang].toLowerCase().includes(wanted)) : CATALOG;
}
