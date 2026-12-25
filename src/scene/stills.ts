// The still pictures of the first visit. They are made by the app itself: npm run stills
import type { StillName } from './first.ts';

const files: Record<string, string> = import.meta.env.MODE === 'single' ? {} : import.meta.glob<string>('./stills/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });

/** The address of a still picture. null when there is none (the one-file version has none): then the mat stands there until the
 *  live picture is ready. */
export const stillOf = (name: StillName, time: 'day' | 'evening'): string | null => files[`./stills/${name}-${time}.webp`] ?? null;
