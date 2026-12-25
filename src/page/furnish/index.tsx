// Placing furniture at its real size, and choosing colours and materials.
import { useEffect, useMemo } from 'react';
import { gapsOf, shownGaps } from '../../design/gaps.ts';
import { surfacesOf } from '../../geometry/surfaces.ts';
import type { Studio } from '../../scene/studio.ts';
import { useKeys, useMark } from '../hooks.ts';
import { useHand } from '../pointer.ts';
import { smallUnit, useHome, usePage, type PlaceProps } from '../state.ts';
import { Button, useLang, useSay } from '../ui.tsx';
import { chosenFixture, chosenPiece, copyChosen, moveChosen, removeChosen, turnChosen } from './act.ts';
import { clearDesk, desk, useDesk } from './desk.ts';
import './furnish.css';
import { chooseHand, holdHand, letGo, turnHeld } from './hand.ts';
import { List } from './List.tsx';
import { marksOf, NO_MARKS, stripsOf } from './marks.ts';
import { Marks } from './Marks.tsx';
import type { Arrow } from './moves.ts';
import { asked, scopeOf, scopesOf } from './paint.ts';
import { Paint } from './Paint.tsx';
import { Piece } from './Piece.tsx';
import { spaceLeft, troubleWith } from './trouble.ts';

export function Furnish(props: PlaceProps) {
  const asking = usePage(s => s.question !== null);
  useEffect(() => clearDesk, []);
  // "Will it get in?" has the window for itself
  return asking ? null : <Workshop {...props} />;
}

function Workshop({ studio, small }: PlaceProps) {
  const say = useSay(), adding = useDesk(d => d.adding), sized = usePage(s => s.sized !== null), open = adding || sized, holding = useDesk(d => d.held !== null);
  const { item, surface, trouble, space, marks } = useChosen(), seats = usePage(s => s.majlisRoom !== null);
  useMark(open ? 'adding' : null);
  useHand(holding ? holdHand : chooseHand);
  useFurnitureKeys(studio, holding);
  return (
    <>
      <Marks studio={studio} marks={marks} />
      {/* phone-only, and not small: the list has no room of its own on a phone held sideways either */}
      {!trouble && <Button look="btn paper add phone-only" icon="plus" onClick={() => { desk.setState({ adding: true }); }}>{say('furnish.add')}</Button>}
      {/* a new sheet when it is opened, so that the focus finds the way back to the button */}
      {(open || !small) && <List key={String(open)} small={small} opened={open} />}
      {/* seats along the walls have a card of their own in the same place */}
      {item && !seats && <Piece key={item.id} item={item} trouble={trouble} space={space} small={small} />}
      {surface && !seats && <Paint surface={surface} small={small} />}
    </>
  );
}

/** What is chosen, and everything that the cards and the picture show about it. */
function useChosen() {
  const lang = useLang(), unit = usePage(smallUnit), home = useHome(s => s.home), design = useHome(s => s.design), selection = useHome(s => s.selection), moved = useDesk(d => d.moved), wanted = useDesk(d => d.scope);
  return useMemo(() => {
    const item = selection?.kind === 'furniture' ? design.furniture.find(f => f.id === selection.id) : undefined;
    const found = selection?.kind === 'surface' ? surfacesOf(home).get(selection.id) : undefined, surface = found?.editable ? found : undefined;
    const built = { home, design }, trouble = item ? troubleWith(item, built, lang) : null, gaps = item && !trouble ? shownGaps(gapsOf(item, design.furniture, home), moved) : [];
    const strips = surface ? stripsOf(home, asked(home, surface, scopeOf(scopesOf(home, surface), wanted))) : [];
    return { item, surface, trouble, space: spaceLeft(gaps, built, unit, lang), marks: item ? marksOf(item, trouble, gaps, home, unit, lang) : { ...NO_MARKS, outlines: strips } };
  }, [home, design, selection, moved, wanted, unit, lang]);
}

function useFurnitureKeys(studio: Studio | null, holding: boolean): void {
  const nothing = (): boolean => !chosenPiece() && !chosenFixture();
  // without a piece to move, the arrows turn the picture
  const move = (arrow: Arrow) => (fine: boolean): false | void => { if (nothing()) return false; moveChosen(arrow, fine, studio?.camera().azimuth ?? 0, performance.now()); };
  const act = (run: () => void) => (): false | void => { if (nothing()) return false; run(); };
  const turn = (fine: boolean): false | void => {
    if (holding) { turnHeld(fine ? 15 : 90); return; }
    if (nothing()) return false;
    turnChosen(fine ? 15 : 90);
  };
  useKeys({
    ArrowLeft: move('ArrowLeft'), ArrowRight: move('ArrowRight'), ArrowUp: move('ArrowUp'), ArrowDown: move('ArrowDown'),
    KeyR: turn, 'mod+KeyD': act(copyChosen), Delete: act(removeChosen), Backspace: act(removeChosen),
    Escape: () => { if (!holding) return false; letGo(); },
  });
}
