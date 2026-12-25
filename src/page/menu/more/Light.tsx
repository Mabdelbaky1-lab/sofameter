// The light: day, evening or night, and sun, sky and lamps by hand.
import { useId } from 'react';
import { LIGHTING } from '../../../design/types.ts';
import { useLang, useSay } from '../../speak.tsx';
import { useHome } from '../../state.ts';
import { Button, Choice, Row, Tick } from '../../ui.tsx';
import type { GroupProps } from '../More.tsx';
import { isUsual, lampsOf, switchLamp, usualLight } from './lamps.ts';
import { Level } from '../../Level.tsx';

const TIMES = ['day', 'evening', 'night'] as const;

export function Light({ lead }: GroupProps) {
  const say = useSay(), time = useHome(s => s.design.lighting.time), setLight = useHome(s => s.setLight);
  return (
    <>
      <h3>{say('more.light')}</h3>
      <Choice name={say('more.light')} value={time} options={TIMES.map(value => ({ value, words: say(`more.${value}`) }))} onChange={to => { setLight(to); }} />
      <Row icon="day" leads onClick={() => { lead({ name: 'light' }); }}>{say('more.byhand')}</Row>
    </>
  );
}

/** The two strengths are shown as a share of what they are by day. */
const { sunIntensity: SUN, skyIntensity: SKY } = LIGHTING.day;

export function LightByHand() {
  const say = useSay(), lighting = useHome(s => s.design.lighting), setLight = useHome(s => s.setLight), usual = useHome(s => isUsual(s.design));
  const sides = say('light.sides').split(/[,\u060c] /), share = (value: number): string => say('unit.percent', { n: Math.round(value) });
  return (
    <>
      <Level name={say('light.from')} value={lighting.sunFrom} max={360} step={5} words={v => sides[Math.round(v / 45) % 8]} onChange={(sunFrom, gesture) => { setLight({ sunFrom }, { gesture }); }} />
      <Level name={say('light.height')} value={lighting.sunElevation} max={90} step={1} words={v => `${Math.round(v)}°`} onChange={(sunElevation, gesture) => { setLight({ sunElevation }, { gesture }); }} />
      <Level name={say('light.sun')} value={(lighting.sunIntensity / SUN) * 100} max={200} step={5} words={share} onChange={(v, gesture) => { setLight({ sunIntensity: (v / 100) * SUN }, { gesture }); }} />
      <Level name={say('light.sky')} value={(lighting.skyIntensity / SKY) * 100} max={200} step={5} words={share} onChange={(v, gesture) => { setLight({ skyIntensity: (v / 100) * SKY }, { gesture }); }} />
      <Level name={say('light.exposure')} value={lighting.exposure * 100} min={20} max={200} step={5} words={share} onChange={(v, gesture) => { setLight({ exposure: v / 100 }, { gesture }); }} />
      <Lamps />
      <Button icon="undo" disabled={usual} onClick={usualLight}>{say('light.back')}</Button>
    </>
  );
}

function Lamps() {
  const say = useSay(), lang = useLang(), id = useId(), design = useHome(s => s.design), home = useHome(s => s.home), setLight = useHome(s => s.setLight), { time, lamps: on, lampLevel } = design.lighting;
  const all = lampsOf({ design, home }, lang), usual = LIGHTING[time].lamps;
  if (!all.length) return <><h3>{say('light.lamps')}</h3><p className="tip">{say('light.none')}</p></>;
  return (
    <>
      <h3>{say('light.lamps')}</h3>
      <Choice
        name={say('light.lamps')} value={on === usual ? 'usual' : 'other'} onChange={to => { setLight({ lamps: (to === 'usual') === usual }); }}
        options={[{ value: 'usual', words: say('light.lamps.auto') }, { value: 'other', words: say(usual ? 'light.lamps.off' : 'light.lamps.on') }]}
      />
      <Level name={say('light.level')} value={lampLevel * 100} max={200} step={5} words={v => say('unit.percent', { n: Math.round(v) })} onChange={(v, gesture) => { setLight({ lampLevel: v / 100 }, { gesture }); }} />
      <div role="group" aria-labelledby={id}>
        <p id={id} className="lab">{say('light.list')}</p>
        {all.map(({ id: lamp, name, room, lit }) => <Tick key={lamp} checked={lit} onChange={to => { switchLamp(lamp, to); }}><bdi>{name}</bdi>{room && <small> {room}</small>}</Tick>)}
      </div>
    </>
  );
}
