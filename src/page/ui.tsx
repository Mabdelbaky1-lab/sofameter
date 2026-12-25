// The basic parts that every screen is made of. The page and the card "Will it get in?" both use them. Their look stands in
// page.css, and tests/pages/parts.html shows all of them at once.
import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react';
import type { PageStudio, XY } from '../scene/page.ts';
import { Icon, type IconName } from './icons.tsx';

export { Button, type ButtonProps } from './button.tsx';
export { Icon, LanguageWord, type IconName } from './icons.tsx';
export { Dialog, Sheet, type DialogProps, type SheetProps } from './panels.tsx';
export { SizeField, Sizes, type SizeFieldProps } from './size.tsx';
export { Speak, useLang, useSay } from './speak.tsx';

export interface RowProps {
  /** Without one the words stand under the words of the other rows all the same. */
  icon?: IconName;
  /** Small words at the end: "Sample", "cm". */
  note?: ReactNode;
  /** An arrow at the end: something else opens. */
  leads?: boolean;
  /** The one that is open now, in a list. */
  current?: boolean;
  /** An address outside of this page. */
  href?: string;
  lang?: string;
  look?: string;
  onClick?(): void;
  children: ReactNode;
}
/** A row of a menu. A row with a size in it is written by hand: <div className="row-b"><Icon … /><SizeField … /></div>. */
export function Row({ icon, note, leads, current, href, lang, look, onClick, children }: RowProps) {
  const inside = <>{icon ? <Icon name={icon} /> : <span className="i" />}<span>{children}</span>{note !== undefined && <small>{note}</small>}{leads && <Icon name="next" />}</>;
  const all = { className: look ? `row-b ${look}` : 'row-b', lang, onClick, 'aria-current': current || undefined };
  return href ? <a {...all} href={href} target="_blank" rel="noreferrer">{inside}</a> : <button {...all} type="button">{inside}</button>;
}

export interface ChoiceProps<T extends string> { name: string; value: T | null; options: readonly { value: T; words: ReactNode }[]; onChange(value: T): void }
/** One of two or three. */
export const Choice = <T extends string>({ name, value, options, onChange }: ChoiceProps<T>) => (
  <div className={options.length === 3 ? 'kinds three3' : 'kinds'} role="group" aria-label={name}>
    {options.map(o => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => { onChange(o.value); }}>{o.words}</button>)}
  </div>
);

const SIGNS = { yes: 'check', care: 'about', no: 'wrong', size: 'tape' } as const;
/** An answer: always a sign and words, never only a colour. size: a yellow sign with a measure. */
export const Sign = ({ tone, children }: { tone: 'yes' | 'care' | 'no' | 'size'; children: ReactNode }) => (
  <span className={`sign ${tone === 'size' ? 'measure' : tone}`}><Icon name={SIGNS[tone]} />{children}</span>
);

/** Something that does not fit, on a sheet: what it is, and what to do. */
export const Wrong = ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
  <div className="wrong" role="status"><Icon name="wrong" /><p><b>{title}</b>{children && <span>{children}</span>}</p></div>
);

export const Fold = ({ title, open = false, children }: { title: string; open?: boolean; children: ReactNode }) => (
  <details className="fold" open={open}><summary>{title}<Icon name="down" /></summary>{children}</details>
);

export const Tick = ({ checked, onChange, children }: { checked: boolean; onChange(on: boolean): void; children: ReactNode }) => (
  <label className="tick"><input type="checkbox" checked={checked} onChange={e => { onChange(e.target.checked); }} /><span>{children}</span></label>
);

/** How far something has come, from 0 to 1. */
export const Progress = ({ share, name }: { share: number; name: string }) => <progress aria-label={name} max={1} value={share} />;

export interface SliderProps {
  name: string;
  value: number;
  max: number;
  step: number;
  /** What is read out for a value. */
  words(value: number): string;
  /** Yellow marks, for example the narrow places of a film. */
  marks?: readonly { at: number; name: string }[];
  onChange(value: number): void;
}
export function Slider({ name, value, max, step, words, marks = [], onChange }: SliderProps) {
  const id = useId();
  return (
    <div className="slider">
      {marks.map(m => <i key={m.at} style={{ '--at': max ? m.at / max : 0 } as CSSProperties} />)}
      <input
        type="range" aria-label={name} aria-valuetext={words(value)} aria-describedby={marks.length ? id : undefined}
        min={0} max={max} step={step} value={value} onChange={e => { onChange(Number(e.target.value)); }}
      />
      {marks.length > 0 && <span id={id} className="quiet">{marks.map(m => m.name).join(', ')}</span>}
    </div>
  );
}

export interface PinProps {
  stage: Pick<PageStudio, 'screenOf' | 'onDrawn'>;
  at: XY;
  height?: number;
  /** The flag hangs under its place instead of standing on it. */
  below?: boolean;
  children: ReactNode;
}
/** Something that stands at a point of the home, on top of the picture. */
export function Pin({ stage, at: [x, y], height = 0, below, children }: PinProps) {
  const box = useRef<HTMLDivElement>(null);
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
  return <div ref={box} className={below ? 'pin below' : 'pin'}>{children}</div>;
}
