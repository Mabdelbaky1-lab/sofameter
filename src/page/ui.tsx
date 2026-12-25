// The basic parts that every screen is made of. The page and the card "Will it get in?" both use them.
// STEP 1 ONLY: plain bodies that work, so that both can be built at the same time. Package 2 gives them their look
// (look.css). The names and the properties stay; new ones may be added.
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { readSize } from '../plan/typed.ts';
import type { Lang } from '../plan/words.ts';
import type { PageStudio, XY } from '../scene/page.ts';
import { sizeField, sizeText, type Unit } from '../units.ts';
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

/** The drawings lie in final/look/pages/icons. */
export type IconName =
  | 'about' | 'app' | 'check' | 'close' | 'copy' | 'cube' | 'day' | 'door' | 'down' | 'draw' | 'drawing' | 'evening' | 'find' | 'furnish' | 'grow'
  | 'height' | 'keys' | 'link' | 'list' | 'measure' | 'menu' | 'minus' | 'more' | 'name' | 'next' | 'night' | 'open' | 'opening' | 'orbit' | 'pause'
  | 'picture' | 'play' | 'plus' | 'redo' | 'remove' | 'room' | 'save' | 'source' | 'tape' | 'turn' | 'undo' | 'walk' | 'way' | 'window' | 'wrong';
export const Icon = ({ name }: { name: IconName }) => <svg className="i" data-icon={name} viewBox="0 0 24 24" aria-hidden="true" />;

export interface ButtonProps {
  /** strong: one on each screen. outline: the other way. plain: everything else. */
  kind?: 'strong' | 'outline' | 'plain';
  icon?: IconName;
  /** For a button without words. It is read out and shown under the mouse. */
  name?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick(): void;
  children?: ReactNode;
}
export const Button = ({ kind = 'plain', icon, name, pressed, disabled, onClick, children }: ButtonProps) => (
  <button type="button" className={`btn ${kind}`} aria-label={name} title={name} aria-pressed={pressed} disabled={disabled} onClick={onClick}>{icon && <Icon name={icon} />}{children}</button>
);

export interface SizeFieldProps {
  label: string;
  /** Null: nobody measured it yet, the field is empty. */
  cm: number | null;
  min: number;
  max: number;
  unit?: Unit;
  /** What stands under the number: "typed, stays", "only drawn" or "a guess". */
  mark?: 'typed' | 'drawn' | 'guess';
  /** One sentence below it. */
  note?: ReactNode;
  /** The yellow tape under the field, to pull the size longer or shorter. */
  tape?: boolean;
  /** Whole centimetres. exact = false: what was typed had to be rounded, and the field says so by itself. */
  onChange(cm: number, exact: boolean): void;
  /** While somebody pulls the tape. onChange comes at the end. */
  onPull?(cm: number): void;
}
export function SizeField({ label, cm, min, max, unit = 'cm', note, onChange }: SizeFieldProps) {
  const say = useSay(), lang = useLang(), id = useId(), shown = cm === null ? '' : sizeField(cm, unit);
  const [text, setText] = useState(shown), [wrong, setWrong] = useState<string | null>(null);
  useEffect(() => { setText(shown); setWrong(null); }, [shown]);
  const done = (): void => {
    const read = readSize(text, unit);
    if (!text.trim()) { setText(shown); setWrong(null); return; }
    // a number that cannot be is never changed into another one: it stays in the field, and the old size stays in the plan
    if (!read) { setWrong(say('error.number')); return; }
    if (read.cm < min || read.cm > max) { setWrong(say('error.range', { from: sizeText(min, unit, lang), to: sizeText(max, unit, lang) })); return; }
    setWrong(null);
    if (read.cm === cm) setText(shown); else onChange(read.cm, read.exact);
  };
  return (
    <div className="size">
      <label htmlFor={id}>{label}</label>
      <input id={id} dir="ltr" inputMode="decimal" autoComplete="off" aria-invalid={wrong !== null} value={text} onChange={e => setText(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done(); }} />
      {wrong ? <p role="alert">{wrong}</p> : note && <p>{note}</p>}
    </div>
  );
}

/** A sheet of paper over the picture. start: list and tools. end: cards. */
export const Sheet = ({ title, at, onClose, children }: { title: string; at: 'start' | 'end'; onClose?(): void; children: ReactNode }) => {
  const say = useSay();
  return <section className={`sheet ${at}`} aria-label={title}><h2>{title}</h2>{onClose && <Button icon="close" name={say('film.close')} onClick={onClose} />}{children}</section>;
};
/** An answer: always a sign and words, never only a colour. size: a yellow sign with a measure. */
export const Sign = ({ tone, children }: { tone: 'yes' | 'care' | 'no' | 'size'; children: ReactNode }) => <span className={`sign ${tone}`}><Icon name={tone === 'no' ? 'wrong' : tone === 'size' ? 'tape' : 'check'} />{children}</span>;
export const Fold = ({ title, open = false, children }: { title: string; open?: boolean; children: ReactNode }) => <details className="fold" open={open}><summary>{title}</summary>{children}</details>;
export const Tick = ({ checked, onChange, children }: { checked: boolean; onChange(on: boolean): void; children: ReactNode }) => <label className="tick"><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />{children}</label>;
/** How far something has come, from 0 to 1. */
export const Progress = ({ share, name }: { share: number; name: string }) => <progress aria-label={name} max={1} value={share} />;

export interface SliderProps { name: string; value: number; max: number; step: number; /** What is read out for a value. */ words(value: number): string; /** Yellow marks, for example the narrow places of a film. */ marks?: readonly { at: number; name: string }[]; onChange(value: number): void }
export const Slider = ({ name, value, max, step, words, onChange }: SliderProps) => <input className="slider" type="range" dir="ltr" aria-label={name} aria-valuetext={words(value)} min={0} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} />;

/** Something that stands at a point of the home, on top of the picture. */
export function Pin({ stage, at, height = 0, children }: { stage: Pick<PageStudio, 'screenOf' | 'onDrawn'>; at: XY; height?: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), [x, y] = at;
  useEffect(() => {
    const move = (): void => {
      const to = stage.screenOf([x, y], height), el = box.current;
      if (!el) return;
      el.hidden = !to;
      if (to) el.style.transform = `translate(${to[0]}px, ${to[1]}px)`;
    };
    move();
    return stage.onDrawn(move);
  }, [stage, x, y, height]);
  return <div ref={box} className="pin" style={{ position: 'absolute', left: 0, top: 0 }}>{children}</div>;
}
