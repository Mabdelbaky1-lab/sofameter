// A size: type it, step it, or pull the yellow tape under it.
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { newGesture } from '../core/store.ts';
import { readSize } from '../plan/typed.ts';
import { sizeField, sizeText, type Unit } from '../units.ts';
import { Icon } from './icons.tsx';
import { useLang, useSay } from './speak.tsx';
import { smallUnit, usePage } from './state.ts';
import { marksAround, nextStep, pulledTo } from './tape.ts';

export interface SizeFieldProps {
  label: string;
  /** Null: nobody measured it yet, the field is empty. */
  cm: number | null;
  min: number;
  max: number;
  /** settings.units for rooms and long sizes. Without one it is the unit of small things, see smallUnit(). */
  unit?: Unit;
  /** What stands under the name: "typed, stays", "only drawn" or "a guess". */
  mark?: 'typed' | 'drawn' | 'guess';
  /** One sentence below it. */
  note?: ReactNode;
  /** The yellow tape under the field, to pull the size longer or shorter. */
  tape?: boolean;
  /** Minus and plus beside the number. */
  steps?: boolean;
  /**
   * Whole centimetres. exact = false: what was typed had to be rounded, and the field says so by itself.
   * gesture: the size came from the tape, and this is the name of the pull, for take(). A typed size has none.
   * The answer false means that the plan did not take it. The number then stays to be corrected, until somebody goes on with something else.
   */
  onChange(cm: number, exact: boolean, gesture?: string): void | boolean;
  /** While somebody pulls the tape. onChange comes at the end, with the same gesture. */
  onPull?(cm: number, gesture: string): void;
}

/** Several sizes that belong together share one tape. It lies under the one that was used last. PURE lets the build move this file into the part that is loaded late. */
interface Shared { shown: string | null; join(field: string): () => void; use(field: string): void }
const Together = /* @__PURE__ */ createContext<Shared | null>(null);

/** Two sizes under each other, or three; on a phone they stand side by side. */
export function Sizes({ columns, children }: { columns: 2 | 3; children: ReactNode }) {
  const [fields, setFields] = useState<string[]>([]), [used, use] = useState<string | null>(null);
  const join = useCallback((field: string) => {
    setFields(all => [...all, field]);
    return () => { setFields(all => all.filter(f => f !== field)); };
  }, []);
  const shown = used !== null && fields.includes(used) ? used : fields[0] ?? null, shared = useMemo(() => ({ shown, join, use }), [shown, join]);
  return <Together.Provider value={shared}><div className={columns === 2 ? 'pair' : 'three'}>{children}</div></Together.Provider>;
}

/**
 * Now, and once more in the next frame, because the click that brought the focus takes a selection away again. By then the focus may have
 * gone on, and select() would bring it back. Or a quick hand has typed the first digit, and the second one must not replace it.
 */
const selectAll = (field: HTMLInputElement): void => {
  let typed = false;
  const hear = (): void => { typed = true; };
  field.select();
  field.addEventListener('input', hear);
  requestAnimationFrame(() => {
    field.removeEventListener('input', hear);
    if (!typed && document.activeElement === field) field.select();
  });
};

const MARKS = { typed: 'draw.typed', drawn: 'draw.drawn', guess: 'check.guess' } as const;

export function SizeField({ label, cm, min, max, unit: own, mark, note, tape = false, steps = false, onChange, onPull }: SizeFieldProps) {
  const say = useSay(), lang = useLang(), id = useId(), small = usePage(smallUnit), unit = own ?? small, together = useContext(Together), join = together?.join;
  /** What somebody has typed and not finished yet, or what could not be used. */
  const [draft, setDraft] = useState<string | null>(null), [wrong, setWrong] = useState<string | null>(null), [refused, setRefused] = useState(false);
  const [rounded, setRounded] = useState<number | null>(null), [pulled, setPulled] = useState<number | null>(null), settled = useRef(false), box = useRef<HTMLDivElement>(null);
  const forget = (): void => { setDraft(null); setWrong(null); setRefused(false); };

  // the size was changed somewhere else: by "Undo", by a wall that was dragged, or in another unit
  useEffect(forget, [cm, unit]);
  // a refused number stays until something else is touched or gets the focus. Losing it is not enough: "Done" on a phone does that, too
  useEffect(() => {
    if (!refused) return undefined;
    const goesOn = ({ target }: Event): void => { if (!box.current?.contains(target as Node)) forget(); };
    window.addEventListener('focusin', goesOn); window.addEventListener('pointerdown', goesOn);
    return () => { window.removeEventListener('focusin', goesOn); window.removeEventListener('pointerdown', goesOn); };
  }, [refused]);
  useLayoutEffect(() => (tape && join ? join(id) : undefined), [tape, join, id]);

  const now = pulled ?? cm, text = draft ?? (now === null ? '' : sizeField(now, unit)), inside = (v: number): number => Math.min(max, Math.max(min, v));
  const [, unitName] = sizeText(0, unit, lang).split(' '), known = mark && say(MARKS[mark]);
  const hint = rounded !== null && rounded === cm ? say('draw.rounded', { n: sizeText(rounded, unit, lang) }) : null;

  const finish = (): void => {
    if (draft === null) return;
    const read = readSize(draft, unit);
    if (!draft.trim()) { forget(); return; }
    // a number that cannot be is never changed into another one: it stays in the field, and the old size stays in the plan
    if (!read) { setWrong(say('error.number')); return; }
    if (read.cm < min || read.cm > max) { setWrong(say('error.range', { from: sizeText(min, unit, lang), to: sizeText(max, unit, lang) })); return; }
    // typing the same number again still says something: it was only drawn before, and now it was measured
    const news = read.cm !== cm || (mark !== undefined && mark !== 'typed');
    if (news && onChange(read.cm, read.exact) === false) { setRefused(true); return; }
    forget(); setRounded(read.exact ? null : read.cm);
  };
  const step = (direction: 1 | -1): void => {
    // what stands in the field counts, also when it was not finished or not taken
    const typed = draft === null ? null : readSize(draft, unit), next = inside(nextStep(typed?.cm ?? cm ?? min, unit, direction));
    if (next === cm || onChange(next, true) !== false) forget();
    else if (draft !== null) { setDraft(sizeField(next, unit)); setRefused(true); }
  };
  const press = (e: KeyboardEvent<HTMLInputElement>): void => {
    const field = e.currentTarget;
    if (e.key === 'Escape') { e.preventDefault(); forget(); settled.current = true; field.blur(); }
    if (e.key !== 'Enter') return;
    // "Done" on the keyboard of a phone puts the keyboard away; at a computer the next number can be typed at once
    if (window.matchMedia('(pointer: coarse)').matches) field.blur();
    else { finish(); selectAll(field); }
  };
  const leave = (): void => {
    if (!settled.current && !refused) finish();
    settled.current = false;
  };

  // four digits and the two letters of "cm" or "mm" need more room than a phone has for two fields beside each other
  const shared = together?.shown === id, long = unit !== 'm' && sizeField(max, unit).length > 3;
  return (
    <>
      <div ref={box} className={shared ? 'size on' : 'size'} onFocus={() => { together?.use(id); }}>
        {/* the name that is read out is the name alone, and the small words are said after it */}
        <label htmlFor={id}>{label}{known && <small id={`${id}mark`} aria-hidden="true">{known}</small>}</label>
        <div className={`val ${unit}${long ? ' long' : ''}`}>
          {steps && <button type="button" aria-label={`${label}: ${say('a11y.less')}`} aria-disabled={cm !== null && cm <= min} onClick={() => { step(-1); }}><Icon name="minus" /></button>}
          <input
            id={id} type="text" inputMode="decimal" autoComplete="off" enterKeyHint="done" placeholder="–" value={text}
            aria-invalid={wrong !== null || refused} aria-describedby={`${id}unit${known ? ` ${id}mark` : ''}${wrong ? ` ${id}wrong` : ''}`}
            onChange={e => { forget(); setDraft(e.target.value); }} onFocus={e => { selectAll(e.currentTarget); }} onBlur={leave} onKeyDown={press}
          />
          <span id={`${id}unit`}>{unitName}</span>
          {steps && <button type="button" aria-label={`${label}: ${say('a11y.more')}`} aria-disabled={cm !== null && cm >= max} onClick={() => { step(1); }}><Icon name="plus" /></button>}
        </div>
      </div>
      {tape && now !== null && (!together || shared) && (
        <PullTape
          label={label} cm={now} min={min} max={max} unit={unit}
          onPull={(size, gesture) => { setPulled(size); onPull?.(size, gesture); }}
          onEnd={(size, gesture) => { setPulled(null); onChange(size, true, gesture); }}
        />
      )}
      {wrong ? <p id={`${id}wrong`} className="bad" role="alert">{wrong}</p> : hint ? <p className="tip" role="status">{hint}</p> : note && <p className="tip">{note}</p>}
    </>
  );
}

/** Marks are drawn this far to both sides of the red line: more than half of the widest sheet. */
const REACH = 440;
/** Pixels until a finger on the tape counts as pulling. */
const STILL = 3;

interface TapeProps { label: string; cm: number; min: number; max: number; unit: Unit; onPull(cm: number, gesture: string): void; onEnd(cm: number, gesture: string): void }

function PullTape({ label, cm, min, max, unit, onPull, onEnd }: TapeProps) {
  const say = useSay(), { thin, thick, numbers } = useMemo(() => marksAround(cm, REACH, unit), [cm, unit]);
  const held = useRef<{ x: number; from: number; to: number; gesture: string } | null>(null), keys = useRef('');
  const inside = (v: number): number => Math.min(max, Math.max(min, v));

  const move = (e: PointerEvent): void => {
    const pull = held.current;
    if (!pull) return;
    const by = e.clientX - pull.x, to = inside(pulledTo(pull.from, by, unit));
    if ((pull.to === pull.from && Math.abs(by) < STILL) || to === pull.to) return;
    pull.to = to;
    onPull(to, pull.gesture);
  };
  const end = (): void => {
    const pull = held.current;
    held.current = null;
    if (pull && pull.to !== pull.from) onEnd(pull.to, pull.gesture);
  };
  const press = (e: KeyboardEvent): void => {
    const to = { ArrowRight: cm + 1, ArrowUp: cm + 1, ArrowLeft: cm - 1, ArrowDown: cm - 1, PageUp: cm + 10, PageDown: cm - 10, Home: min, End: max }[e.key];
    if (to === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (inside(to) !== cm) onEnd(inside(to), keys.current);
  };
  return (
    <div
      className="pull" role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={cm}
      aria-valuetext={say(`a11y.${unit}`, { n: Number(sizeField(cm, unit)) })}
      // everything that is done with the keys until the focus goes on is one step for "Undo"
      onFocus={() => { keys.current = newGesture(); }} onKeyDown={press}
      onPointerDown={e => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); held.current = { x: e.clientX, from: cm, to: cm, gesture: newGesture() }; }}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end}
    >
      <svg width="1" height="46" overflow="visible" aria-hidden="true">
        <path d={thin} strokeWidth="1" /><path d={thick} strokeWidth="2" />
        {numbers.map(({ x, text, small }) => <text key={x} x={x + 5} y="20" className={small ? 'half' : undefined}>{text}</text>)}
      </svg>
    </div>
  );
}
