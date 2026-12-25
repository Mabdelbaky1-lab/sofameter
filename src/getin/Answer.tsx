// The answer in the card: the sentence, the narrow places, and what could help.
import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import type { Answer, NarrowPlace, Verdict } from '../fit/solve.ts';
import type { Piece } from '../fit/types.ts';
import { placeText, type Names } from '../fit/words.ts';
import { Button, Icon, Progress, SizeField, useLang, useSay, type IconName } from '../page/ui.tsx';
import { useLate } from './hooks.ts';
import type { Help } from './question.ts';
import { thenOf } from './signs.ts';

const ICONS: Record<Verdict, IconName> = { passes: 'check', tight: 'measure', stuck: 'wrong', unknown: 'about' };

export interface Words { verdict: Verdict; headline: string; lines: readonly string[] }

interface SaidProps {
  /** Null: there is no answer. */
  words: Words | null;
  /** What is being calculated right now, and how far it is, from 0 to 1. */
  asked: object | null;
  part: number;
  box: Ref<HTMLDivElement>;
  /** Leads to what could help. Null: there is no such thing. */
  onHelp: (() => void) | null;
  onStop(): void;
  /** Only when the search was stopped: looks once more. */
  onAgain: (() => void) | null;
}

export function Said({ words, asked, part, box, onHelp, onStop, onAgain }: SaidProps) {
  const say = useSay(), late = useLate(asked), wait = say('way.wait', { n: Math.round(part * 100) });
  return (
    <Steady waiting={!!asked} className="said">
      {/* always in the page, so that a new answer is read out */}
      <div ref={box} role="status" tabIndex={-1} className={!words ? undefined : words.verdict === 'stuck' ? 'wrong' : 'answer'}>
        {words && <><Icon name={ICONS[words.verdict]} /><p><b>{words.headline}</b>{words.lines.map(line => <span key={line}>{line}</span>)}</p></>}
      </div>
      {onHelp && <button type="button" className="to-help" onClick={onHelp}>{say('way.help')}<Icon name="down" /></button>}
      {late && <div className="wait"><p>{wait}</p><Progress share={part} name={wait} /><Button kind="outline" onClick={onStop}>{say('way.stop')}</Button></div>}
      {onAgain && <Button kind="outline" onClick={onAgain}>{say('way.again')}</Button>}
    </Steady>
  );
}

/** Keeps its height while a question is asked again, so that nothing below it jumps up and down. */
export function Steady({ waiting, className = '', children }: { waiting: boolean; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), [height, setHeight] = useState(0);
  useLayoutEffect(() => { if (!waiting) setHeight(box.current!.getBoundingClientRect().height); });
  return <div ref={box} className={`steady ${className}`} aria-busy={waiting} style={waiting ? { minHeight: height } : undefined}>{children}</div>;
}

interface PlacesProps {
  /** Sentences of the answer, and the places they are about. */
  texts: readonly string[];
  places: readonly NarrowPlace[];
  names: Names;
  /** Shows one in the picture. Null: there is no picture. */
  onShow: ((place: NarrowPlace) => void) | null;
}

export function Places({ texts, places, names, onShow }: PlacesProps) {
  const lang = useLang(), placeOf = (text: string) => places.find(place => placeText(place, lang, names) === text)!;
  if (!texts.length) return null;
  return <ul className="tight">{texts.map(text => <li key={text}>{onShow ? <button type="button" onClick={() => onShow(placeOf(text))}>{text}</button> : text}</li>)}</ul>;
}

/** What was chosen from the list of help. `legs` is the height without them. */
export interface Tried { leafOff: string[]; legs?: number }

interface HelpsProps {
  help: readonly Help[];
  tried: Tried;
  answer: Answer | null;
  piece: Piece;
  /** The height as it was typed, with legs. */
  height: number;
  names: Names;
  /** Undefined while something is still looked for. */
  finished?: boolean;
  part: number;
  heading: Ref<HTMLHeadingElement>;
  onTry(tried: Tried, tipped?: boolean): void;
  onDoor(door: string): void;
  onMeasure(door: string): void;
}

interface Row {
  key: string;
  icon: IconName;
  label: string;
  /** What then happens. */
  then?: string;
  pressed?: boolean;
  onClick(): void;
  /** Only for the legs: the height without them. */
  legs?: number;
  onLegs?(height: number): void;
}

export function Helps({ help, tried, answer, piece, height, names, finished, part, heading, onTry, onDoor, onMeasure }: HelpsProps) {
  const say = useSay(), lang = useLang(), looking = !!answer && finished === undefined, late = useLate(looking ? answer : null);
  const comma = lang === 'ar' ? '، ' : ', ', doorNames = (doors: readonly string[]): string => doors.map(door => names[`door:${door}`]).join(comma);
  const labelOf = ({ leafOff }: Tried, legs?: string, tipped = false): string => [
    leafOff.length > 1 ? say('way.help.leaves', { doors: doorNames(leafOff) }) : leafOff.length ? say('way.help.leaf', { door: doorNames(leafOff) }) : '',
    legs ?? '', tipped ? say('way.help.tipped') : '',
  ].filter(Boolean).join(comma);

  const rowOf = (one: Help): Row => {
    if (one.kind === 'measure') return { key: 'measure', icon: 'measure', label: say('way.help.measure', { door: names[`door:${one.door}`] }), onClick: () => onMeasure(one.door) };
    const then = thenOf(one.answer, piece, lang);
    if (one.kind === 'door') return { key: `door ${one.door}`, icon: 'way', label: say('way.help.other', { door: names[`door:${one.door}`] }), then, onClick: () => onDoor(one.door) };
    const { carry: { doors = {}, heightWithoutLegs: legs }, tipped } = one.idea, idea: Tried = { leafOff: Object.keys(doors).filter(door => doors[door].leafOff), legs };
    return {
      ...lookOf(idea, tipped), label: labelOf(idea, legs === undefined ? undefined : say('way.help.legs.least', { n: height - legs }), tipped), then, legs,
      onClick: () => onTry(idea, tipped), onLegs: typed => onTry({ ...idea, legs: typed }, tipped),
    };
  };
  const rows = help.map(rowOf);
  // what was chosen stays in the list, and a second click takes it back
  if (tried.leafOff.length || tried.legs !== undefined) {
    rows.unshift({
      ...lookOf(tried), label: labelOf(tried, tried.legs === undefined ? undefined : say('way.help.legs.off')), then: answer ? thenOf(answer, piece, lang) : '\u00a0', pressed: true, legs: tried.legs,
      onClick: () => onTry({ leafOff: [] }), onLegs: typed => onTry({ ...tried, legs: typed }),
    });
  }
  const works = help.some(one => one.kind === 'idea' || one.kind === 'door' && (one.answer.verdict === 'passes' || one.answer.verdict === 'tight'));
  const none = finished === true && !works && answer?.verdict === 'stuck' && !!answer.stuckAt;
  return (
    <Steady waiting={finished === undefined}>
      {(rows.length > 0 || none || late) && <h3 ref={heading} tabIndex={-1}>{say('way.help')}</h3>}
      {rows.length > 0 && (
        <ul className="helps">
          {rows.map(({ key, icon, label, then, pressed, legs, onClick, onLegs }) => (
            <li key={key}>
              <button type="button" aria-pressed={pressed} onClick={onClick}><Icon name={icon} /><span>{label}{then && <small>{then}</small>}</span></button>
              {legs !== undefined && <SizeField label={say('way.help.legs')} cm={legs} min={1} max={height - 1} onChange={typed => onLegs!(typed)} />}
            </li>
          ))}
        </ul>
      )}
      {none && <p className="tip">{say('way.help.none')}</p>}
      {late && <Progress share={part} name={say('way.wait', { n: Math.round(part * 100) })} />}
    </Steady>
  );
}

/** The same choice has the same key before and after it was pressed, so the focus stays on its row. */
const lookOf = ({ leafOff, legs }: Tried, tipped = false): Pick<Row, 'key' | 'icon'> => ({
  key: [...[...leafOff].sort(), legs === undefined ? '' : 'legs', tipped ? 'tipped' : ''].filter(Boolean).join(' '),
  icon: leafOff.length ? 'door' : legs === undefined ? 'turn' : 'height',
});
