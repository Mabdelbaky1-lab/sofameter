// Numbers with units, in both languages. Arabic texts use the digits 0-9, as most apps in the region do.
import type { Room } from './plan/home.ts';
import type { Lang } from './plan/words.ts';

const formats = new Map<string, Intl.NumberFormat>();
export function number(v: number, lang: Lang, digits = 0, least = 0): string {
  const key = `${lang}${digits}${least}`;
  let f = formats.get(key);
  if (!f) { f = new Intl.NumberFormat(lang === 'ar' ? 'ar-u-nu-latn' : 'en', { minimumFractionDigits: least, maximumFractionDigits: digits }); formats.set(key, f); }
  return f.format(v);
}

/** 12.4 m² */
export const squareMetres = (v: number, lang: Lang): string => `${number(v, lang, 1, 1)} ${lang === 'ar' ? 'م²' : 'm²'}`;
/** 4.20 m */
export const metres = (v: number, lang: Lang): string => `${number(v, lang, 2, 2)} ${lang === 'ar' ? 'م' : 'm'}`;
/** Width by depth, and the area: "4.20 × 3.10 m". A room that is no rectangle only has an area. */
export function roomSize(room: Pick<Room, 'polygon' | 'bounds' | 'area'>, lang: Lang): string {
  if (room.polygon.length !== 4) return squareMetres(room.area, lang);
  const [x0, y0, x1, y1] = room.bounds;
  return `${number(x1 - x0, lang, 2, 2)} × ${number(y1 - y0, lang, 2, 2)} ${lang === 'ar' ? 'م' : 'm'}`;
}
export type Unit = 'm' | 'cm' | 'mm';
const unitNames: Record<Lang, Record<Unit, string>> = { en: { m: 'm', cm: 'cm', mm: 'mm' }, ar: { m: 'م', cm: 'سم', mm: 'مم' } };
/** A size in the unit that was chosen under More, as it stands in a field: 5.20, 520 or 5200. */
export const sizeField = (cm: number, unit: Unit): string => (unit === 'm' ? (cm / 100).toFixed(2) : String(unit === 'mm' ? cm * 10 : cm));
/** The same with its unit, for signs and sentences: "5.20 m". */
export const sizeText = (cm: number, unit: Unit, lang: Lang): string => `${sizeField(cm, unit)} ${unitNames[lang][unit]}`;
/** Metres as whole centimetres, for input fields. */
export const cm = (v: number): number => Math.round(v * 100) || 0;
/** The sign of a currency where people know one, otherwise its three letters. */
export const currencyName = (code: string, lang: Lang): string => (lang === 'ar' ? ({ SAR: 'ر.س', AED: 'د.إ', EGP: 'ج.م', KWD: 'د.ك', QAR: 'ر.ق', BHD: 'د.ب', OMR: 'ر.ع', JOD: 'د.أ' } as Record<string, string>)[code] ?? code : code);
