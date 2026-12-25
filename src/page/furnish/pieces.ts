// What the list of furniture offers for which room, and how it finds things by their name.
import { CATALOG, catalogById } from '../../furniture/catalog.ts';
import * as search from '../../furniture/search.ts';
import { itemDrawing } from '../../export/itemDrawing.ts';
import { FIXTURE_KINDS, type FixtureKind, type Plan, type RoomUse } from '../../plan/types.ts';
import { roomName, useNames, type Lang } from '../../plan/words.ts';
import { cm } from '../../units.ts';
import { fixtureName, isFixture, shapeOf } from './builtIn.ts';

export { isFixture } from './builtIn.ts';

/** Kinds of rooms in the order in which people think of a home, each with its things: first what most people look for. */
const FOR_ROOMS: [use: RoomUse, things: string][] = [
  ['living', 'sofa-3 sofa-2 majlis armchair coffee-table-round tv-unit rug plant side-table floor-lamp bookshelf dining-table-round sofa-l coffee-table curtain art-frame pendant wall-shelf sideboard table-lamp plant-small ceiling-light'],
  ['guest', 'majlis sofa-3 sofa-2 armchair coffee-table-round coffee-table side-table rug curtain floor-lamp art-frame tv-unit plant sofa-l pendant'],
  ['dining', 'dining-table dining-table-round dining-chair sideboard pendant rug art-frame curtain plant'],
  ['bedroom', 'bed-king bed-double bed-single nightstand wardrobe-3 wardrobe-2 chest mirror rug curtain table-lamp armchair tv-unit desk coat-rack ceiling-light wall-light side-table floor-lamp cot'],
  ['kids', 'bed-single cot desk office-chair wardrobe-2 bookshelf chest wall-shelf nightstand table-lamp rug curtain ceiling-light'],
  ['kitchen', 'base-cabinet base-cabinet-wide kitchen-sink cooker fridge range-hood wall-cabinet tall-cabinet island stool dining-table dining-table-round dining-chair washing-machine ceiling-light pendant'],
  ['bathroom', 'toilet basin vanity shower bathtub mirror towel-rail washing-machine ceiling-light plant-small'],
  ['laundry', 'washing-machine base-cabinet base-cabinet-wide wall-cabinet tall-cabinet kitchen-sink basin ceiling-light'],
  ['study', 'desk office-chair bookshelf wall-shelf table-lamp floor-lamp armchair rug curtain plant-small art-frame'],
  ['entrance', 'shoe-cabinet coat-rack mirror sideboard side-table rug wall-light ceiling-light art-frame plant'],
  ['hall', 'shoe-cabinet coat-rack sideboard mirror rug wall-light ceiling-light art-frame plant bookshelf'],
  ['storage', 'tall-cabinet wardrobe-3 wardrobe-2 bookshelf chest wall-shelf base-cabinet wall-cabinet shoe-cabinet ceiling-light fridge washing-machine'],
  ['balcony', 'outdoor-chair outdoor-table planter plant plant-small stool rug'],
  ['terrace', 'outdoor-chair outdoor-table majlis planter plant plant-small rug coffee-table'],
  ['courtyard', 'majlis outdoor-chair outdoor-table planter plant plant-small rug coffee-table-round wall-light'],
  ['other', [...CATALOG.map(d => d.id).filter(id => id !== 'own-model'), ...FIXTURE_KINDS].join(' ')],
];
const things = new Map(FOR_ROOMS.map(([use, ids]) => [use, ids.split(' ')]));

/** Ids of the catalogue, and kinds of fixtures. */
export const piecesFor = (use: RoomUse): string[] => [...things.get(use)!];

/** The name of a thing and its usual width and depth in centimetres. */
export function thingOf(id: string, lang: Lang): { name: string; size: [number, number] } {
  const { names, size } = isFixture(id) ? shapeOf(id) : catalogById.get(id)!;
  return { name: names[lang], size: [cm(size[0]), cm(size[2])] };
}

const drawings = new Map<string, string>();
/** A small drawing, for things that have no photograph, or while it did not load. */
export function drawingOf(id: string): string {
  const drawing = drawings.get(id) ?? `data:image/svg+xml,${encodeURIComponent(itemDrawing(isFixture(id) ? shapeOf(id) : catalogById.get(id)!))}`;
  drawings.set(id, drawing);
  return drawing;
}

/** False for the favourite of an older version of the page, and for own models, which have rows of their own below the pictures. */
export const isThing = (id: string): boolean => isFixture(id) || (id !== 'own-model' && catalogById.has(id));

const byName = (text: string, lang: Lang): FixtureKind[] => FIXTURE_KINDS.filter(kind => fixtureName(kind, lang).toLowerCase().includes(text.trim().toLowerCase()));
// The search of the furniture may know what is built in as well, with all the words that people use for it. Otherwise the names count.
const findFixtures = (search as { findFixtures?: typeof byName }).findFixtures ?? byName;

/** Everything whose name, kind or room fits what somebody typed, in either language. The best comes first. */
export const findThings = (text: string, lang: Lang): string[] => [...search.findItems(text, lang).map(d => d.id), ...findFixtures(text, lang)];

/** A part of the list: a room of this home, or a kind of room that it does not have. */
export interface Shelf { key: string; name: string; use: RoomUse; room: string | null }

/** No home is without them: somebody whose kitchen is a corner of the living room looks for it as well. */
const ALWAYS: readonly RoomUse[] = ['living', 'bedroom', 'kitchen', 'bathroom'];

export function shelvesOf(plan: Plan, lang: Lang): Shelf[] {
  const uses = FOR_ROOMS.map(([use]) => use), kinds = uses.filter(use => !plan.rooms.some(r => r.use === use)).map(use => ({ key: `kind:${use}`, name: useNames[lang][use], use, room: null }));
  const near = [...plan.rooms.map(({ id, use }) => ({ key: id, name: roomName(plan, id, lang), use, room: id })), ...kinds.filter(k => ALWAYS.includes(k.use))];
  return [...near.sort((a, b) => uses.indexOf(a.use) - uses.indexOf(b.use)), ...kinds.filter(k => !ALWAYS.includes(k.use))];
}
