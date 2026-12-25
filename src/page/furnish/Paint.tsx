// The card of a wall, a floor or a ceiling, and of everything else that can be painted: doors, windows, worktops, the toilet.
import { useState } from 'react';
import type { SurfaceAssignment } from '../../design/types.ts';
import { surfaceName, type Surface } from '../../geometry/surfaces.ts';
import { home, useHome } from '../state.ts';
import { Button, Choice, Icon, Row, Sheet, useLang, useSay } from '../ui.tsx';
import { chosenFixture, removeChosen, turnChosen } from './act.ts';
import { WALL_TONES } from './colours.ts';
import { Colours } from './Colours.tsx';
import { desk, useArrival, useDesk } from './desk.ts';
import { SurfaceMaterials } from './Materials.tsx';
import { asked, choicesFor, chosenOf, colourOf, kindOf, paintNow, scopeOf, scopesOf, SIDES, sideOf, withColour, withMaterial, type Side } from './paint.ts';
import { Swatch } from './Swatch.tsx';

export function Paint({ surface, small }: { surface: Surface; small: boolean }) {
  const say = useSay(), lang = useLang(), built = useHome(s => s.home), design = useHome(s => s.design), wanted = useDesk(d => d.scope), all = useDesk(d => d.materials !== null), heading = useArrival(surface.id), [open, setOpen] = useState(false);
  const { id, type, room, owner } = surface, paint = paintNow(built, design, surface), choices = choicesFor(kindOf(surface)), chosen = chosenOf(choices, paint), scopes = scopesOf(built, surface), scope = scopeOf(scopes, wanted);
  // the three sides of a room change places in one card. Everything else goes by its own name
  const sides = SIDES.filter(side => sideOf(built, surface, side)), side = sides.find(s => s === type), roomName = room ? built.roomsById.get(room)?.names[lang] ?? '' : '';
  const own = surfaceName(built, surface, lang), title = side ? say(`paint.${side}`) : own;

  const close = (): void => { home.getState().select(null); };
  const apply = (next: SurfaceAssignment | null, gesture?: string): void => { home.getState().paintSurfaces(asked(built, surface, scope), next, { gesture }); };
  const turnTo = (other: Side): void => { home.getState().select({ kind: 'surface', id: sideOf(built, surface, other)! }); };

  return (
    <>
      {/* it only steps aside for the list of all materials, so that everything in it stays as it was */}
      <div hidden={all}>
        <Sheet
          title={title} at="end" look="paint" onClose={close}
          head={
            <div className="head">
              <h2 ref={heading} tabIndex={-1}>{side ? <Button look="pick" aria-expanded={open} onClick={() => { setOpen(!open); }}>{title}<Icon name="down" /></Button> : title}</h2>
              {side && <span className="joins">{roomName}</span>}
              <Button icon="close" name={say('furnish.close')} onClick={close} />
            </div>
          }
        >
          {side && open && <Choice name={roomName} value={side} options={sides.map(value => ({ value, words: say(`paint.${value}`) }))} onChange={turnTo} />}
          {owner && <DoorButton id={owner} />}
          {scopes.length > 1 && <Choice name={title} value={scope} options={scopes.map(value => ({ value, words: say(value === 'one' && type !== 'wall' ? 'paint.only' : `paint.${value}`) }))} onChange={value => { desk.setState({ scope: value }); }} />}
          <p className="lab wide-only">{say('paint.material')}</p>
          <div className="floors mats">
            {choices.map(choice => (
              <button key={choice.def.id} type="button" aria-pressed={choice === chosen} onClick={() => { apply(withMaterial(paint, choice.def.id)); }}>
                <Swatch def={choice.def} color={choice === chosen ? colourOf(paint) : undefined} /><span>{choice.words ? say(choice.words) : choice.def.names[lang]}</span>
              </button>
            ))}
          </div>
          <p className="lab wide-only">{say('furnish.colour')}</p>
          <Colours tones={WALL_TONES} value={colourOf(paint)} onChange={(color, gesture) => { apply(withColour(paint, color), gesture); }} />
          {(!small || open || !side) && <><div className="cut" /><Row icon="list" leads onClick={() => { desk.setState({ materials: {} }); }}>{say('paint.more')}</Row></>}
          {chosenFixture() && (
            <div className="acts duo">
              <Button look="act" icon="turn" onClick={() => { turnChosen(90); }}>{say('furnish.turn')}</Button>
              <Button look="act stop" icon="remove" onClick={removeChosen}>{say('furnish.remove')}</Button>
            </div>
          )}
        </Sheet>
      </div>
      {all && <SurfaceMaterials key={id} surface={surface} name={scope === 'one' ? own : `${title}: ${scope === 'home' ? say('paint.home') : roomName}`} paint={paint} onPaint={apply} />}
    </>
  );
}

/** Doors open and close from their card as well, not only with two clicks. */
function DoorButton({ id }: { id: string }) {
  const say = useSay(), kind = useHome(s => s.home.doorsById.get(id)?.kind ?? 'open'), open = useHome(s => s.design.openDoors.includes(id));
  if (kind === 'open') return null;
  return <Button kind="outline" icon="door" onClick={() => { home.getState().toggleDoor(id); }}>{say(open ? 'door.shut' : 'door.open')}</Button>;
}
