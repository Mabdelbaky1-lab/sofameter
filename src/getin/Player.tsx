// The way as a film, in the 3D picture or on the flat plan, and its player. Time runs to the right in every language, so the player is never mirrored.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WORDS, placeText, poseText, type Names } from '../fit/words.ts';
import { Icon, useLang, useSay, type IconName } from '../page/ui.tsx';
import { FlatWay, usePaper } from './FlatWay.tsx';
import { Flag, Signs } from './Flag.tsx';
import { showWay, type Made } from './film.ts';
import { signFor, signsOf } from './signs.ts';
import type { GetInProps } from './types.ts';
import { showWhole } from './view.ts';
import { coverOf, run, type Showing, type Way } from './way.ts';

/** Seconds: a shorter way is a picture and no film; how far an arrow key goes; how long the sign of a tight place is there before and after it. */
const SHORT = 1, STEP = 0.5, NEAR = 1.2;

interface FilmProps extends Pick<GetInProps, 'question' | 'home' | 'design' | 'stage' | 'calm'> { made: Made; way: Way; names: Names; onClose(): void }

export function Film({ question, home, design, stage, calm, made, way, names, onClose }: FilmProps) {
  const say = useSay(), lang = useLang(), { answer, problem: { piece } } = made, still = way.seconds < SHORT;
  const [now, setNow] = useState(still ? way.seconds : 0), [playing, setPlaying] = useState(false), film = useRef<Showing | null>(null);
  const { ground, set } = usePaper(stage);

  const to = useCallback((second: number): void => {
    const there = Math.min(way.seconds, Math.max(0, second));
    film.current?.to(there);
    // not only with the next picture: somebody may press the arrow key twice before it is drawn
    setNow(there);
    setPlaying(false);
  }, [way]);
  const play = useCallback((from: number): void => { film.current?.play(from < way.seconds ? from : 0); setPlaying(true); }, [way]);
  const pause = useCallback((): void => { film.current?.pause(); setPlaying(false); }, []);

  useEffect(() => {
    const on = { second: setNow, end: () => setPlaying(false) };
    film.current = stage ? showWay(stage, design, question, made, way, on) : run(way, everyPicture, on);
    if (still) to(way.seconds); else if (!calm) play(0);
    return () => film.current?.end();
  }, [stage, design, question, made, way, calm, still, to, play]);
  useEffect(() => { if (stage) showWhole(stage, home, made, calm); }, [stage, home, made, calm]);

  const always = signsOf(answer, home), close = way.marks.filter(({ at }) => Math.abs(at - now) < NEAR).map(({ place }) => signFor(place, home));
  const signs = [...always, ...close.filter(sign => always.every(other => other.at.join() !== sign.at.join()))];
  const move = way.moves.find(({ from, to: end }) => now >= from && now <= end);
  const held = move?.pose && poseText(move.pose, piece, lang);
  const advice = move && (!held ? say('film.turn') : held === WORDS[lang].held.back ? say('film.flip') : WORDS[lang].tipped(held));
  const here = way.marks.find(({ at }) => Math.abs(at - now) < NEAR)?.place;

  return (
    <>
      {!stage && (
        <FlatWay home={home} design={design} made={made} item={design.furniture.find(({ id }) => id === question.item)} paper={set}
          piece={{ corners: coverOf(way.at(now), piece), stuck: answer.verdict === 'stuck' && now >= way.seconds }} />
      )}
      {ground && (
        <div className="flags" aria-hidden="true">
          <Signs ground={ground} signs={signs} />
          {advice && <Flag key={advice} ground={ground} at={move.at}>{advice}</Flag>}
        </div>
      )}
      <Player way={way} now={now} playing={playing} calm={calm} still={still} onTo={to} onPlay={() => play(now)} onPause={pause} onClose={onClose}
        words={[here && placeText(here, lang, names), advice].filter(Boolean).join(' ')} />
    </>
  );
}

interface PlayerProps {
  way: Way;
  now: number;
  playing: boolean;
  /** Less movement: from place to place instead of running. */
  calm: boolean;
  /** Too short for a film. */
  still: boolean;
  /** What there is to see at this second, for people who do not see it. */
  words: string;
  onTo(second: number): void;
  onPlay(): void;
  onPause(): void;
  onClose(): void;
}

function Player({ way, now, playing, calm, still, words, onTo, onPlay, onPause, onClose }: PlayerProps) {
  const say = useSay(), box = useRef<HTMLElement>(null), percent = Math.round((now / way.seconds) * 100);
  const places = useMemo(() => {
    const seconds = [...calm ? way.stops : [], ...way.marks.map(({ at }) => at)].sort((a, b) => a - b);
    return seconds.filter((second, i) => !i || second - seconds[i - 1] > 0.05);
  }, [way, calm]);
  const before = places.filter(second => second < now - 0.05).at(-1), next = places.find(second => second > now + 0.05);
  const toggle = playing ? onPause : onPlay;

  useEffect(() => box.current?.querySelector<HTMLElement>('.big, .btn')?.focus(), []);
  useKeys({
    Escape: onClose,
    ...(!still && {
      ArrowRight: () => (calm ? next !== undefined && onTo(next) : onTo(now + STEP)),
      ArrowLeft: () => (calm ? before !== undefined && onTo(before) : onTo(now - STEP)),
      ...(!calm && { Space: toggle }),
    }),
  }, box);

  const jump = (name: string, second: number | undefined, back = false, big = false) => (
    <Tool icon="next" name={name} back={back} big={big} disabled={second === undefined} onClick={() => second !== undefined && onTo(second)} />
  );
  return (
    <section ref={box} className="player" data-covers="" dir="ltr" aria-label={say('way.play')}>
      {!still && (calm ? <>{jump(say('film.step.back'), before, true)}{jump(say('film.step'), next, false, true)}</>
        : <Tool big icon={playing ? 'pause' : 'play'} name={say(playing ? 'film.pause' : 'film.play')} onClick={toggle} />)}
      {!still && (
        <div className="track">
          {way.marks.map(({ at }) => <i key={at} style={{ left: `calc(10px + (100% - 20px) * ${at / way.seconds})` }} />)}
          {/* with steps it could not be pulled to the very end, where the piece turns red */}
          <input type="range" min={0} max={way.seconds} step="any" value={now} aria-label={say('way.play')} aria-valuetext={`${percent} % ${words}`.trim()}
            onChange={e => { const wanted = Number(e.target.value); onTo(calm ? nearest(places, wanted) : wanted); }} />
        </div>
      )}
      {!still && !calm && way.marks.length > 1 && jump(say('film.before'), before, true)}
      {!still && !calm && jump(say('film.next'), next)}
      <button type="button" className="btn edge small" onClick={onClose}>{say('film.close')}</button>
    </section>
  );
}

/** A button that has nothing to do right now keeps the focus: with `disabled` a person at the keyboard would be thrown back to the top of the page. */
const Tool = ({ icon, name, big = false, back = false, disabled = false, onClick }: { icon: IconName; name: string; big?: boolean; back?: boolean; disabled?: boolean; onClick(): void }) => (
  <button type="button" className={`ib${big ? ' big' : ''}${back ? ' back' : ''}`} aria-label={name} title={name} aria-disabled={disabled} onClick={onClick}><Icon name={icon} /></button>
);

const nearest = (places: readonly number[], wanted: number): number => places.reduce((best, one) => (Math.abs(one - wanted) < Math.abs(best - wanted) ? one : best), places[0]);

/** Calls a step before every picture of the browser. */
function everyPicture(step: (seconds: number) => void): () => void {
  let on = true, last = performance.now();
  const next = (now: number): void => {
    if (!on) return;
    step(Math.max(0, now - last) / 1000);
    last = now;
    requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
  return () => { on = false; };
}

/** While the film runs these keys belong to it, wherever the focus is, except in a field, in a dialog, or on another button. */
function useKeys(keys: Partial<Record<string, () => unknown>>, player: { current: HTMLElement | null }): void {
  const present = useRef(keys);
  present.current = keys;
  useEffect(() => {
    const press = (e: KeyboardEvent): void => {
      const act = present.current[e.code], at = e.target instanceof Element ? e.target : null, mine = player.current?.contains(at) ?? false;
      if (!act || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!mine && at?.closest('input, select, textarea, dialog, [role="dialog"], [role="menu"]')) return;
      if (e.code === 'Space' && at?.closest('button, a, summary')) return;
      e.preventDefault();
      e.stopPropagation();
      act();
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [player]);
}
