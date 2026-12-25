// The language of everything on the page. A part asks for its words with useSay() and never knows which language it is.
import { createContext, useContext, type ReactNode } from 'react';
import type { Lang } from '../plan/words.ts';
import { say, type TextKey, type Values } from './texts.ts';

const Language = createContext<Lang>('en');
/** Everything inside speaks this language. */
export const Speak = ({ lang, children }: { lang: Lang; children: ReactNode }) => <Language.Provider value={lang}>{children}</Language.Provider>;
export const useLang = (): Lang => useContext(Language);
/** const say = useSay(); say('way.spare', { n: 8 }) */
export function useSay(): (key: TextKey, values?: Values) => string {
  const lang = useLang();
  return (key, values) => say(lang, key, values);
}
