// The seats along the walls as a whole.
import { late, notLoaded } from '../getin/late.tsx';
import type { MajlisProps } from './index.ts';

export const whole = { Card: late<MajlisProps>(() => import('./Card.tsx'), notLoaded('item.majlis')) };
