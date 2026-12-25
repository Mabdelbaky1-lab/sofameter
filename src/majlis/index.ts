import type { ComponentType } from 'react';
import type { Design, FurnitureItem } from '../design/types.ts';
import type { Home } from '../plan/home.ts';
import type { Lang } from '../plan/words.ts';
import type { FilmStage } from '../scene/page.ts';
import { whole } from './whole.tsx';

export interface MajlisProps {
  home: Home;
  room: string;
  lang: Lang;
  /** The furniture that is there: seats from an earlier time are known again, and what stands in the way is named. */
  design?: Design;
  /** With it the card draws the seats itself. Null: the browser cannot draw in 3D. */
  stage?: FilmStage | null;
  /** True when somebody asked for less movement. */
  calm?: boolean;
  /** The seats as they would stand, while the person tries things out. */
  onTry(items: FurnitureItem[]): void;
  /** Puts them into the design, as one step that can be undone. `instead`: seats from an earlier time, which they replace. */
  onDone(items: FurnitureItem[], instead?: readonly string[]): void;
  onClose(): void;
}

/** The switch for this folder. Off: the page shows no way to it. */
const ON: boolean = true;

export const majlis: { Card: ComponentType<MajlisProps> } | null = ON ? whole : null;
