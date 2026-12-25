// Small controls used by all panels. Fields hand over their value on Enter or when they are left, so that typing
// a number is one step for undo.
import { useEffect, useId, useState, type ReactNode } from 'react';

const ICONS = {
  undo: 'M9 7H15a5 5 0 0 1 0 10H8M9 7l3-3M9 7l3 3', redo: 'M15 7H9a5 5 0 0 0 0 10h7M15 7l-3-3M15 7l-3 3',
  cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5', plan: 'M4 4h16v16H4zM4 11h8M12 4v9M12 17v3M16 11h4', walk: 'M13 4.5a1.5 1.5 0 1 0 0-.01M12 8l-3 3v3M12 8l1 6 3 6M13 14l-3 6M13 10l4 2',
  home: 'M4 11l8-7 8 7M6 10v10h12V10', rooms: 'M4 4h16v16H4zM12 4v7M12 15v5M4 13h8', sofa: 'M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 12a2 2 0 0 1 4 0v3h10v-3a2 2 0 0 1 4 0v6H3zM6 18v2M18 18v2', look: 'M12 4a8 8 0 1 0 0 16c2 0 1-2 1-3s1-2 3-2h2a2 2 0 0 0 2-2 8 8 0 0 0-8-9zM8 11h.01M11 8h.01M15 9h.01',
  close: 'M6 6l12 12M18 6L6 18', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', plus: 'M12 5v14M5 12h14',
} as const;
export type IconName = keyof typeof ICONS;
export const Icon = ({ name }: { name: IconName }) => <svg className={`icon icon-${name}`} viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;

export const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="section"><h3>{title}</h3>{children}</section>;

/** Arabic keyboards type ٣ for 3. */
const digits = (text: string): string => text.replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15)).replace(/[٫,]/g, '.').trim();

export function NumberField({ label, value, unit, min, max, step = 1, onChange }: { label: string; value: number; unit?: string; min?: number; max?: number; step?: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value)), id = useId();
  useEffect(() => setText(String(value)), [value]);
  const give = (v: number): void => {
    const next = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
    setText(String(next));
    if (next !== value) onChange(next);
  };
  const done = (): void => { const v = Number(digits(text)); if (text.trim() === '' || !Number.isFinite(v)) setText(String(value)); else give(Math.round(v / step) * step); };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="with-unit" dir="ltr">
        <input id={id} type="text" inputMode="numeric" autoComplete="off" value={text} onChange={e => setText(e.target.value)} onBlur={done}
          onKeyDown={e => { if (e.key === 'Enter') done(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); give(value + (e.key === 'ArrowUp' ? step : -step)); } }} />
        {unit && <span className="unit">{unit}</span>}
      </span>
    </div>
  );
}

export function TextField({ label, value, placeholder, onChange }: { label: string; value: string; placeholder?: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value), id = useId();
  useEffect(() => setText(value), [value]);
  const done = (): void => { if (text !== value) onChange(text); };
  return <div className="field"><label htmlFor={id}>{label}</label><input id={id} type="text" dir="auto" maxLength={80} autoComplete="off" value={text} placeholder={placeholder} onChange={e => setText(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done(); }} /></div>;
}

export function SelectField({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label><select id={id} value={value} onChange={e => onChange(e.target.value)}>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></div>;
}

export function Choice<T extends string>({ label, value, options, onChange, hidden }: { label: string; value: T | null; options: [T, ReactNode][]; onChange: (v: T) => void; hidden?: boolean }) {
  return (
    <div className={hidden ? 'choice-field bare' : 'field choice-field'}>
      {!hidden && <span className="label">{label}</span>}
      <div className="choice" role="group" aria-label={label}>{options.map(([v, name]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{name}</button>)}</div>
    </div>
  );
}
