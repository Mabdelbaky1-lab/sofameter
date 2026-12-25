// What a mouse, a finger or a pen does to the 3D picture. Three situations: looking from outside or above, changing
// the plan from above, and walking. Every change goes through the store; one drag is one step for undo.
import { newGesture, type Selected } from '../core/store.ts';
import type { FurnitureItem } from '../design/types.ts';
import { clashes, placeItem } from '../design/place.ts';
import { standOf } from '../furniture/catalog.ts';
import { addDoor, addRoom, addWindow, moveFixture, moveOpening, moveRoom, moveWall, rectCorners, type Edit } from '../plan/edit.ts';
import { pickPlan, snapMove, snapRect, snapWall, wallSpot, type Picked } from '../plan/snap.ts';
import type { Plan, Point, Rect } from '../plan/types.ts';
import { isLamp, type Hit, type Studio } from '../scene/studio.ts';
import { app, home, lines, say, set, words } from './state.ts';

/** Pixels a finger or mouse may move and still count as a click. */
const STILL = 6;
const STICK = 56;
const DOOR_WIDTH = 90, WINDOW_WIDTH = 140;

export interface Stick { x: number; y: number; dx: number; dy: number }
interface Drag { move: (e: PointerEvent) => void; end?: () => void }

export function attachPointer(studio: Studio, showStick: (stick: Stick | null) => void): () => void {
  const canvas = studio.canvas, touches = new Map<number, { x0: number; y0: number; x: number; y: number; at: number; stick: boolean }>();
  let down: { x: number; y: number; id: number; target: Selected | null; moved: boolean } | null = null, drag: Drag | null = null;
  const cm = (p: readonly number[]): Point => [Math.round(p[0] * 100), Math.round(p[1] * 100)];
  const planPoint = (e: PointerEvent): Point | null => { const p = studio.floorPoint(e.clientX, e.clientY); return p && cm(p); };
  const drawing = () => app.getState().mode === 'plan' && app.getState().tab === 'rooms';

  // --- furniture ---------------------------------------------------------------------------------------------------

  /** Where a piece goes for a pointer position. Things on walls follow the wall they are pointed at, at its height. */
  const placeAt = (item: FurnitureItem, e: { clientX: number; clientY: number }, shift: Point = [0, 0]): FurnitureItem | null => {
    const s = home.getState(), others = s.design.furniture.filter(f => f.id !== item.id), stand = standOf(item);
    if (stand === 'wall' && app.getState().mode !== 'plan') {
      const hit = studio.wallPoint(e.clientX, e.clientY);
      if (hit) return placeItem({ ...item, position: [item.position[0], Math.max(0, hit.point[1] - item.size[1] / 2), item.position[2]] }, hit.point[0], hit.point[2], s.home, { others });
    }
    const p = studio.floorPoint(e.clientX, e.clientY, stand === 'floor' ? 0 : item.position[1]);
    return p && placeItem(item, p[0] + shift[0], p[1] + shift[1], s.home, { others });
  };

  const dragFurniture = (id: string, e: PointerEvent): Drag | null => {
    const item = home.getState().design.furniture.find(f => f.id === id), from = item && studio.floorPoint(e.clientX, e.clientY, standOf(item) === 'floor' ? 0 : item.position[1]);
    if (!item || item.locked || !from) return null;
    const gesture = newGesture(), shift: Point = [item.position[0] - from[0], item.position[2] - from[1]];
    return { move: ev => { const next = placeAt(item, ev, shift); if (next) home.getState().changeFurniture(id, { position: next.position, rotationY: next.rotationY }, { gesture }); } };
  };

  const ghost = (e: { clientX: number; clientY: number }): FurnitureItem | null => {
    const { placing } = app.getState();
    if (!placing) return null;
    const at = placeAt(placing, e), s = home.getState();
    studio.setGhost(at, !!at && clashes(at, s.design.furniture, s.home).length > 0);
    return at;
  };

  // --- the plan ----------------------------------------------------------------------------------------------------

  const surfaceOf = (p: Picked): Selected => {
    if (p.kind === 'room') return { kind: 'surface', id: `${p.id}.floor` };
    if (p.kind === 'wall') return { kind: 'surface', id: home.getState().home.roomsById.get(p.id)?.walls.find(w => w.edge === p.edge)?.id ?? `${p.id}.floor` };
    const part = { door: home.getState().home.doorsById.get(p.id)?.kind === 'slide' ? 'glass' : 'leaf', window: 'glass', fixture: 'body' }[p.kind];
    return { kind: 'surface', id: `${p.id}.${part}` };
  };

  const dragPlan = (picked: Picked, from: Point): Drag => {
    const plan = home.getState().plan, gesture = newGesture(), fixture = plan.fixtures.find(f => f.id === picked.id);
    const opening = [...plan.doors, ...plan.windows].find(o => o.id === picked.id), outside = plan.windows.some(w => w.id === picked.id);
    const side = home.getState().home.roomsById.get(picked.id)?.walls.find(w => w.edge === (picked.kind === 'wall' ? picked.edge : -1))?.side;
    let problem: string | null = null;
    const change = (dx: number, dy: number): Edit | null => {
      switch (picked.kind) {
        case 'wall': return moveWall(plan, picked.id, picked.edge, snapWall(plan, picked.id, picked.edge, side === 'north' || side === 'south' ? dy : dx));
        case 'room': return moveRoom(plan, picked.id, ...snapMove(plan, picked.id, dx, dy));
        case 'fixture': return fixture ? moveFixture(plan, picked.id, [fixture.corner[0] + fixture.size[0] / 2 + dx, fixture.corner[1] + fixture.size[1] / 2 + dy]) : null;
        default: {
          if (!opening) return null;
          const width = Math.abs(opening.to[0] - opening.from[0]) + Math.abs(opening.to[1] - opening.from[1]);
          const spot = wallSpot(plan, [(opening.from[0] + opening.to[0]) / 2 + dx, (opening.from[1] + opening.to[1]) / 2 + dy], width, { moving: picked.id, outside });
          return spot && moveOpening(plan, picked.id, spot);
        }
      }
    };
    return {
      move: e => {
        const p = planPoint(e), edit = p && change(p[0] - from[0], p[1] - from[1]);
        if (!edit) return;
        const result = home.getState().setPlan(edit.plan, { gesture });
        problem = result.ok ? null : lines(result.issues.filter(i => i.level === 'error'), edit.plan)[0];
      },
      end: () => { if (problem) say({ title: words().refused, lines: [problem] }); },
    };
  };

  const drawRoom = (from: Point): Drag => ({
    move: e => {
      const p = planPoint(e);
      if (p) set({ sketch: snapRect(home.getState().plan, [Math.min(from[0], p[0]), Math.min(from[1], p[1]), Math.max(from[0], p[0]), Math.max(from[1], p[1])]) });
    },
    end: () => {
      const { sketch } = app.getState();
      set({ sketch: null });
      if (sketch && sketch[2] - sketch[0] >= 50 && sketch[3] - sketch[1] >= 50) take(addRoom(home.getState().plan, { use: 'other', corners: rectCorners(sketch) }), id => `${id}.floor`);
    },
  });

  /** Takes over a new room, door or window and selects it, or says why not. */
  const take = (edit: Edit, surface: (id: string) => string): void => {
    const result = home.getState().editPlan(edit);
    if (result.ok) { set({ tool: null }); home.getState().select({ kind: 'surface', id: surface(edit.id!) }); } else say({ title: words().refused, lines: lines(result.issues.filter(i => i.level === 'error'), edit.plan, 2) });
  };

  const addOpening = (at: Point): void => {
    const { plan } = home.getState(), door = app.getState().tool === 'door';
    const spot = [1, 0.75, 0.5].map(k => wallSpot(plan, at, Math.round((door ? DOOR_WIDTH : WINDOW_WIDTH) * k), { outside: !door, reach: 80 })).find(s => s);
    if (!spot) { say({ title: words().refused, lines: [door ? words().doorHint : words().windowHint] }); return; }
    take(door ? addDoor(plan, spot) : addWindow(plan, spot), id => (door ? `${id}.leaf` : `${id}.glass`));
  };

  // --- walking -----------------------------------------------------------------------------------------------------

  const locked = () => document.pointerLockElement === canvas;
  const turned = (e: MouseEvent): void => { if (locked()) { studio.player.look(e.movementX, e.movementY); studio.wake(); } };

  const walkDown = (e: PointerEvent): void => {
    canvas.setPointerCapture(e.pointerId);
    const box = canvas.getBoundingClientRect(), left = e.clientX < box.left + box.width / 2, stick = e.pointerType !== 'mouse' && left && ![...touches.values()].some(t => t.stick);
    touches.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, at: performance.now(), stick });
  };
  const walkMove = (e: PointerEvent): void => {
    const t = touches.get(e.pointerId);
    if (!t || locked()) return;
    if (t.stick) {
      const dx = e.clientX - t.x0, dy = e.clientY - t.y0, k = Math.max(1, Math.hypot(dx, dy) / STICK), box = canvas.getBoundingClientRect();
      studio.player.push(dx / k / STICK, -dy / k / STICK);
      showStick({ x: t.x0 - box.left, y: t.y0 - box.top, dx: dx / k, dy: dy / k });
    } else studio.player.look((e.clientX - t.x) * (e.pointerType === 'mouse' ? -1.6 : -2.2), (e.clientY - t.y) * (e.pointerType === 'mouse' ? -1.6 : -2.2));
    t.x = e.clientX; t.y = e.clientY;
    studio.wake();
  };
  const walkUp = (e: PointerEvent): void => {
    const t = touches.get(e.pointerId);
    touches.delete(e.pointerId);
    if (!t) return;
    if (t.stick) { studio.player.push(0, 0); showStick(null); studio.wake(); }
    if (Math.hypot(e.clientX - t.x0, e.clientY - t.y0) > STILL * 2 || performance.now() - t.at > 400) return;
    const used = useIt(locked() ? studio.lookTarget(3) : studio.pick(e.clientX, e.clientY, 4));
    if (!used && e.pointerType === 'mouse' && !locked()) canvas.requestPointerLock?.()?.catch?.(() => undefined);
  };

  // --- events ------------------------------------------------------------------------------------------------------

  const onDown = (e: PointerEvent): void => {
    canvas.focus({ preventScroll: true });
    if (app.getState().welcome) set({ welcome: false });
    const { mode, tool, placing } = app.getState();
    if (mode === 'walk') { walkDown(e); return; }
    if (!e.isPrimary || e.button !== 0) { drag?.end?.(); drag = null; down = null; return; }
    const target = studio.pick(e.clientX, e.clientY)?.target ?? null;
    down = { x: e.clientX, y: e.clientY, id: e.pointerId, target, moved: false };
    if (placing) { ghost(e); return; }
    const at = drawing() ? planPoint(e) : null, { selection } = home.getState();
    if (at) {
      if (tool === 'room') drag = drawRoom(cm(snapRect(home.getState().plan, [at[0], at[1], at[0], at[1]]).map(v => v / 100)));
      else if (!tool) {
        const picked = pickPlan(home.getState().plan, at, (e.pointerType === 'mouse' ? 700 : 1600) / studio.planScale);
        if (!picked) down.target = null;
        else {
          const s = surfaceOf(picked);
          down.target = s;
          // a finger moves only what was selected before, so that looking around never changes the plan
          if (e.pointerType === 'mouse' || (selection?.kind === 'surface' && selection.id === s.id)) drag = dragPlan(picked, at);
        }
      }
    } else if (target?.kind === 'furniture' && (e.pointerType === 'mouse' || (selection?.kind === 'furniture' && selection.id === target.id))) drag = dragFurniture(target.id, e);
    if (drag) { studio.holdCamera(true); canvas.setPointerCapture(e.pointerId); }
  };
  const onMove = (e: PointerEvent): void => {
    if (app.getState().mode === 'walk') { walkMove(e); return; }
    if (app.getState().placing && (e.pointerType === 'mouse' || down)) { ghost(e); return; }
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > STILL) down.moved = true;
    if (down?.moved && drag) { if (down.target && !app.getState().tool) home.getState().select(down.target); drag.move(e); return; }
    if (!down && e.pointerType === 'mouse') {
      const target = studio.pick(e.clientX, e.clientY)?.target ?? null, at = drawing() ? planPoint(e) : null, picked = at && pickPlan(home.getState().plan, at, 700 / studio.planScale);
      studio.setHover(at ? (picked ? surfaceOf(picked) : null) : target);
      canvas.style.cursor = app.getState().tool ? 'crosshair' : at ? (picked?.kind === 'wall' ? 'move' : picked ? 'pointer' : 'grab') : target ? 'pointer' : 'grab';
    }
  };
  const onUp = (e: PointerEvent): void => {
    if (app.getState().mode === 'walk') { walkUp(e); return; }
    const was = down, act = drag, { placing, tool } = app.getState();
    down = null; drag = null;
    studio.holdCamera(false);
    if (!was || was.id !== e.pointerId) return;
    if (placing) {
      const still = Math.hypot(e.clientX - was.x, e.clientY - was.y) <= STILL;
      const at = still || e.pointerType !== 'mouse' ? ghost(e) : null;
      if (at) { const { id: _, ...item } = at; home.getState().addFurniture(item); if (!e.shiftKey) set({ placing: null }); }
      return;
    }
    if (was.moved) { act?.end?.(); return; }
    act?.end?.();
    if (tool === 'door' || tool === 'window') { const at = planPoint(e); if (at) addOpening(at); return; }
    if (!tool) home.getState().select(was.target);
  };
  const onCancel = (e: PointerEvent): void => { if (app.getState().mode === 'walk') { walkUp(e); return; } down = null; drag = null; studio.holdCamera(false); set({ sketch: null }); };
  const onLeave = (): void => { studio.setHover(null); if (app.getState().placing && !down) studio.setGhost(null); };
  const onDouble = (e: MouseEvent): void => { if (app.getState().mode !== 'walk') useIt(studio.pick(e.clientX, e.clientY)); };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('dblclick', onDouble);
  document.addEventListener('mousemove', turned);
  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onCancel);
    canvas.removeEventListener('pointerleave', onLeave);
    canvas.removeEventListener('dblclick', onDouble);
    document.removeEventListener('mousemove', turned);
  };
}

/** Opens or closes a door, or switches a lamp. False when it is neither. */
export function useIt(hit: Hit | null): boolean {
  const s = home.getState();
  if (hit?.target.kind === 'surface') { const door = s.home.doorsById.get(hit.target.id.split('.')[0]); if (!door || door.kind === 'open') return false; s.toggleDoor(door.id); return true; }
  const id = hit?.target.id, item = s.design.furniture.find(f => f.id === id);
  if (!item || !isLamp(item)) return false;
  s.toggleLamp(item.id);
  return true;
}
