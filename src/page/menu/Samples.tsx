// The page with the sample homes, each with a small drawing.
import { useMemo } from 'react';
import { planDrawing } from '../../export/drawing.ts';
import { homeOf } from '../../plan/derive.ts';
import { openSample, SAMPLES } from '../../samples/index.ts';
import { useLang } from '../speak.tsx';
import { openSampleHome, useHome, type WindowProps } from '../state.ts';

export function Samples({ onClose }: WindowProps) {
  const lang = useLang(), open = useHome(s => s.open.sample);
  const drawings = useMemo(() => SAMPLES.map(({ id }) => {
    const { plan, designs: [design] } = openSample(id);
    return `data:image/svg+xml,${encodeURIComponent(planDrawing(homeOf(plan), design, { lang, names: false }))}`;
  }), [lang]);
  return SAMPLES.map(({ id, names, hint }, i) => (
    <button key={id} type="button" className="thumb" aria-current={id === open || undefined} onClick={id === open ? onClose : () => { openSampleHome(id); }}>
      <img src={drawings[i]} alt="" /><span><b>{names[lang]}</b><small>{hint[lang]}</small></span>
    </button>
  ));
}
