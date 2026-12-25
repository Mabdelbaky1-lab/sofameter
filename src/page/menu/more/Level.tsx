// A value between two ends: its name, what it is now in words, and a slider.
import { useRef } from 'react';
import { newGesture } from '../../../core/store.ts';
import { Slider } from '../../ui.tsx';

export interface LevelProps {
  name: string;
  value: number;
  min?: number;
  max: number;
  step: number;
  words(value: number): string;
  onChange(value: number, gesture: string): void;
}
export function Level({ name, value, min = 0, max, step, words, onChange }: LevelProps) {
  // One pull, or one visit with the keys, is one step for "Undo". A visit is over when the keyboard leaves. Its arrival tells nothing:
  // whoever presses beside the knob has changed the value by then
  const gesture = useRef(''), next = (): void => { gesture.current = ''; };
  return (
    <div className="level" onPointerDown={next} onBlur={next}>
      <p aria-hidden="true"><span>{name}</span><span className="num">{words(value)}</span></p>
      <Slider name={name} value={value - min} max={max - min} step={step} words={v => words(v + min)} onChange={v => { onChange(v + min, gesture.current ||= newGesture()); }} />
    </div>
  );
}
