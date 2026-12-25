// "Will it get in?" as the page sees it. The page runs without it: then getIn is null (see index.ts).
import type { ComponentType } from 'react';
import type { Design } from '../design/types.ts';
import type { Home } from '../plan/home.ts';
import type { Edit } from '../plan/edit.ts';
import type { Plan } from '../plan/types.ts';
import type { Lang } from '../plan/words.ts';
import type { FilmStage } from '../scene/page.ts';

export interface GetInQuestion {
  /** The piece in the home it is about; none for a piece from a shop that is not placed yet. */
  item: string | null;
  /** The name in the headline of the card. */
  name: string | null;
  /** Whole centimetres, as the piece stands and as the card shows them. For the calculation the longer one of width and depth is the length.
   *  0 means: not typed yet. The field is empty, and nothing is calculated before all three are there. */
  size: { width: number; depth: number; height: number };
  /** Where it should stand. */
  room: string;
}

export interface GetInProps {
  question: GetInQuestion;
  plan: Plan;
  home: Home;
  design: Design;
  lang: Lang;
  /** Null without 3D: the way is then drawn on the flat plan. */
  stage: FilmStage | null;
  /** Less movement: outlines and buttons instead of a film. */
  calm: boolean;
  /** A clear width that was typed goes into the plan, as one step that can be undone. */
  onEdit(edit: Edit): void;
  /** Another size was typed. The page changes the piece in the home, too, if there is one, and hands over the new question. */
  onSize(size: GetInQuestion['size']): void;
  /** A piece from a shop that is not in the home yet: the page opens the list, and the next piece that is chosen there gets these sizes
   *  and stands in this room. Missing for a piece that already stands in the home, and in a home that was opened from a link. */
  onPlace?(): void;
  onClose(): void;
}

export interface FirstProps {
  lang: Lang;
  stage: FilmStage;
  calm: boolean;
  /** The live picture lies on the still one: the film may go on from there. */
  ready: boolean;
  /** Somebody touched the picture or a button. */
  stopped: boolean;
  /** The sofa stands in its place. */
  onEnd(): void;
}

export interface GetIn {
  /** The card with sizes, doors, answer, ideas and film. */
  Card: ComponentType<GetInProps>;
  /** The film of the first visit. */
  First: ComponentType<FirstProps>;
  /** The number on the sign of the first picture. It comes from the stored way, not from a text. */
  firstSpare: number;
}
