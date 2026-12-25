// The search in the list of furniture. It knows the names, what else people call the pieces, their kinds and their rooms,
// in English and in Arabic whatever language the page is in, and it forgives one wrong letter in a word.
import { plainDigits } from '../plan/typed.ts';
import { FIXTURE_KINDS, type FixtureKind, type RoomUse } from '../plan/types.ts';
import { fixtureNames, useNames, type Lang } from '../plan/words.ts';
import { CATALOG, furnitureCategories, type CatalogItem, type FurnitureCategory } from './catalog.ts';

/** What people call a piece besides its name, and the rooms they furnish with it. */
const PIECES: Record<string, { also: string; rooms: RoomUse[] }> = {
  'sofa-3': { also: 'couch settee 3 three seater كنب أريكة صوفا طقم ثلاث مقاعد', rooms: ['living', 'guest'] },
  'sofa-2': { also: 'couch settee loveseat 2 two seater كنب أريكة صوفا مقعدين', rooms: ['living', 'guest'] },
  'sofa-l': { also: 'couch sectional L shaped كنب أريكة صوفا ركنة حرف', rooms: ['living', 'guest'] },
  armchair: { also: 'arm chair single reading كرسي كراسي فردي كنب كنبة أريكة صوفا', rooms: ['living', 'guest', 'bedroom'] },
  majlis: { also: 'majlis floor sofa cushions arabic مجلس مجالس جلسة عربية كنب عربي مساند مراكي قعدة', rooms: ['guest', 'living', 'courtyard', 'terrace'] },
  'dining-chair': { also: 'chair كراسي سفرة أكل', rooms: ['dining', 'kitchen'] },
  'office-chair': { also: 'desk chair swivel gaming computer كراسي دوار كمبيوتر', rooms: ['study', 'kids'] },
  stool: { also: 'chair high counter كراسي عالي كاونتر', rooms: ['kitchen'] },
  'coffee-table': { also: 'centre center low طاولة قهوة تقديم', rooms: ['living', 'guest'] },
  'coffee-table-round': { also: 'centre center low circle طاولة قهوة تقديم مدورة', rooms: ['living', 'guest'] },
  'dining-table': { also: 'eating طاولة سفرة أكل', rooms: ['dining', 'kitchen'] },
  'dining-table-round': { also: 'eating circle طاولة سفرة أكل مدورة', rooms: ['dining', 'kitchen'] },
  desk: { also: 'office table computer writing مكتب كمبيوتر دراسة مذاكرة', rooms: ['study', 'kids', 'bedroom'] },
  'side-table': { also: 'end small طاولة خدمة صغيرة', rooms: ['living', 'guest', 'bedroom'] },
  'bed-single': { also: 'mattress one سرير نفر فردي مرتبة', rooms: ['bedroom', 'kids'] },
  'bed-double': { also: 'mattress queen two سرير نفرين مرتبة كوين', rooms: ['bedroom'] },
  'bed-king': { also: 'mattress king master سرير كينغ كنج كبير نفرين مرتبة', rooms: ['bedroom'] },
  nightstand: { also: 'nightstand night stand bedside cabinet كومدينة كومدينو كوميدينو كمدينة طاولة سرير', rooms: ['bedroom', 'kids'] },
  cot: { also: 'crib cradle baby bed سرير بيبي رضيع مواليد مهد', rooms: ['kids', 'bedroom'] },
  'wardrobe-2': { also: 'closet cupboard armoire clothes دولاب دواليب خزانة خزائن ملابس كبت', rooms: ['bedroom', 'kids'] },
  'wardrobe-3': { also: 'closet cupboard armoire clothes دولاب دواليب خزانة خزائن ملابس كبت', rooms: ['bedroom'] },
  chest: { also: 'dresser dressing table drawer cabinet درج أدراج تسريحة شفنيرة', rooms: ['bedroom', 'kids'] },
  bookshelf: { also: 'bookshelf bookshelves bookcase book shelf case library مكتبة رف رفوف كتب', rooms: ['study', 'living', 'kids'] },
  sideboard: { also: 'buffet console credenza cabinet بوفيه كونسول خزانة', rooms: ['dining', 'living', 'entrance'] },
  'tv-unit': { also: 'tv television stand table screen media تلفزيون تلفاز شاشة طاولة', rooms: ['living', 'guest', 'bedroom'] },
  'wall-shelf': { also: 'shelf shelves floating رف رفوف معلق', rooms: ['living', 'study', 'kids'] },
  'shoe-cabinet': { also: 'shoe rack جزامة جزم أحذية', rooms: ['entrance', 'hall'] },
  'coat-rack': { also: 'coat rack hanger clothes شماعة تعليقة علاقة عبايات معاطف', rooms: ['entrance', 'hall', 'bedroom'] },
  'base-cabinet': { also: 'cupboard cabinetry lower base unit كاونتر دولاب دواليب خزانة خزائن', rooms: ['kitchen', 'laundry'] },
  'base-cabinet-wide': { also: 'cupboard cabinetry lower base unit worktop كاونتر دولاب دواليب خزانة خزائن', rooms: ['kitchen', 'laundry'] },
  island: { also: 'counter worktop كاونتر', rooms: ['kitchen'] },
  'wall-cabinet': { also: 'cupboard cabinetry wall دولاب دواليب خزانة خزائن معلقة', rooms: ['kitchen', 'laundry'] },
  'tall-cabinet': { also: 'cupboard cabinetry pantry larder دولاب دواليب خزانة خزائن مونة مؤونة', rooms: ['kitchen', 'laundry'] },
  fridge: { also: 'refrigerator freezer appliance براد فريزر أجهزة', rooms: ['kitchen'] },
  cooker: { also: 'stove oven hob range gas appliance فرن بوتاجاز غاز طباخ أجهزة', rooms: ['kitchen'] },
  'range-hood': { also: 'range extractor fan appliance شفاط هود مدخنة أجهزة', rooms: ['kitchen'] },
  'washing-machine': { also: 'washer laundry dryer appliance غسالة نشافة آلة غسيل ملابس أجهزة', rooms: ['laundry', 'bathroom'] },
  vanity: { also: 'sink washbasin wash vanity مغاسل حوض دولاب', rooms: ['bathroom'] },
  mirror: { also: 'مراية مرايا', rooms: ['bathroom', 'bedroom', 'entrance'] },
  'towel-rail': { also: 'towel holder rack فوط فوطة منشفة حمالة علاقة', rooms: ['bathroom'] },
  'floor-lamp': { also: 'standing light أباجورات لمبة ستاند واقفة', rooms: ['living', 'guest', 'bedroom'] },
  pendant: { also: 'hanging chandelier light ثريا ثريات نجفة لمبة', rooms: ['dining', 'living', 'guest'] },
  'ceiling-light': { also: 'lamp spot downlight لمبة سبوت لايت كشاف', rooms: ['bedroom', 'kitchen', 'hall'] },
  'wall-light': { also: 'sconce light لمبة أبليك جدار', rooms: ['bedroom', 'hall'] },
  'table-lamp': { also: 'desk bedside reading light أباجورات لمبة مكتب', rooms: ['bedroom', 'living', 'study'] },
  rug: { also: 'carpet mat سجاد زولية زوالي زل موكيت بساط', rooms: ['living', 'guest', 'bedroom'] },
  curtain: { also: 'curtain drapes blinds window ستاير ستائر برادي شباك نافذة', rooms: ['living', 'guest', 'bedroom'] },
  'art-frame': { also: 'picture painting poster art wall frame صورة صور برواز إطار جدار', rooms: ['living', 'guest', 'hall'] },
  plant: { also: 'tree green flower نبات زرع زرعة شجرة خضرة', rooms: ['living', 'guest', 'balcony', 'courtyard'] },
  'plant-small': { also: 'green flower نبات زرع زرعة ورد خضرة', rooms: ['living', 'study', 'balcony'] },
  'outdoor-chair': { also: 'garden patio chair كراسي جلسة خارجية حديقة', rooms: ['balcony', 'terrace', 'courtyard'] },
  'outdoor-table': { also: 'garden patio طاولة جلسة خارجية حديقة', rooms: ['balcony', 'terrace', 'courtyard'] },
  planter: { also: 'flower pot planter زرع ورد أصيص مركن', rooms: ['balcony', 'terrace', 'courtyard'] },
  'own-model': { also: 'own import file glb gltf ملف موديل', rooms: [] },
};

const FIXTURES: Record<FixtureKind, { also: string; rooms: RoomUse[] }> = {
  toilet: { also: 'wc loo lavatory seat مرحاض تواليت كرسي عربي إفرنجي', rooms: ['bathroom'] },
  basin: { also: 'sink wash hand basin مغاسل حوض يدين', rooms: ['bathroom'] },
  'kitchen-sink': { also: 'basin مجلى حوض صحون', rooms: ['kitchen'] },
  shower: { also: 'دش دوش مروش', rooms: ['bathroom'] },
  bathtub: { also: 'bath tub jacuzzi جاكوزي مغطس حوض استحمام', rooms: ['bathroom'] },
};

/** What people type instead of the name of a kind. */
const KINDS: Record<FurnitureCategory, string> = {
  seating: 'chairs seats كراسي مقاعد جلسات', tables: 'ترابيزات طربيزات', beds: 'sleeping سراير سرير نوم', storage: 'cupboards cabinets shelves closets دواليب خزانة أرفف رفوف تخزين',
  kitchen: 'مطابخ', bathroom: 'bath restroom washroom حمام', light: 'lights lighting لمبات أنوار إنارة مصابيح أباجورات', decor: 'decor زينة اكسسوارات', outdoor: 'outside patio terrace yard roof بلكونة تراس حوش سطح حديقة', own: '',
};

/** The same for rooms. */
const ROOMS: Partial<Record<RoomUse, string>> = {
  living: 'lounge sitting معيشة جلوس صالون', dining: 'سفرة أكل', bedroom: 'bed room master نوم رئيسية', bathroom: 'bath حمام', hall: 'hallway سيب', guest: 'reception guests ضيوف استقبال', study: 'study work مذاكرة عمل',
  laundry: 'غسيل', balcony: 'بلكونة', terrace: 'roof سطح', entrance: 'entrance entry', kids: 'kids baby nursery بيبي عيال', courtyard: 'yard patio فناء حديقة',
};

const SMALL_WORDS = new Set(['a', 'an', 'and', 'for', 'in', 'of', 'the', 'with', 'و', 'في', 'مع', 'من']);

/** The words of a text as they are compared: no capitals, no accents or vowel signs, one form for letters that are often mixed up, no article and no plural. */
const wordsOf = (text: string): string[] => plainDigits(text.toLowerCase().normalize('NFKD')).replace(/[\p{M}\u0640'’]/gu, '').replace(/ى/g, 'ي').replace(/ة/g, 'ه').split(/[^\p{L}\p{N}]+/u)
  .filter(word => !SMALL_WORDS.has(word)).map(word => word.replace(/^(?:و?ال|لل)/, '').replace(/^(.{3,})ات$/, '$1ه').replace(/^(.{3,})s$/, '$1')).filter(Boolean);

interface Entry {
  what: CatalogItem | FixtureKind;
  names: Record<Lang, string[]>;
  /** Words that count less than the names, and each list less than the one before it. */
  others: string[][];
}

const entry = (what: Entry['what'], names: Record<Lang, string>, also: string, kind: string, rooms: RoomUse[]): Entry => ({
  what, names: { en: wordsOf(names.en), ar: wordsOf(names.ar) }, others: [also, kind, rooms.map(use => `${useNames.en[use]} ${useNames.ar[use]} ${ROOMS[use] ?? ''}`).join(' ')].map(wordsOf),
});

const LIST: Entry[] = [
  ...CATALOG.map(item => {
    const { also, rooms } = PIECES[item.id] ?? { also: '', rooms: [] }, kind = furnitureCategories[item.category];
    return entry(item, item.names, also, `${kind.en} ${kind.ar} ${KINDS[item.category]}`, rooms);
  }),
  ...FIXTURE_KINDS.map(kind => entry(kind, { en: fixtureNames.en[kind], ar: fixtureNames.ar[kind] }, FIXTURES[kind].also, '', FIXTURES[kind].rooms)),
];

/** Is the text the beginning of the word, apart from one letter that is wrong, missing, too many or swapped with the next one? */
function looksLike(word: string, text: string): boolean {
  let i = 0;
  while (i < text.length && text[i] === word[i]) i++;
  const goesOn = (ofWord: number, ofText: number): boolean => word.startsWith(text.slice(i + ofText), i + ofWord);
  return goesOn(1, 1) || goesOn(1, 0) || goesOn(0, 1) || (text[i] === word[i + 1] && text[i + 1] === word[i] && goesOn(2, 2));
}

/** What knows the most of the typed words. The best come first: a name before a kind, and a whole word before a beginning. */
function search(text: string, lang: Lang): Entry['what'][] {
  const words = wordsOf(text);
  if (!words.length) return LIST.map(e => e.what);
  const results = LIST.map(({ what, names, others }) => ({ what, lists: [names[lang], names[lang === 'ar' ? 'en' : 'ar'], ...others], known: 0, rank: 0 }));
  for (const typed of words) {
    const ranks = (fits: (word: string) => boolean, fitsWell: (word: string) => boolean): number[] => results.map(({ lists }) => {
      const list = lists.findIndex(known => known.some(fits));
      return list < 0 ? -1 : list * 2 + (lists[list].some(word => fits(word) && fitsWell(word)) ? 0 : 1);
    });
    let found = ranks(word => word.startsWith(typed), word => word === typed);
    // a word that nothing here begins with is misspelled; few people get the first letter wrong
    if (typed.length > 3 && found.every(rank => rank < 0)) found = ranks(word => looksLike(word, typed), word => word[0] === typed[0]);
    found.forEach((rank, i) => { if (rank >= 0) { results[i].known++; results[i].rank += rank; } });
  }
  const most = Math.max(1, ...results.map(r => r.known));
  return results.filter(r => r.known === most).sort((a, b) => a.rank - b.rank).map(r => r.what);
}

export const findItems = (text: string, lang: Lang): CatalogItem[] => search(text, lang).filter((what): what is CatalogItem => typeof what === 'object');
/** The toilet and the others belong to the plan, but people look for them in the same list. */
export const findFixtures = (text: string, lang: Lang): FixtureKind[] => search(text, lang).filter((what): what is FixtureKind => typeof what === 'string');
