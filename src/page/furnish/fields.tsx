// Fields for what is no size in whole centimetres: other numbers, something between two ends, and words.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { newGesture } from '../../core/store.ts';
import { page } from '../state.ts';
import { Slider, useSay } from '../ui.tsx';
import { readNumber } from './numbers.ts';

/** The Enter key: what was typed counts. A phone also puts its keyboard away, and then it counts because the focus goes, and not a second time. */
export function enter(field: HTMLInputElement, finish: () => void): void {
  if (page.getState().touch) field.blur(); else finish();
}

interface NumberFieldProps {
  label: string;
  /** null: the field is empty, and it may be. */
  value: number | null;
  /** What goes. For a size the refusal names both ends. */
  range?: [least: number, most: number];
  /** What stands behind the number. */
  unit?: string;
  onChange(value: number | null): void;
}

/** An angle, a price, half a centimetre, or a joint of three millimetres. */
export function NumberField({ label, value, range, unit = '', onChange }: NumberFieldProps) {
  const say = useSay(), id = useId(), [draft, setDraft] = useState<string | null>(null), [wrong, setWrong] = useState<string | null>(null);
  const forget = (): void => { setDraft(null); setWrong(null); };
  // it was changed somewhere else, for example by "Undo"
  useEffect(forget, [value]);

  const finish = (): void => {
    if (draft === null) return;
    const typed = readNumber(draft), outside = typed !== null && !!range && (typed < range[0] || typed > range[1]);
    // as in every field: a number that cannot be stays there to be corrected, and is never changed into another one
    if (outside || (typed === null && draft.trim())) {
      setWrong(outside && unit ? say('error.range', { from: `${range[0]} ${unit}`, to: `${range[1]} ${unit}` }) : say('error.number'));
      return;
    }
    forget();
    if (typed !== value) onChange(typed);
  };
  const press = (e: KeyboardEvent<HTMLInputElement>): void => {
    // only what was typed is forgotten. Once more, and the card closes
    if (e.key === 'Escape' && draft !== null) { e.preventDefault(); forget(); }
    if (e.key === 'Enter') enter(e.currentTarget, finish);
  };
  return (
    <>
      <div className="size">
        <label htmlFor={id}>{label}</label>
        <div className="val free">
          <input
            id={id} type="text" inputMode="decimal" autoComplete="off" enterKeyHint="done" placeholder="–" value={draft ?? (value === null ? '' : String(value))}
            aria-invalid={wrong !== null} aria-describedby={wrong ? `${id}wrong` : unit ? `${id}unit` : undefined}
            onChange={e => { setWrong(null); setDraft(e.target.value); }} onFocus={e => { e.currentTarget.select(); }} onBlur={finish} onKeyDown={press}
          />
          {unit && <span id={`${id}unit`}>{unit}</span>}
        </div>
      </div>
      {wrong && <p id={`${id}wrong`} className="bad" role="alert">{wrong}</p>}
    </>
  );
}

interface LevelProps { name: string; value: number; max: number; step: number; words(value: number): string; /** All that one pull passes has the same gesture. */ onChange(value: number, gesture: string): void }

/** Somewhere between two ends, with its name and its value above it. */
export function Level({ name, value, max, step, words, onChange }: LevelProps) {
  const gesture = useRef(''), begin = (): void => { gesture.current = newGesture(); };
  return (
    <div className="level" onPointerDown={begin} onFocus={begin}>
      <p aria-hidden="true"><span>{name}</span><span>{words(value)}</span></p>
      <Slider name={name} value={value} max={max} step={step} words={words} onChange={v => { onChange(v, gesture.current); }} />
    </div>
  );
}

interface TextFieldProps { label: string; value: string; most: number; /** Several lines. */ long?: boolean; placeholder?: string; onChange(text: string, gesture: string): void }

/** Words that somebody writes. They count at once, and everything until the focus goes on is one step for "Undo". */
export function TextField({ label, value, most, long, placeholder, onChange }: TextFieldProps) {
  const id = useId(), gesture = useRef(''), [draft, setDraft] = useState<string | null>(null);
  const field = {
    id, placeholder, maxLength: most, dir: 'auto', value: draft ?? value,
    onFocus: () => { gesture.current = newGesture(); },
    // the home keeps the words without the spaces at the end. In the field they stay as they are typed
    onChange: (e: { target: { value: string } }) => { setDraft(e.target.value); onChange(e.target.value, gesture.current); },
    onBlur: () => { setDraft(null); },
  };
  return <><label className="lab" htmlFor={id}>{label}</label>{long ? <textarea {...field} rows={3} /> : <input {...field} type="text" className="words" autoComplete="off" />}</>;
}
