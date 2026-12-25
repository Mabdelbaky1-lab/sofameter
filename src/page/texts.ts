// All words of the page, in both languages, from one table. Its note "use" says where a text stands.
import { NAME } from '../name.ts';
import type { Lang } from '../plan/words.ts';
import table from './texts.json' with { type: 'json' };

export type TextKey = keyof typeof table;
export type Values = Record<string, string | number>;
/** The right form for a number, as Intl.PluralRules names it. `by` says which value is counted; without it, it is n. */
export type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { by?: string; other: string };

const texts = table as Record<TextKey, Record<Lang, string | Forms>>;
/** In the built page the table comes in two halves, see vite.config.ts. rest.ts brings the second one. */
export const addTexts = (more: object): void => { Object.assign(texts, more); };
const rules: Record<Lang, Intl.PluralRules> = { en: new Intl.PluralRules('en'), ar: new Intl.PluralRules('ar') };

/** One text in one language. {app} is the name of the tool and is always filled in. */
export function say(lang: Lang, key: TextKey, values: Values = {}): string {
  const found = texts[key][lang], words = typeof found === 'string' ? found : found[rules[lang].select(Number(values[found.by ?? 'n']))] ?? found.other;
  return words.replace(/\{(\w+)\}/g, (whole, name: string) => (name === 'app' ? NAME[lang] : values[name] === undefined ? whole : apart(values[name])));
}

/** Names and sizes keep their own direction inside a sentence of the other language. */
const apart = (value: string | number): string => (typeof value === 'number' ? String(value) : `\u2068${value}\u2069`);
