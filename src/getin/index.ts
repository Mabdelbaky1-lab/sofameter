import type { GetIn } from './types.ts';
import { whole } from './whole.tsx';

/** The switch for this folder. Off: the page shows the texts first.late.*, and there is no question anywhere. */
const ON: boolean = true;

export const getIn: GetIn | null = ON ? whole : null;
