// "Will it get in?" as a whole.
import { useEffect } from 'react';
import first from './first.json' with { type: 'json' };
import { late, notLoaded } from './late.tsx';
import type { FirstProps, GetIn } from './types.ts';

/** Without the film the sofa just stands in its place. */
function NoFilm({ onShown, onEnd }: FirstProps) {
  useEffect(() => { onShown?.(); onEnd(); }, []);
  return null;
}

export const whole: GetIn = {
  Card: late(() => import('./Card.tsx'), notLoaded('way.ask')),
  First: late(() => import('./First.tsx'), NoFilm),
  firstSpare: first.spare,
  firstAt: [first.at.x, first.at.y],
};
