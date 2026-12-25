// Units, the step when a piece is dragged, names, walls, and how fine the picture is. All of it belongs to this device, not to the home.
import { useEffect, useState } from 'react';
import type { Settings as All } from '../../../core/settings.ts';
import { sizeText } from '../../../units.ts';
import { useLang, useSay } from '../../speak.tsx';
import { setSettings, smallUnit, usePage, view, type PageState } from '../../state.ts';
import type { TextKey } from '../../texts.ts';
import { Choice, Row, Tick } from '../../ui.tsx';
import type { GroupProps } from '../More.tsx';

export type Topic = 'units' | 'names' | 'quality';

const UNITS = ['m', 'cm', 'mm'] as const;
/** Centimetres. The setting 0 is an older name for 1. */
const STEPS = [1, 5, 10, 25] as const;

/** What the page chooses by itself, see usual() in core/settings.ts. */
const usualQuality = ({ touch }: PageState): All['quality'] => (touch ? 'medium' : 'high');
const QUALITY: Record<All['quality'], TextKey> = { low: 'set.fast', medium: 'set.normal', high: 'set.best' };

export function Settings({ lead }: GroupProps) {
  const say = useSay(), { units, labels, quality } = usePage(s => s.settings), usual = usePage(usualQuality);
  const to = (start: Topic) => () => { lead({ name: 'settings', start }); };
  return (
    <>
      <h3>{say('more.set')}</h3>
      <Row icon="measure" leads note={say(`unit.${units}`)} onClick={to('units')}>{say('more.units')}</Row>
      <Row icon="name" leads note={say(labels ? 'more.on' : 'more.off')} onClick={to('names')}>{say('more.names')}</Row>
      <Row icon="orbit" leads note={say(quality === usual ? 'more.auto' : QUALITY[quality])} onClick={to('quality')}>{say('more.quality')}</Row>
    </>
  );
}

export function AllSettings({ start }: { start: Topic }) {
  const say = useSay(), lang = useLang(), { units, step, labels, walls, quality, rate } = usePage(s => s.settings), small = usePage(smallUnit), usual = usePage(usualQuality), live = usePage(s => s.picture === 'live');
  const begins = (topic: Topic): true | undefined => topic === start || undefined;
  return (
    <>
      <h3>{say('more.units')}</h3>
      <div data-start={begins('units')}><Choice name={say('more.units')} value={units} options={UNITS.map(value => ({ value, words: say(`set.${value}`) }))} onChange={to => { setSettings({ units: to }); }} /></div>
      <h3>{say('set.step')}</h3>
      <Choice name={say('set.step')} value={String(step || 1)} options={STEPS.map(cm => ({ value: String(cm), words: sizeText(cm, small, lang) }))} onChange={to => { setSettings({ step: Number(to) }); }} />
      <h3>{say('more.names')}</h3>
      <div data-start={begins('names')}><Choice name={say('more.names')} value={labels ? 'on' : 'off'} options={(['on', 'off'] as const).map(value => ({ value, words: say(`more.${value}`) }))} onChange={to => { setSettings({ labels: to === 'on' }); }} /></div>
      <h3>{say('set.walls')}</h3>
      <Choice name={say('set.walls')} value={walls} options={(['low', 'full'] as const).map(value => ({ value, words: say(`set.walls.${value}`) }))} onChange={to => { setSettings({ walls: to }); }} />
      <h3>{say('more.quality')}</h3>
      <div data-start={begins('quality')}>
        <Choice
          name={say('more.quality')} value={quality} onChange={to => { setSettings({ quality: to }); }}
          options={[usual, ...(['low', 'medium', 'high'] as const).filter(q => q !== usual)].map(value => ({ value, words: say(value === usual ? 'more.auto' : QUALITY[value]) }))}
        />
      </div>
      {live && <Tick checked={rate} onChange={on => { setSettings({ rate: on }); }}>{say('set.rate.show')}</Tick>}
      {live && rate && <Rate quality={quality} />}
    </>
  );
}

/** Counted for two seconds, and again when another quality is chosen. */
function Rate({ quality }: Pick<All, 'quality'>) {
  const say = useSay(), [rate, setRate] = useState<number | null>(null);
  useEffect(() => {
    let over = false;
    setRate(null);
    void view.studio?.measure().then(({ fps }) => { if (!over) setRate(Math.round(fps)); });
    return () => { over = true; };
  }, [quality]);
  return <p className="tip rate" role="status">{rate !== null && say('set.rate', { n: rate })}</p>;
}
