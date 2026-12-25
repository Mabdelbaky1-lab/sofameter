// The card of the chosen piece: its sizes and its colour, whether it gets in, and turn, copy, remove. Everything else is one step further.
import { useState, type MouseEvent } from 'react';
import { newGesture } from '../../core/store.ts';
import type { FurnitureItem } from '../../design/types.ts';
import { itemName } from '../../export/list.ts';
import { catalogById, standOf } from '../../furniture/catalog.ts';
import { getIn } from '../../getin/index.ts';
import { cm } from '../../units.ts';
import { ask } from '../question.ts';
import { home } from '../state.ts';
import { Button, Fold, Icon, Sheet, SizeField, Sizes, useLang, useSay } from '../ui.tsx';
import { copyChosen, removeChosen, resizeChosen, turnChosen, type SizeName } from './act.ts';
import { colourOfPiece, mainParts, PIECE_TONES, usualOf } from './colours.ts';
import { Colours } from './Colours.tsx';
import { useArrival, useDesk } from './desk.ts';
import { Details } from './Details.tsx';
import { PartMaterials } from './Materials.tsx';
import { withColour } from './paint.ts';
import type { Trouble } from './trouble.ts';

interface PieceProps {
  item: FurnitureItem;
  trouble: Trouble | null;
  /** What the yellow tapes show, in words. */
  space: string;
  small: boolean;
}

export function Piece({ item, trouble, space, small }: PieceProps) {
  const say = useSay(), lang = useLang(), [open, setOpen] = useState(false), part = useDesk(d => d.materials?.part), heading = useArrival(item.id);
  const name = itemName(item, lang), close = (): void => { home.getState().select(null); };
  // a phone has room for what is wrong or for the sizes, until somebody asks for more. Of a piece that is too tall it needs both
  const sizes = !small || !trouble || trouble.tooTall || open, asks = !trouble && getIn !== null && isAsked(item);

  return (
    <>
      {/* it only steps aside for the list of all materials, so that everything in it stays as it was */}
      <div hidden={part !== undefined} {...STEADY}>
        <Sheet
          title={name} at="end" look="piece" onClose={close}
          head={
            <div className="head">
              <h2 ref={heading} tabIndex={-1}>{small ? <Button look="pick" aria-expanded={open} onClick={() => { setOpen(!open); }}>{name}<Icon name="down" /></Button> : name}</h2>
              <Button icon="close" name={say('furnish.close')} onClick={close} />
            </div>
          }
        >
          {trouble ? <InTheWay {...trouble} /> : <p className="quiet" role="status">{space && say('furnish.left', { what: space })}</p>}
          {sizes && <PieceSizes item={item} tape={!trouble} />}
          {!trouble && (!small || open) && <Colour item={item} />}
          {/* on a phone the question comes right after the tape */}
          {sizes && !(small && asks && !open) && <div className="cut" />}
          {asks && <Button look="ask" icon="way" onClick={() => { ask(item.id); }}><span>{say('way.ask')}</span></Button>}
          <div className="acts">
            <Button look="act" icon="turn" disabled={standOf(item) === 'wall'} onClick={() => { turnChosen(90); }}>{say('furnish.turn')}</Button>
            <Button look="act" icon="copy" onClick={copyChosen}>{say('furnish.copy')}</Button>
            <Button look="act stop" icon="remove" onClick={removeChosen}>{say('furnish.remove')}</Button>
          </div>
          {small ? open && <><div className="cut" /><Details item={item} /></> : <Fold title={say('item.details')}><Details item={item} /></Fold>}
        </Sheet>
      </div>
      {part && <PartMaterials item={item} part={part} />}
    </>
  );
}

const usedField = (): HTMLElement | null => document.querySelector('.piece :is(.val input, .pull):focus');
const onButton = ({ target }: MouseEvent): boolean => target instanceof Element && target.closest('button') !== null;
/** On a low phone the tape is there only while a field is in use. If a button took the focus at once, the tape would go before the tap is
 *  over, and the button would slip away from under the finger. So the field keeps the focus until the click. */
const STEADY = {
  onMouseDownCapture: (e: MouseEvent): void => { if (onButton(e) && usedField()) e.preventDefault(); },
  onClickCapture: (e: MouseEvent): void => { if (onButton(e)) usedField()?.blur(); },
};

/** What is wrong with its place, what to do, and what it is that stands in the way. */
function InTheWay({ title, what, tooTall }: Trouble) {
  const say = useSay();
  return (
    <div className="wrong" role="status">
      <Icon name={title === 'furnish.door' ? 'door' : 'wrong'} />
      <p><b>{say(title)}</b>{!tooTall && <span>{say('furnish.clash.help')}</span>}{what && <span>{say('furnish.clash.with', { what })}</span>}</p>
    </div>
  );
}

/** Centimetres. */
const LONGEST = 999, HIGHEST = 600;

function PieceSizes({ item: { size: [width, height, depth] }, tape }: { item: FurnitureItem; tape: boolean }) {
  const say = useSay();
  const field = (name: SizeName, metres: number, most: number) => (
    <SizeField
      label={say(`furnish.${name}`)} cm={cm(metres)} min={1} max={most} tape={tape}
      onChange={(size, _exact, gesture) => { resizeChosen(name, size, gesture); }} onPull={(size, gesture) => { resizeChosen(name, size, gesture); }}
    />
  );
  return <Sizes columns={3}>{field('width', width, LONGEST)}{field('depth', depth, LONGEST)}{field('height', height, HIGHEST)}</Sizes>;
}

function Colour({ item }: { item: FurnitureItem }) {
  const say = useSay(), parts = mainParts(item), usual = usualOf(item);
  const paint = (color: string, gesture = newGesture()): void => {
    for (const part of parts) home.getState().paintPart(item.id, part, withColour(item.materials?.[part] ?? { materialId: usual.get(part)! }, color), { gesture });
  };
  return (
    <>
      <p className="tip">{say('furnish.size')}</p>
      {parts.length > 0 && <><p className="lab">{say('furnish.colour')}</p><Colours tones={PIECE_TONES} value={colourOfPiece(item)} onChange={paint} /></>}
    </>
  );
}

/** Centimetres. Smaller things get through every door. */
const LONG = 100;
const isAsked = (item: FurnitureItem): boolean =>
  standOf(item) === 'floor' && Math.max(...item.size.map(cm)) > LONG && (item.catalogId === 'own-model' || !!catalogById.get(item.catalogId)?.solid);
