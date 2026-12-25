import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURE_KINDS } from '../plan/index.ts';
import { fixtureNames, LANGS, useNames } from '../plan/words.ts';
import { CATALOG, furnitureCategories, type FurnitureCategory } from './catalog.ts';
import { findFixtures, findItems } from './search.ts';

/** Whatever language the page is in, the same words find the same pieces. */
const found = (text: string): string[] => {
  const [en, ar] = LANGS.map(lang => findItems(text, lang).map(c => c.id));
  assert.deepEqual([...ar].sort(), [...en].sort(), text);
  return en;
};
const kinds = (Object.keys(furnitureCategories) as FurnitureCategory[]).filter(k => k !== 'own');
const allOf = (kind: FurnitureCategory): string[] => CATALOG.filter(c => c.category === kind).map(c => c.id);
const all = CATALOG.map(c => c.id);

/** What people type, and the piece they mean. */
const SEARCHES: [string, string][] = [
  ['sofa', 'sofa-3'], ['Couch', 'sofa-3'], ['sofa corner', 'sofa-l'], ['night stand', 'nightstand'], ['crib', 'cot'], ['closet', 'wardrobe-2'], ['refrigerator', 'fridge'], ['stove', 'cooker'],
  ['TV', 'tv-unit'], ['carpet', 'rug'], ['chandelier', 'pendant'], ['book shelf', 'bookshelf'], ['sink', 'vanity'],
  ['كنب', 'sofa-3'], ['كنبة زاوية', 'sofa-l'], ['الدولاب', 'wardrobe-2'], ['غساله', 'washing-machine'], ['الثلاجة', 'fridge'], ['مكتبة', 'bookshelf'], ['زولية', 'rug'], ['كومدينة', 'nightstand'], ['طاولة سفرة', 'dining-table'],
  ['تسريحة', 'chest'], ['جزامة', 'shoe-cabinet'], ['جلسة خارجية', 'outdoor-chair'],
];

/** The same with one letter wrong, missing, too many or in the wrong place. */
const MISTAKES: [string, string][] = [
  ['sfoa', 'sofa-3'], ['wardobe', 'wardrobe-2'], ['refridgerator', 'fridge'], ['curtian', 'curtain'], ['mirorr', 'mirror'], ['cofee table', 'coffee-table'], ['washng machine', 'washing-machine'], ['armchiar', 'armchair'],
  ['كنيه', 'sofa-3'], ['تلاجة', 'fridge'], ['طوالة وسط', 'coffee-table'], ['سحادة', 'rug'], ['غسلة', 'washing-machine'], ['دلاب', 'wardrobe-2'], ['مكنبة', 'bookshelf'],
];

test('40 searches in both languages: the piece people mean is among the first three', () => {
  assert.equal(SEARCHES.length + MISTAKES.length, 40);
  for (const [text, id] of [...SEARCHES, ...MISTAKES]) for (const lang of LANGS) {
    const ids = findItems(text, lang).map(c => c.id);
    assert.ok(ids.slice(0, 3).includes(id), `${text} (${lang}): ${ids.slice(0, 5).join(', ') || 'nothing'}, not ${id}`);
  }
});

test('a word for a kind finds all its pieces', () => {
  const typed: Partial<Record<FurnitureCategory, string[]>> = {
    seating: ['chairs', 'seats', 'كراسي', 'مقاعد'], tables: ['table', 'الطاولات'], beds: ['bed', 'سراير'], storage: ['cupboards', 'shelves', 'خزائن', 'أرفف', 'رفوف', 'دواليب'], kitchen: ['kitchens', 'المطبخ'],
    bathroom: ['bath', 'حمام', 'دورة المياه'], light: ['lamp', 'lights', 'لمبات', 'إنارة'], decor: ['decor', 'ديكورات'], outdoor: ['balcony', 'garden', 'terrace', 'بلكونة', 'الحوش', 'حديقه'],
  };
  for (const kind of kinds) for (const text of [...Object.values(furnitureCategories[kind]), ...typed[kind]!]) assert.deepEqual(allOf(kind).filter(id => !found(text).includes(id)), [], text);
  // what carries the word itself comes first, then what only belongs to the kind, then what only stands in such a room
  for (const text of ['chairs', 'كراسي']) assert.deepEqual(found(text).slice(0, 5).sort(), ['armchair', 'dining-chair', 'office-chair', 'outdoor-chair', 'stool'], text);
  assert.deepEqual(found('المطبخ').slice(0, allOf('kitchen').length).sort(), allOf('kitchen').sort());
  assert.ok(found('المطبخ').includes('dining-table'));
});

test('the name of a room finds what people put into it', () => {
  const rooms: [string[], string[]][] = [
    [['bed room', useNames.en.bedroom, useNames.ar.bedroom, 'غرفة نوم'], ['bed-double', 'nightstand', 'wardrobe-2', 'curtain']], [[useNames.en.living, useNames.ar.living, 'معيشة'], ['sofa-3', 'coffee-table', 'tv-unit', 'rug']],
    [[useNames.en.guest, useNames.ar.guest], ['majlis', 'sofa-3', 'coffee-table']], [[useNames.en.study, useNames.ar.study], ['desk', 'office-chair', 'bookshelf']], [[useNames.en.entrance, useNames.ar.entrance], ['shoe-cabinet', 'coat-rack', 'mirror']],
    [[useNames.en.kids, useNames.ar.kids], ['bed-single', 'cot', 'desk']], [[useNames.en.dining, useNames.ar.dining], ['dining-table', 'dining-chair', 'pendant']], [[useNames.en.laundry, useNames.ar.laundry], ['washing-machine']],
  ];
  for (const [texts, ids] of rooms) for (const text of texts) assert.deepEqual(ids.filter(id => !found(text).includes(id)), [], text);
  assert.ok(!found('غرفة نوم').includes('fridge'));
  assert.equal(findItems('المجلس', 'ar')[0].id, 'majlis');
});

test('the list follows while somebody types', () => {
  for (const [word, id] of [['wardrobe', 'wardrobe-2'], ['الثلاجة', 'fridge'], ['طاولات', 'desk'], ['dining chairs', 'dining-chair'], ['نباتات', 'plant']]) for (let n = 2; n <= word.length; n++) assert.ok(found(word.slice(0, n)).includes(id), word.slice(0, n));
  // while a word is right, nothing that only looks like it is offered
  assert.deepEqual(['rug', 'gas', 'king', 'مكتبة'].map(found), [['rug'], ['cooker'], ['bed-king'], ['bookshelf']]); assert.ok(!found('desk').includes('dining-table'));
  // a whole word comes before the beginning of another one, here of "lower"
  assert.deepEqual(found('low'), ['coffee-table', 'coffee-table-round', 'base-cabinet', 'base-cabinet-wide']);
  // three letters are too few to guess what was meant
  assert.deepEqual([found('dsk'), found('dsek')], [[], found('desk')]);
});

test('spelling that nobody thinks about', () => {
  for (const same of [['أريكة', 'اريكه', 'الأريكة', 'أَريكة', 'أريـــكة'], ['لوحة', 'لوحات', 'واللوحة'], ['Décor', 'decor'], ['خزائن', 'خزاين'], ['child’s cot', 'CHILD\'S COT'], ['3 seats', '٣ seats', '۳ seat'], ['كراسي', 'كرااسى'], ['bed', 'beds'], ['للمطبخ', 'مطبخ']]) {
    for (const text of same) assert.deepEqual(found(text), found(same[0]), text);
    assert.ok(found(same[0]).length > 0, same[0]);
  }
});

test('more words show less, and a word that means nothing here is no reason to show nothing', () => {
  assert.deepEqual(found('corner sofa'), ['sofa-l']); assert.deepEqual(found('كنبة زاوية'), ['sofa-l']);
  assert.deepEqual(found('white leather sofa'), found('sofa')); assert.deepEqual(found('كنبة رمادية'), found('كنبة'));
  assert.deepEqual(found('a chair for the desk'), found('desk chair'));
  for (const text of ['xqzw', 'helicopter', 'men’s', 'طيارة', '9999']) assert.deepEqual(found(text), [], text);
  for (const text of ['', '   ', '…', 'ال']) assert.deepEqual(found(text), all, text);
});

test('every piece is found by its own name in both languages, before others', () => {
  for (const item of CATALOG) for (const lang of LANGS) {
    const ids = findItems(item.names[lang], lang).map(c => c.id);
    assert.ok(ids.slice(0, 2).includes(item.id), `${item.names[lang]}: ${ids.slice(0, 4).join(', ')}`);
  }
});

test('the toilet and the shower are in the same list', () => {
  for (const kind of FIXTURE_KINDS) for (const lang of LANGS) assert.equal(findFixtures(fixtureNames[lang][kind], lang)[0], kind);
  const typed: [string, string][] = [['wc', 'toilet'], ['مرحاض', 'toilet'], ['دش', 'shower'], ['bath tub', 'bathtub'], ['wash basin', 'basin'], ['tiolet', 'toilet'], ['مغسله', 'basin']];
  for (const [text, kind] of typed) for (const lang of LANGS) assert.equal(findFixtures(text, lang)[0], kind, text);
  assert.deepEqual(findFixtures('الحمام', 'ar').sort(), ['basin', 'bathtub', 'shower', 'toilet']);
  assert.deepEqual([findFixtures('sofa', 'en'), findFixtures('', 'en')], [[], [...FIXTURE_KINDS]]);
  // the two are one list: what fits better in one of them leaves out the rest of the other, and a word that one knows is not misspelled in the other
  for (const text of ['kitchen sink', 'مغسلة مطبخ']) assert.deepEqual([found(text), findFixtures(text, 'en')], [[], ['kitchen-sink']], text);
  for (const text of ['كرسي الحمام', 'كرسي حمام']) assert.deepEqual([found(text), findFixtures(text, 'en')], [[], ['toilet']], text);
  assert.deepEqual(findFixtures('مجلس', 'ar'), []);
});
