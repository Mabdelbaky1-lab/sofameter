// "Will it get in?" as the page sees it. The page runs without it: then getIn is null (see index.ts).
import type { ComponentType } from 'react';
import type { Design } from '../design/types.ts';
import type { Home } from '../plan/home.ts';
import type { Edit } from '../plan/edit.ts';
import type { Plan } from '../plan/types.ts';
import type { Lang } from '../plan/words.ts';
import type { FilmStage, XY } from '../scene/page.ts';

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
   *  and stands in this room. Missing for a piece that already stands in the home, and in a home that was opened from a link.
   *  `room` is the one that was chosen in the card; without it the room of the question. */
  onPlace?(room?: string): void;
  onClose(): void;
}

export interface FirstProps {
  lang: Lang;
  stage: FilmStage;
  /** Less movement: the sofa waits in the gate. So the page offers "Show the way again" from the start, and puts First in anew for it. */
  calm: boolean;
  /** The live picture lies on the still one: the film may go on from there. */
  ready: boolean;
  /** Somebody touched the picture or a button. */
  stopped: boolean;
  /** The home in the picture. The names of its pieces are new whenever a home is opened, so the film cannot know them by itself: without
   *  this, and in a home for which no way was stored, the sofa just stands in its place. */
  shown?: { plan: Plan; design: Design };
  /** The live sofa stands where it stands in the still picture, which may go now. */
  onShown?(): void;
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
  /** Where this sign belongs on the plan: in the gate. */
  firstAt?: XY;
}
