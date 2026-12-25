// A place in small, for everybody who builds one: a sheet for what is selected, its sizes, a button that removes it, its keys, and
// a hand that drags it. It stands beside all the parts on parts.html, and in the real page on place.html.
import { newGesture } from '../../src/core/store.ts';
import { useKeys, useMark } from '../../src/page/hooks.ts';
import { useHand } from '../../src/page/pointer.ts';
import { home, ownerOf, planBefore, take, takeBack, useHome, usePage } from '../../src/page/state.ts';
import { Button, Sheet, SizeField, Sizes, useLang, useSay } from '../../src/page/ui.tsx';
import { roomAt } from '../../src/plan/derive.ts';
import { moveRoom, remove } from '../../src/plan/edit.ts';
import { edgesOf } from '../../src/plan/outline.ts';
import { sideOf, typeSize } from '../../src/plan/typed.ts';
import { LIMITS } from '../../src/plan/types.ts';
import { roomName } from '../../src/plan/words.ts';

export function ExamplePlace() {
  const id = useHome(s => (s.selection ? s.home.roomsById.get(ownerOf(s.selection))?.id : undefined));
  useMark('example');
  useHand({
    press: ({ point }) => {
      // where it was pressed counts, not what was hit: a sofa in the selected room moves the room, too
      if (!id || !point || roomAt(home.getState().home, point[0] / 100, point[1] / 100)?.id !== id) return null;
      const gesture = newGesture();
      return {
        moves: id,
        move: ({ point: to }) => { if (to) take(moveRoom(planBefore(gesture), id, to[0] - point[0], to[1] - point[1]), { gesture }); },
        end: () => undefined,
        cancel: () => { takeBack(gesture); },
      };
    },
  });
  // the key gives another room a sheet of its own, with new fields
  return id ? <RoomSheet key={id} id={id} /> : null;
}

function RoomSheet({ id }: { id: string }) {
  const say = useSay(), lang = useLang(), plan = useHome(s => s.plan), unit = usePage(s => s.settings.units);
  const room = plan.rooms.find(r => r.id === id)!, edges = edgesOf(room.corners), name = roomName(plan, id, lang);
  const close = (): void => { home.getState().select(null); };
  const removeRoom = (): void => { take(remove(plan, [id]), { removed: name }); };
  const move = (x: number, y: number) => (shift: boolean): void => { const cm = shift ? 1 : 10; take(moveRoom(plan, id, x * cm, y * cm)); };
  useKeys({ Delete: removeRoom, Backspace: removeRoom, ArrowLeft: move(-1, 0), ArrowRight: move(1, 0), ArrowUp: move(0, -1), ArrowDown: move(0, 1) });
  return (
    <Sheet title={name} at="start" onClose={close}>
      <Sizes columns={2}>
        {(['width', 'length'] as const).map(size => {
          const side = sideOf(room, size);
          if (side === null) return null;
          // false when the plan cannot take the size: then the number stays in the field, to be corrected
          const change = (cm: number, gesture?: string): boolean => {
            const edit = typeSize(gesture ? planBefore(gesture) : plan, id, side, cm);
            return !edit.hits && !edit.held && take(edit, { gesture }).ok;
          };
          return (
            <SizeField
              key={size} label={say(`draw.${size}`)} cm={edges[side].length} min={LIMITS.roomSide} max={LIMITS.extent} unit={unit} mark={room.typed?.includes(side) ? 'typed' : 'drawn'} tape steps
              onChange={(cm, _, gesture) => change(cm, gesture)} onPull={change}
            />
          );
        })}
      </Sizes>
      <Button look="tb remove" icon="remove" onClick={removeRoom}>{say('draw.remove')}</Button>
    </Sheet>
  );
}
