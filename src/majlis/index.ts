import type { ComponentType } from 'react';
import type { FurnitureItem } from '../design/types.ts';
import type { Home } from '../plan/home.ts';
import type { Lang } from '../plan/words.ts';

export interface MajlisProps {
  home: Home;
  room: string;
  lang: Lang;
  /** The seats as they would stand, while the person tries things out. */
  onTry(items: FurnitureItem[]): void;
  /** Puts them into the design, as one step that can be undone. */
  onDone(items: FurnitureItem[]): void;
  onClose(): void;
}
/** Null until it is finished. Then the page shows no way to it. */
export const majlis: { Card: ComponentType<MajlisProps> } | null = null;
