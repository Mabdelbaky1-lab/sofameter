// A row of colours, and behind the plus a colour of one's own: mixed, or typed as the code that stands on a paint card.
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { newGesture } from '../../core/store.ts';
import { usePage } from '../state.ts';
import { Button, useSay } from '../ui.tsx';
import { keepColour, readCode, type Tone } from './colours.ts';
import { enter } from './fields.tsx';

interface ColoursProps {
  tones: readonly Tone[];
  /** What it has now. null: no colour of its own. */
  value: string | null;
  /** All colours that somebody passes while mixing have the same gesture. */
  onChange(color: string, gesture?: string): void;
}

export function Colours({ tones, value, onChange }: ColoursProps) {
  const say = useSay(), own = usePage(s => s.settings.colours), [mixing, setMixing] = useState(false);
  const dot = (color: string, name: string, lang?: string) => (
    <button key={name} type="button" style={{ '--c': color } as CSSProperties} aria-label={name} title={name} lang={lang} aria-pressed={color === value?.toLowerCase()} onClick={() => { onChange(color); }} />
  );
  return (
    <>
      <div className="colours many">
        {tones.map(({ color, name }) => dot(color, say(name)))}
        <Button look="own" icon="plus" name={say('paint.own')} aria-expanded={mixing} onClick={() => { setMixing(!mixing); }} />
        {/* a code is no word in any language */}
        {own.map(color => dot(color, color.toUpperCase(), 'en'))}
      </div>
      {mixing && <ColourField label={say('paint.own')} value={value ?? '#ffffff'} onChange={onChange} onDone={keepColour} />}
    </>
  );
}

interface ColourFieldProps { label: string; value: string; onChange(color: string, gesture?: string): void; /** The last colour, when somebody has made up their mind. */ onDone?(color: string): void }

/** The colour mixer of the browser beside a field for the code. */
export function ColourField({ label, value, onChange, onDone }: ColourFieldProps) {
  const say = useSay(), id = useId(), mixer = useRef<HTMLInputElement>(null), gesture = useRef(''), done = useRef(onDone);
  const [draft, setDraft] = useState<string | null>(null), [wrong, setWrong] = useState(false);
  done.current = onDone;
  // React only knows the event for every colour on the way. This one comes once, when the mixer closes
  useEffect(() => {
    const input = mixer.current!, finish = (): void => { done.current?.(input.value); };
    input.addEventListener('change', finish);
    return () => { input.removeEventListener('change', finish); };
  }, []);

  const finish = (): void => {
    if (draft === null) return;
    const color = readCode(draft);
    if (!color && draft.trim()) { setWrong(true); return; }
    setDraft(null);
    if (color && color !== value.toLowerCase()) { onChange(color); onDone?.(color); }
  };
  const press = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') enter(e.currentTarget, finish);
    if (e.key === 'Escape' && draft !== null) { e.preventDefault(); setDraft(null); setWrong(false); }
  };
  return (
    <>
      <div className="colour-field">
        <input ref={mixer} type="color" aria-label={label} value={value} onClick={() => { gesture.current = newGesture(); }} onChange={e => { onChange(e.target.value, gesture.current); }} />
        <label htmlFor={id}>{say('paint.code')}</label>
        <input
          id={id} type="text" className="code" maxLength={9} autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="done" value={draft ?? value.toUpperCase()}
          aria-invalid={wrong} aria-describedby={wrong ? `${id}wrong` : undefined} onChange={e => { setWrong(false); setDraft(e.target.value); }} onFocus={e => { e.currentTarget.select(); }} onBlur={finish} onKeyDown={press}
        />
      </div>
      {wrong && <p id={`${id}wrong`} className="bad" role="alert">{say('paint.code.wrong')}</p>}
    </>
  );
}
