// The card of a long size: what the tape says and what the plan says, which parts lie between, and where the difference comes from.
import { useRef } from 'react';
import { checkResult, type CheckPart, type CheckResult } from '../../plan/checks.ts';
import { LIMITS, type Plan } from '../../plan/types.ts';
import { roomName } from '../../plan/words.ts';
import { sizeText } from '../../units.ts';
import { useHome, usePage } from '../state.ts';
import { Button, Icon, Sign, SizeField, useLang, useSay } from '../ui.tsx';
import { letGo, pickUp, useDesk } from './desk.ts';
import { useWanted } from './focus.ts';
import { giveTheRest, inSentence, isOpenAir, measureAll, partName, partsOf, thickenWall, typeTape, whatFirst } from './longs.ts';
import { More } from './More.tsx';
import { removeSelected } from './steps.ts';

/** id: null for a tape that has just been pulled and has no number yet. */
export function CheckCard({ id }: { id: string | null }) {
  const say = useSay(), lang = useLang(), unit = usePage(s => s.settings.units), small = usePage(s => s.small), more = useDesk(d => d.more), typedWalls = useDesk(d => d.typedWalls), tape = useDesk(d => d.tape), card = useRef<HTMLDivElement>(null);
  const plan = useHome(s => s.plan), result = id === null ? null : checkResult(plan, id, typedWalls), parts = result?.parts ?? (tape ? partsOf(plan, tape) : []), total = parts.reduce((sum, p) => sum + p.cm, 0);
  useWanted(card);
  return (
    <div ref={card}>
      <div className="head">
        <h2 tabIndex={-1}>{small && result ? <More>{say('check.title')}</More> : say('check.title')}</h2>
        <span className="num area">{sizeText(total, unit, lang)}<small>{say('check.plan')}</small></span>
      </div>
      <SizeField label={say('check.tape')} cm={result?.tape ?? null} min={LIMITS.checkLength[0]} max={LIMITS.checkLength[1]} unit={unit} onChange={typeTape} />
      {result && <Answer plan={plan} result={result} />}
      {(more || !small) && <ul className="parts">{parts.map((part, i) => <Part key={i} plan={plan} part={part} onThickness={id === null ? undefined : cm => thickenWall(id, i, cm)} />)}</ul>}
      {result?.give && <Give id={id!} plan={plan} part={parts[result.give.part]} by={result.give.by} />}
      {(more || !small || !result) && <Button look="tb remove" icon="remove" onClick={result ? removeSelected : letGo}>{say('draw.removeit')}</Button>}
    </div>
  );
}

function Answer({ plan, result }: { plan: Plan; result: CheckResult }) {
  const say = useSay(), lang = useLang(), n = Math.abs(result.off);
  if (result.state === 'same' || result.state === 'near') return <p role="status"><Sign tone="yes">{result.state === 'same' ? say('check.same') : say('check.near', { n, k: result.parts.length })}</Sign></p>;
  return <div className="wrong" role="status"><Icon name="measure" /><p><b>{say(`check.${result.state}`, { n })}</b><span>{whatFirst(plan, result, lang)}</span></p></div>;
}

function Part({ plan, part, onThickness }: { plan: Plan; part: CheckPart; onThickness?(cm: number): boolean }) {
  const say = useSay(), lang = useLang(), unit = usePage(s => s.settings.units), [least, most] = LIMITS.wall;
  // between the two rooms in the list "Wall" says enough, but not to somebody who goes from field to field with the keyboard
  if (part.kind === 'wall' && !isOpenAir(part) && onThickness) return <li><div role="group" aria-label={partName(plan, part, lang)}><SizeField label={say('paint.wall')} cm={part.cm} min={least} max={most} mark={part.mark} onChange={onThickness} /></div></li>;
  const mark = part.mark === 'typed' ? 'draw.typed' : part.kind === 'room' || isOpenAir(part) ? 'draw.drawn' : 'check.guess';
  return <li><span>{part.kind === 'wall' ? say(isOpenAir(part) ? 'draw.space' : 'paint.wall') : roomName(plan, part.room, lang)}<small>{say(mark)}</small></span><b className="num">{sizeText(part.cm, part.kind === 'room' || isOpenAir(part) ? unit : 'cm', lang)}</b></li>;
}

function Give({ id, plan, part, by }: { id: string; plan: Plan; part: CheckPart; by: number }) {
  const say = useSay(), lang = useLang(), room = part.kind === 'room' ? inSentence(plan, part.room, lang) : partName(plan, part, lang);
  return <Button kind="strong" onClick={() => { giveTheRest(id); }}>{say(by > 0 ? 'check.add' : 'check.cut', { n: Math.abs(by), room })}</Button>;
}

/** The long sizes of this home, and two of them for everybody who does not pull a tape. */
export function LongSizes() {
  const say = useSay(), lang = useLang(), unit = usePage(s => s.settings.units), plan = useHome(s => s.plan);
  return (
    <>
      {(plan.checks ?? []).map(({ id, cm }) => {
        const result = checkResult(plan, id, []), wrong = result?.state === 'short' || result?.state === 'long' ? result.state : null, rooms = (result?.parts ?? []).flatMap(p => (p.kind === 'room' ? [roomName(plan, p.room, lang)] : [])), [a, b] = [rooms[0], rooms[rooms.length - 1]];
        return (
          <Button key={id} look="row-b" icon={wrong ? 'wrong' : 'check'} onClick={() => { pickUp(id); }}>
            <span>{a === b ? a : say('draw.between', { a, b })}{wrong && <small>{say(`check.${wrong}`, { n: Math.abs(result!.off) })}</small>}</span><b className="num">{sizeText(cm, unit, lang)}</b>
          </Button>
        );
      })}
      <div className="all-ways">
        <Button look="tb next" icon="measure" onClick={() => { measureAll(0); }}>{say('draw.check.width')}</Button>
        <Button look="tb next" icon="measure" onClick={() => { measureAll(1); }}>{say('draw.check.length')}</Button>
      </div>
    </>
  );
}
