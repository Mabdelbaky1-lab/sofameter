// The card "Will it get in?". The sizes and the clear widths belong to the page and the plan; everything else that is chosen here is forgotten when
// the card closes. The answer comes from a worker (useAnswer), its sentences from the calculation (explain), its picture from film.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import { fromPlan } from '../fit/from-plan.ts';
import { WORDS, assumptionText, explain, faultText } from '../fit/words.ts';
import { entryDoors } from '../plan/entry.ts';
import { Fold, Icon, Sheet, SizeField, Tick, useSay } from '../page/ui.tsx';
import { Helps, Places, Said, Steady, type Tried, type Words } from './Answer.tsx';
import type { Made } from './film.ts';
import { Signs } from './Flag.tsx';
import { FlatWay, usePaper } from './FlatWay.tsx';
import { useFocusKept, useLast, usePicture, useSticky, useWhenLeft } from './hooks.ts';
import { Ceiling, ClearWidth, Landing } from './Measures.tsx';
import { Film } from './Player.tsx';
import { carryOf, ceilingThatCounts, doorsOnTheWay, doorThatMatters, isComplete, landingAt, lowDoors, namesOf, uprightAtFirst, type Choice } from './question.ts';
import { heldOf, signsOf } from './signs.ts';
import type { GetInProps } from './types.ts';
import { useAnswer } from './useAnswer.ts';
import { wayOf } from './way.ts';
import { WayLine } from './WayLine.tsx';
import './card.css';
import './getin.css';

/** Centimetres: the calculation looks at no larger piece. */
const LARGEST = 1000;

/** The free space in front of every front door that somebody measured. It is kept as long as the page is open, so nobody measures the landing again for the second piece. */
let landings: Record<string, Choice['outside']> = {};

/** Two doors between the same two rooms can give the same sentence. */
const distinct = (sentences: readonly string[]): string[] => [...new Set(sentences)];

/** Another piece is another question: nothing that was chosen for the last one stays. */
export default function Card(props: GetInProps) {
  return <Asked key={props.question.item ?? ''} {...props} />;
}

function Asked({ question, plan, home, design, lang, stage, calm, onEdit, onSize, onPlace, onClose }: GetInProps) {
  const say = useSay(), names = useMemo(() => namesOf(plan, home, lang), [plan, home, lang]), item = design.furniture.find(({ id }) => id === question.item);
  const [chosen, choose] = useState<{ door?: string; room?: string }>({}), [upright, setUpright] = useState(() => uprightAtFirst(item?.catalogId ?? null));
  const [tried, setTried] = useState<Tried>({ leafOff: [] }), [spaces, setSpaces] = useState(landings), [filming, setFilming] = useState(false);

  const doors = useMemo(() => entryDoors(plan).map(({ id }) => id), [plan]);
  const door = doors.find(id => id === chosen.door) ?? doors[0], room = plan.rooms.find(({ id }) => id === chosen.room)?.id ?? question.room;
  const { width, depth, height } = question.size, complete = isComplete(question.size), spaceOf = (id: string): string => `${plan.name} ${id}`;
  const asked = useMemo(() => {
    if (!door || !isComplete({ width, depth, height })) return null;
    const about = { item: null, name: null, size: { width, depth, height }, room };
    const [carry, ...others] = [door, ...doors.filter(id => id !== door)].map(id => carryOf(plan, about, { door: id, upright, outside: spaces[spaceOf(id)] ?? {}, ...tried }));
    return { question: { plan, carry, others }, made: fromPlan(plan, carry) };
  }, [plan, doors, door, room, width, depth, height, upright, spaces, tried]);
  const made = asked && 'problem' in asked.made ? asked.made : null;
  const { known: { answer, part, help, finished }, stop, again } = useAnswer(made && asked!.question), waiting = made && !answer ? asked!.question : null;

  const shown = useMemo<Made | null>(() => made && answer && { ...made, answer }, [made, answer]), way = useMemo(() => shown && wayOf(shown.answer, shown.problem.piece), [shown]);
  const over = useMemo(() => shown && ceilingThatCounts(shown.problem, shown.answer), [shown]);
  const show = usePicture({ stage, assumptions: made?.assumptions, made: shown, item, home, way: `${door} ${room}`, filming, calm }), paper = usePaper(stage);
  useEffect(() => setFilming(false), [asked]);

  // that furniture on the way is moved aside stands in way.box already
  const counted = useMemo(() => (made?.assumptions ?? []).filter(({ code }) => code !== 'way-cleared'), [made]);
  const said = shown && explain(shown.answer, shown.problem.piece, lang, names, counted), space = counted.find(({ code }) => code === 'space-outside');

  const card = useRef<HTMLDivElement>(null), topBox = useRef<HTMLDivElement>(null), landingBox = useRef<HTMLDivElement>(null), foldBox = useRef<HTMLDivElement>(null);
  const headline = useRef<HTMLDivElement>(null), wayButton = useRef<HTMLButtonElement>(null), playButton = useRef<HTMLButtonElement>(null), helpHeading = useRef<HTMLHeadingElement>(null);
  const focus = useFocusKept(headline), sticky = useSticky(card, !filming);
  useEffect(() => { (complete ? wayButton.current : card.current!.querySelector('input'))?.focus({ preventScroll: true }); }, []);
  useEffect(() => (filming ? () => playButton.current?.focus() : undefined), [filming]);

  // while the next answer is on its way everything stays where it was: the door above the answer, if it is still on the way, and the button for the film
  const last = useLast(shown && { answer: shown.answer, playable: !!way && shown.answer.route.length > 1 });
  const onWay = doorsOnTheWay(plan, counted), wanted = useWhenLeft(topBox, doorThatMatters(plan, counted, answer ?? last?.answer ?? null)), top = onWay.find(one => one.door === wanted) ?? onWay[0];
  const openFold = useWhenLeft(foldBox, onWay.some(({ measured }) => !measured));
  const outside = spaces[spaceOf(door ?? '')] ?? {}, landing = useWhenLeft(landingBox, landingAt(answer ?? last?.answer ?? null, !!outside.width && !!outside.depth));

  if (filming && shown && way) return <Film question={question} home={home} design={design} stage={stage} calm={calm} made={shown} way={way} names={names} onClose={() => setFilming(false)} />;

  const doorField = (one: (typeof onWay)[number]) => (
    <ClearWidth key={one.door} plan={plan} home={home} {...one} name={names[`door:${one.door}`]} marked={help.some(row => row.kind === 'measure' && row.door === one.door)} onEdit={onEdit} />
  );
  const landingFields = (at: typeof landing) => made && landing === at && (
    <div ref={landingBox}>
      <Landing outside={outside} help={at === 'fold' ? null : `${space ? assumptionText(space, lang, names) : ''} ${say('way.outside.help')}`}
        onChange={next => { landings = { ...landings, [spaceOf(door)]: next }; setSpaces(landings); }} />
    </div>
  );
  const toHelp = (): void => {
    (playButton.current ?? helpHeading.current)?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
    helpHeading.current?.focus({ preventScroll: true });
  };
  const measure = (id: string): void => card.current?.querySelector<HTMLElement>(`[data-door="${CSS.escape(id)}"] input`)?.focus();

  let words: Words | null = null;
  const yes = answer?.verdict === 'passes' || answer?.verdict === 'tight', stuck = last?.answer.verdict === 'stuck';
  if (complete && !door) words = { verdict: 'unknown', headline: WORDS[lang].unknown, lines: [say('way.nodoor')] };
  else if (asked && 'fault' in asked.made) words = { verdict: 'unknown', headline: WORDS[lang].unknown, lines: [faultText(asked.made.fault, lang)] };
  else if (shown && said) {
    const { answer, problem } = shown, only = counted.filter(({ code }) => code === 'leaf-off' || code === 'legs-off').map(one => assumptionText(one, lang, names));
    // nobody shall read "it gets in" without the conditions under which that is true
    const guesses = yes ? onWay.filter(({ measured }) => !measured) : [], hangsOn = [
      ...guesses.map(({ door, clear }) => `${names[`door:${door}`]}: ${say('way.guess', { n: clear })}`),
      ...lowDoors(problem, answer, counted).map(({ door, needs, height }) => say('way.tall', { door: names[`door:${door}`], n: needs, m: height })),
      ...yes ? [said.unchecked] : [],
    ];
    words = { verdict: answer.verdict, headline: said.headline, lines: distinct([...only, ...answer.stuckAt ? said.places.slice(0, 1) : said.notes, ...hangsOn]) };
  }

  return (
    <>
      {!stage && shown && <FlatWay home={home} design={design} made={shown} item={item} paper={paper.set} />}
      {answer && paper.ground && <div className="flags" aria-hidden="true"><Signs ground={paper.ground} signs={signsOf(answer, home)} /></div>}
      <Sheet title={say(question.name ? 'way.ask' : 'way.shop')} at="end" onClose={onClose}>
        <div ref={card} className={`card-body way${sticky ? ' sticky' : ''}`} {...focus} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
          <div className="what">
            {question.name && <b>{question.name}</b>}
            <WayLine doors={doors} rooms={plan.rooms.map(({ id }) => id)} door={door} room={room} names={names} button={wayButton}
              onDoor={id => choose({ ...chosen, door: id })} onRoom={id => choose({ ...chosen, room: id })} />
          </div>
          {door && home.doorsById.get(door)?.rooms.some(id => id && home.roomsById.get(id)?.use === 'balcony') && <p className="tip">{say('way.balcony')}</p>}
          {!complete && <p>{say('way.sizes')}</p>}
          <div className="three">
            {(['width', 'depth', 'height'] as const).map(side => (
              <SizeField key={side} label={say(`furnish.${side}`)} cm={question.size[side] || null} min={1} max={LARGEST} onChange={cm => onSize({ ...question.size, [side]: cm })} />
            ))}
          </div>
          <p className="tip">{say('way.parts')}</p>
          <Tick checked={upright} onChange={setUpright}>{say('way.upright')}</Tick>
          <div ref={topBox}>{top && doorField(top)}</div>

          <Said words={words} asked={waiting} part={part} box={headline} onStop={stop} onAgain={answer?.code === 'stopped' ? again : null}
            onHelp={answer?.verdict === 'stuck' && (answer.stuckAt || help.length) ? toHelp : null} />
          {!upright && <Ceiling plan={plan} home={home} names={names} over={over} onEdit={onEdit} />}
          {landingFields('answer')}
          <Steady waiting={!!waiting}>
            {answer && said && <Places texts={answer.stuckAt ? said.places.slice(1) : said.places} places={answer.narrow} names={names} onShow={stage && show} />}
            {answer?.stuckAt && [heldOf(answer, made!.problem.piece, lang), WORDS[lang].stillPossible].map(note => note && <p key={note} className="tip">{note}</p>)}
          </Steady>
          {made && last?.playable && (
            <button ref={playButton} type="button" className={`btn fill play${stuck ? '' : ' stays'}`} aria-disabled={!answer} onClick={() => setFilming(!!answer)}>
              <Icon name="play" />{say(stuck ? 'way.play.stuck' : 'way.play')}
            </button>
          )}
          {made && (
            <Helps help={help} tried={tried} answer={answer} piece={made.problem.piece} height={height} names={names} finished={finished} part={part} heading={helpHeading} onMeasure={measure}
              onTry={(next, tipped) => { setTried(next); if (tipped) setUpright(false); }} onDoor={id => { choose({ ...chosen, door: id }); wayButton.current?.focus(); }} />
          )}
          {landingFields('help')}
          {made && (
            <Fold title={say('way.counted')} open={openFold}>
              <div ref={foldBox}>
                {onWay.filter(one => one !== top).map(doorField)}
                {landingFields('fold')}
                <ul className="counted">
                  {distinct([...said?.counted ?? counted.map(one => assumptionText(one, lang, names)), say('way.box')]).map(text => <li key={text}>{text}</li>)}
                </ul>
              </div>
            </Fold>
          )}
          {!yes && <p className="tip">{WORDS[lang].unchecked}</p>}
          {onPlace && complete && home.roomsById.has(room) && <button type="button" className="btn edge" onClick={() => onPlace(room)}>{say('way.place', { room: names[`room:${room}`] })}</button>}
        </div>
      </Sheet>
    </>
  );
}
