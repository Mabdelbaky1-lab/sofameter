// How somebody walks: with clicks, as in a game, or with two thumbs; from which height, how fast, and how wide.
import type { WalkSettings } from '../../../scene/page.ts';
import { useSay } from '../../speak.tsx';
import { setSettings, usePage } from '../../state.ts';
import { Choice, Row, SizeField, Tick } from '../../ui.tsx';
import type { GroupProps } from '../More.tsx';
import { Level } from '../../Level.tsx';

export function Walking({ lead }: GroupProps) {
  const say = useSay();
  return <Row icon="walk" leads onClick={() => { lead({ name: 'walking' }); }}>{say('more.walk')}</Row>;
}

/** What each way needs. A tablet with a mouse has all of them. */
const NEEDS: Record<WalkSettings['way'], string> = { click: 'all', game: '(any-pointer: fine)', thumbs: '(any-pointer: coarse)' };
const WAYS = ['click', 'game', 'thumbs'] as const;

export function HowToWalk() {
  const say = useSay(), { walk, map } = usePage(s => s.settings);
  const change = (patch: Partial<WalkSettings>): void => { setSettings({ walk: { ...walk, ...patch } }); }, share = (value: number): string => say('unit.percent', { n: Math.round(value) });
  const ways = WAYS.filter(way => way === walk.way || window.matchMedia(NEEDS[way]).matches);
  return (
    <div className="walkset">
      <Choice name={say('walkset.way')} value={walk.way} options={ways.map(value => ({ value, words: say(`walkset.${value}`) }))} onChange={way => { change({ way }); }} />
      <SizeField label={say('walkset.eye')} cm={walk.eye} min={60} max={220} onChange={eye => { change({ eye }); }} />
      {/* the engine counts from the middle of the body to its side */}
      <SizeField label={say('walkset.body')} cm={walk.body * 2} min={20} max={80} onChange={cm => { change({ body: cm / 2 }); }} />
      <Level name={say('walkset.speed')} value={walk.speed * 100} min={25} max={300} step={5} words={share} onChange={v => { change({ speed: v / 100 }); }} />
      <Level name={say('walkset.look')} value={walk.look * 100} min={25} max={300} step={5} words={share} onChange={v => { change({ look: v / 100 }); }} />
      <Tick checked={walk.steps} onChange={steps => { change({ steps }); }}>{say('walkset.steps')}</Tick>
      <Tick checked={map} onChange={on => { setSettings({ map: on }); }}>{say('walkset.map')}</Tick>
    </div>
  );
}
