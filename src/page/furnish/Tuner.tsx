// The numbers of the chosen material: how large its tiles are, how they lie, how it shines.
import type { SurfaceAssignment } from '../../design/types.ts';
import { sizeText } from '../../units.ts';
import { Level } from '../Level.tsx';
import { Choice, Fold, useLang, useSay } from '../ui.tsx';
import { ColourField } from './Colours.tsx';
import { NumberField } from './fields.tsx';
import { tuned, tuningOf, type Tuning } from './tuning.ts';
import type { TextKey } from '../texts.ts';

const WORDS: Record<Tuning['name'], TextKey> = {
  size: 'paint.size', width: 'paint.image.width', turn: 'paint.turn', pattern: 'paint.pattern', joint: 'paint.joint', jointColour: 'paint.joint.colour',
  shine: 'paint.rough', relief: 'paint.relief', metal: 'paint.metal', clear: 'paint.glass',
};
/** Centimetres, and millimetres for the joint. */
const RANGES = { size: [2, 300], width: [5, 1200], joint: [0, 50] } satisfies Record<string, [number, number]>;
const MOST = { shine: 100, relief: 300, metal: 100, clear: 95 };

export function Tuner({ paint, onPaint }: { paint: SurfaceAssignment; onPaint(paint: SurfaceAssignment, gesture?: string): void }) {
  const say = useSay(), lang = useLang(), unitName = (unit: 'cm' | 'mm'): string => sizeText(0, unit, lang).split(' ')[1];
  const field = (tuning: Tuning) => {
    const { name } = tuning, words = say(WORDS[name]), change = (value: Tuning['value'], gesture?: string): void => { onPaint(tuned(paint, name, value), gesture); };
    switch (name) {
      case 'size': case 'width': case 'joint':
        return <NumberField key={name} label={words} value={tuning.value} range={RANGES[name]} unit={unitName(name === 'joint' ? 'mm' : 'cm')} onChange={v => { if (v !== null) change(v); }} />;
      case 'turn': return <NumberField key={name} label={words} value={tuning.value} unit="°" onChange={v => { change(v ?? 0); }} />;
      case 'pattern':
        return <div key={name}><p className="lab">{words}</p><Choice name={words} value={tuning.value} options={(['grid', 'brick'] as const).map(value => ({ value, words: say(`paint.${value}`) }))} onChange={change} /></div>;
      case 'jointColour': return <div key={name}><p className="lab">{words}</p><ColourField label={words} value={tuning.value} onChange={change} /></div>;
      default: return <Level key={name} name={words} value={tuning.value} max={MOST[name]} step={5} words={v => `${v}%`} onChange={change} />;
    }
  };
  const all = tuningOf(paint), isWidth = ({ name }: Tuning): boolean => name === 'width';
  // how wide a person's own picture is, nobody else can know: that field is always in sight
  return <>{all.filter(isWidth).map(field)}<Fold title={say('paint.tune')}>{all.filter(t => !isWidth(t)).map(field)}</Fold></>;
}
