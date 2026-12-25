// Ten homes as people in Riyadh have them: a hall with a corner, a majlis with its own entrance, a yard with a gate, a maid's room behind
// the kitchen, a corridor of sixteen metres. All sizes are invented. Here they are used from the first look to the link that is sent on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHomeStore, freshItem } from '../core/store.ts';
import { readHome, writeHome } from '../design/file.ts';
import { gapsOf, shownGaps } from '../design/gaps.ts';
import { clashes, placeNew } from '../design/place.ts';
import { catalogById } from '../furniture/catalog.ts';
import { linkOf, openLink } from '../link/home-link.ts';
import { checkPlan } from '../plan/check.ts';
import { addCheck, checkResult, giveRest, setCheck, snapCheck, typeWall } from '../plan/checks.ts';
import { homeOf } from '../plan/derive.ts';
import {
  addDoor, addFixture, addRoom, addWindow, moveFixture, moveOpening, moveRoom, moveWall, rectCorners, remove, reshapeRoom, setDoor, setHome, setRoom, setStart, setWindow, turnFixture, type Edit,
} from '../plan/edit.ts';
import { entryDoors, frontDoor } from '../plan/entry.ts';
import type { Home } from '../plan/home.ts';
import { explain } from '../plan/messages.ts';
import { edgesOf, oppositeSide, outlineBounds } from '../plan/outline.ts';
import { pickPlan, snapMove, snapRect, snapWall, wallSpot } from '../plan/snap.ts';
import { dice, homeText, realHomes } from '../plan/testing.ts';
import { freeSize, openingFor, typedSizes, typeSize, widenDoor } from '../plan/typed.ts';
import { DOOR_KINDS, FIXTURE_KINDS, type Plan, type PlanDoor, type Point, type RoomUse } from '../plan/types.ts';
import { LANGS, describe } from '../plan/words.ts';

/** What a long size says, in one line. */
function told(plan: Plan, id: string): string {
  const { state, off, order, parts, give } = checkResult(plan, id)!, first = parts[order[0]];
  const measure = !first ? '' : `, measure ${first.kind === 'room' ? first.room : 'the walls'}${give ? (order[0] === give.part ? ' or give it the rest' : ', the rest can go elsewhere') : ''}`;
  return `${id} ${state}${off ? ` ${Math.abs(off)}` : ''}${measure}`;
}

/** The doors that lead outside, the one that is called the front door, and what the long sizes say. */
const KNOWN: Record<string, [entries: string, front: string, ...told: string[]]> = {
  'hall-with-corner': ['front', 'front', 'wall-to-wall near 3'],
  'majlis-own-entrance': ['men-door, front', 'men-door', 'whole-front short 9, measure guest-bath or give it the rest', 'depth same'],
  'yard-and-gate': ['small-gate (gate), car-gate (gate)', 'front', 'depth short 12, measure yard or give it the rest', 'yard-wall same'],
  'maids-room': ['front, back-door', 'front', 'window-side near 4'],
  'long-corridor': ['front', 'front', 'window-side long 9, measure the walls', 'depth same'],
  'light-shaft': ['front', 'front', 'over-the-shaft long 8, measure bathroom or give it the rest', 'down-the-shaft near 2'],
  'roof-annex': ['front, stairs-to-roof, majlis-to-roof', 'front', 'width same'],
  'mud-house': ['front, bedroom-west-door, majlis-door, entrance-to-courtyard, kitchen-door, bedroom-east-door, storage-door, bathroom-door', 'front', 'through-the-courtyard short 9, measure the walls'],
  'villa-two-entrances': ['men-door, family-door, service-door, terrace-door', 'men-door', 'street-side near 4', 'depth long 14, measure family-hall'],
  'open-kitchen': ['front, balcony-door', 'front', 'living-to-kitchen short 6, measure living or give it the rest'],
};
const TEN = realHomes().filter(([name]) => name in KNOWN);

test('ten homes from Riyadh open without a word and are saved letter for letter as they were', () => {
  assert.equal(TEN.length, 10);
  for (const [name] of TEN) {
    const text = homeText(name), { file, issues } = readHome(text);
    assert.deepEqual([issues, checkPlan(file!.plan)], [[], []], name);
    assert.equal(writeHome(file!), text, name);
  }
});

test('the page knows where people come in, and where the missing centimetres are', () => {
  const found = TEN.map(([name, plan]) => {
    const entries = entryDoors(plan).map(e => (e.kind === 'gate' ? `${e.id} (gate)` : e.id)).join(', ');
    return [name, [entries, frontDoor(plan), ...(plan.checks ?? []).map(c => told(plan, c.id))]];
  });
  assert.deepEqual(Object.fromEntries(found), KNOWN);
});

/** What somebody puts into a room. */
const FURNITURE: Partial<Record<RoomUse, string[]>> = {
  entrance: ['shoe-cabinet', 'coat-rack', 'ceiling-light'], hall: ['chest', 'art-frame'],
  living: ['sofa-3', 'tv-unit', 'coffee-table', 'rug', 'armchair', 'curtain', 'floor-lamp'], guest: ['majlis', 'majlis', 'majlis', 'rug', 'side-table', 'pendant'],
  dining: ['dining-table', 'dining-chair', 'dining-chair', 'sideboard'], kitchen: ['fridge', 'cooker', 'base-cabinet', 'wall-cabinet'],
  bedroom: ['bed-double', 'nightstand', 'wardrobe-2', 'curtain'], kids: ['bed-single', 'bed-single', 'desk', 'office-chair'], bathroom: ['mirror', 'towel-rail'],
  laundry: ['washing-machine'], storage: ['bookshelf'], study: ['desk', 'office-chair', 'bookshelf'], other: ['chest'],
  courtyard: ['outdoor-table', 'outdoor-chair', 'planter'], terrace: ['outdoor-table', 'outdoor-chair'], balcony: ['planter'],
};

/** Everything of FURNITURE that finds a free place, room by room. */
function moveIn(plan: Plan): { store: ReturnType<typeof createHomeStore>; without: string[] } {
  const store = createHomeStore({ plan, designs: [], pictures: {} }), now = store.getState, without: string[] = [];
  for (const room of plan.rooms) for (const id of FURNITURE[room.use] ?? []) {
    const { home, design } = now(), item = placeNew(freshItem(id)!, room.id, home, design.furniture);
    if (clashes(item, design.furniture, home).length) without.push(`${id} in ${room.id}`); else now().addFurniture(item);
  }
  return { store, without };
}

test('somebody moves in: what has room finds a free place, the gaps are measured, and the home is the same after saving and in a link', async () => {
  const without: Record<string, string[]> = {};
  for (const [name, plan] of TEN) {
    const moved = moveIn(plan), now = moved.store.getState, { home, design: { furniture } } = now();
    if (moved.without.length) without[name] = moved.without;
    assert.deepEqual([now().misfits, furniture.flatMap(f => clashes(f, furniture, home).map(c => `${f.catalogId}: ${c.kind} ${c.id}`))], [[], []], name);
    for (const f of furniture.filter(f => catalogById.get(f.catalogId)!.solid)) {
      const gaps = shownGaps(gapsOf(f, furniture, home), null);
      assert.ok(gaps.length > 0 && gaps.every(g => g.cm >= 0), `${name}: no gap beside ${f.catalogId} at ${f.position}`);
    }
    const file = now().homeFile(), text = writeHome(file), again = readHome(text);
    assert.deepEqual([again.issues, writeHome(again.file!)], [[], text], name);

    // the link numbers rooms and doors anew, so what people see is compared
    const sent = await openLink((await linkOf(file, file.designs[0].id, '')).url);
    assert.ok('file' in sent, name);
    const seen = (p: Plan) => { const h = homeOf(p); return [h.rooms.map(r => [r.names, r.polygon]), [...h.doors, ...h.windows, ...h.fixtures].map(o => o.names), (p.checks ?? []).map(c => checkResult(p, c.id)!.off)]; };
    assert.deepEqual([sent.issues, seen(sent.file.plan)], [[], seen(plan)], name);
    assert.deepEqual(sent.file.designs[0].furniture.map(f => [f.catalogId, f.position, f.rotationY]), furniture.map(f => [f.catalogId, f.position, f.rotationY]), name);
  }
  // a double bed fills the maid's room of 230 by 240 cm: beside its door there is no place left for a wardrobe, and the page says so
  assert.deepEqual(without, { 'maids-room': ['wardrobe-2 in maid'] });
});

test('a room is measured after the furniture came in: it goes along with its walls, and nothing ends in a wall', () => {
  let typed = 0;
  for (const [name, plan] of TEN) {
    const { store } = moveIn(plan), now = store.getState, before = writeHome(now().homeFile());
    for (const room of plan.rooms) for (const { index, length } of edgesOf(room.corners)) {
      const { ok, misfits } = now().editPlan(typeSize(now().plan, room.id, index, length + 7)), where = `${name}, ${room.id}, side ${index}`;
      if (!ok || writeHome(now().homeFile()) === before) continue;
      typed++;
      const { home, design: { furniture } } = now();
      assert.deepEqual([misfits, furniture.flatMap(f => clashes(f, furniture, home).filter(c => c.kind === 'wall' || c.kind === 'outside').map(() => f.catalogId))], [[], []], where);
      now().undo();
      assert.equal(writeHome(now().homeFile()), before, where);
    }
  }
  assert.ok(typed > 250, `${typed} sizes could be typed`);
});

/** Everything that a hand can do to a plan, once for each thing in it. `about` is the room that somebody wants to have in another shape. */
function* changes(plan: Plan): Generator<[what: string, edit: Edit | null, about?: string]> {
  const [x0, y0, x1, y1] = outlineBounds(plan.rooms.flatMap(r => r.corners)), centre: Point = [Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2)];
  yield ['another height and other walls', setHome(plan, { name: 'بيت العائلة', ceiling: 330, outer: 25, inner: 15 })];
  yield ['a new room on the right', addRoom(plan, { use: 'storage', corners: rectCorners(snapRect(plan, [x1 + 9, y0 + 4, x1 + 240, y0 + 300])) })];
  yield ['the walk starts in the middle', setStart(plan, { at: centre, look: 450 })];
  for (const r of plan.rooms) {
    const [a, b, c, d] = outlineBounds(r.corners);
    yield [`${r.id} with a name of its own`, setRoom(plan, r.id, { name: 'مجلس جدتي', use: 'guest', ceiling: 320 })];
    yield [`${r.id} moved`, moveRoom(plan, r.id, ...snapMove(plan, r.id, 40, -25))];
    yield [`${r.id} with a corner cut out`, reshapeRoom(plan, r.id, [a, b, a + 60, b + 60], 'cut'), r.id];
    yield [`${r.id} with a part added`, reshapeRoom(plan, r.id, [c, d - 100, c + 80, d], 'add'), r.id];
    yield [`without ${r.id}`, remove(plan, [r.id]), r.id];
    for (const { index } of edgesOf(r.corners)) {
      yield [`side ${index} of ${r.id} dragged`, moveWall(plan, r.id, index, snapWall(plan, r.id, index, 23))];
      yield [`side ${index} of ${r.id} dragged alone`, moveWall(plan, r.id, index, -17, true)];
      yield [`side ${index} of ${r.id} free again`, freeSize(plan, r.id, index), r.id];
    }
    const door = wallSpot(plan, [a, Math.round((b + d) / 2)], 90, { reach: 200 }), window = wallSpot(plan, [Math.round((a + c) / 2), b], 120, { reach: 200, outside: true });
    if (door) yield [`a new door beside ${r.id}`, addDoor(plan, door)];
    if (window) yield [`a new window beside ${r.id}`, addWindow(plan, window)];
  }
  for (const d of plan.doors) {
    for (const kind of DOOR_KINDS) yield [`${d.id} as ${kind}`, setDoor(plan, d.id, { kind })];
    yield [`${d.id} the other way round`, setDoor(plan, d.id, { hinge: d.hinge === 'from' ? 'to' : 'from', opens: oppositeSide[d.opens], height: 200, clearWidth: 60 })];
  }
  for (const w of plan.windows) for (const [sill, top] of [[0, 220], [180, 230], [90, 400]]) yield [`${w.id} from ${sill} to ${top}`, setWindow(plan, w.id, { sill, top })];
  for (const f of plan.fixtures) yield [`${f.id} turned`, turnFixture(plan, f.id)];
  for (const { id } of [...plan.doors, ...plan.windows, ...plan.fixtures, ...plan.checks!]) yield [`without ${id}`, remove(plan, [id])];
  for (const c of plan.checks!) {
    yield [`${c.id} measured again`, setCheck(plan, c.id, c.cm + 5)];
    yield [`the rest of ${c.id} given away`, giveRest(plan, c.id)];
    for (const [i, part] of checkResult(plan, c.id)!.parts.entries()) if (part.kind === 'wall') yield [`wall ${i} of ${c.id} typed`, typeWall(plan, c.id, i, 18)];
  }
  const tape = snapCheck(plan, [x0, centre[1]], [x1, centre[1]]);
  if (tape) yield ['a new long size', addCheck(plan, tape, Math.abs(tape.to[0] - tape.from[0]) + 4)];
}

/** A home as people see it. Without hinges a door swings to no side, and a passage has no leaf at all. */
const visible = ({ doorsById, ...home }: Home) =>
  ({ ...home, doors: home.doors.map(d => ({ ...d, swingTo: d.kind === 'swing' && d.swingTo, hinge: d.kind !== 'open' && d.hinge })) });

test('whatever somebody changes in a furnished home: typed sizes stay, the file says the same, a refusal has a reason, and one step back brings everything back', () => {
  const seen = { done: 0, refused: 0, misfits: 0 }, left: string[] = [];
  for (const [name, plan] of TEN) {
    const { store } = moveIn(plan), now = store.getState, before = now().design.furniture, typed = typedSizes(plan);
    const piece = (id: string) => now().design.furniture.find(f => f.id === id)!.catalogId;
    /** Pieces in a wall, in no room or on no wall that the page does not speak about. */
    const unsaid = () => { const { home, misfits, design: { furniture } } = now(); return furniture.filter(f => !misfits.includes(f.id) && clashes(f, furniture, home).some(c => c.kind === 'wall' || c.kind === 'outside')).map(f => piece(f.id)); };
    for (const [what, edit, about] of changes(plan)) {
      if (!edit || edit.plan === plan) continue;
      const steps = now().past.length, { ok, issues, misfits } = now().editPlan(edit), where = `${name}: ${what}`;
      for (const issue of issues) for (const lang of LANGS) assert.match(explain(issue, edit.plan, lang), /^(?!.*(undefined|null|NaN|\[object)).{15,}[.?؟]$/s, where);
      assert.equal(ok, !issues.some(i => i.level === 'error'), where);
      assert.equal(now().past.length, steps + Number(ok), where);
      if (!ok) { seen.refused++; assert.equal(now().plan, plan, where); continue; }
      seen.done++;
      const saved = readHome(writeHome({ plan: now().plan, designs: [], pictures: {} })).file!.plan;
      assert.deepEqual(visible(homeOf(saved)), visible(now().home), `${where}, saved and opened again`);
      const after = typedSizes(now().plan);
      assert.deepEqual(typed.filter(t => t.room !== about && !after.some(a => a.room === t.room && a.side === t.side && a.cm === t.cm)), [], where);
      assert.deepEqual([unsaid(), misfits], [[], now().misfits], where);
      if (misfits.length) {
        seen.misfits += misfits.length;
        left.push(...now().bringInside().map(id => `${where}, ${piece(id)}`));
        assert.deepEqual(unsaid(), [], `${where}, brought inside`);
        if (now().past.length > steps + 1) now().undo();
      }
      now().undo();
      assert.deepEqual([now().past.length, now().plan === plan, now().design.furniture], [steps, true, before], where);
    }
  }
  // this wall is shorter now than the curtain that hung on it
  assert.deepEqual(left, ['open-kitchen: living with a corner cut out, curtain']);
  assert.ok(seen.done > 2000 && seen.refused > 150 && seen.misfits > 300, JSON.stringify(seen));
});

type Opening = Pick<PlanDoor, 'from' | 'to'>;
const middle = ({ from, to }: Opening): Point => [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
const width = ({ from, to }: Opening): number => Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]);

test('every door and window has a name of its own, can be picked, moved and widened, and the plan stays sound', () => {
  const roll = dice(10), seen = { moved: 0, widened: 0, full: 0 };
  for (const [name, plan] of TEN) {
    const errors = (edit: Edit) => checkPlan(edit.plan).filter(i => i.level === 'error').map(i => i.code);
    for (const lang of LANGS) {
      const said = [...plan.rooms, ...plan.doors, ...plan.windows, ...plan.fixtures].map(o => describe(plan, o.id, lang));
      assert.deepEqual(said.filter((text, i) => said.indexOf(text) !== i), [], name);
    }
    for (const list of [plan.doors, plan.windows]) for (const o of list) {
      const kind = list === plan.doors ? 'door' as const : 'window' as const, where = `${name}, ${o.id}`;
      assert.deepEqual(pickPlan(plan, middle(o)), { kind, id: o.id }, where);
      for (let i = 0; i < 6; i++) {
        const [x0, y0, x1, y1] = outlineBounds(plan.rooms.flatMap(r => r.corners)), at: Point = [roll(x0, x1), roll(y0, y1)];
        const spot = wallSpot(plan, at, width(o), { outside: kind === 'window', moving: o.id });
        if (!spot) continue;
        const edit = moveOpening(plan, o.id, spot);
        assert.deepEqual([errors(edit), pickPlan(edit.plan, middle(spot))], [[], { kind, id: o.id }], `${where} to ${at}`);
        seen.moved++;
      }
    }
    for (const d of plan.doors) for (const more of [5, 15, 30, 80]) {
      // as wide as the opening is now with this kind of leaf, and a little more
      const now = d.kind === 'open' ? width(d) : d.kind === 'slide' ? width(d) / 2 - 20 : width(d) - (width(d) < 120 ? 12 : 16), clear = Math.round(now) + more;
      const edit = widenDoor(plan, d.id, clear), where = `${name}, ${d.id}, ${clear} cm clear`;
      if (!edit) { seen.full++; continue; }
      const wide = edit.plan.doors.find(o => o.id === d.id)!;
      assert.deepEqual([errors(edit), wide.clearWidth, width(wide)], [[], clear, openingFor(d.kind, clear)], where);
      // the opening grows around its old place, and nothing else changes
      const [lo, hi] = [wide, d].map(o => [Math.min(o.from[0], o.to[0]) + Math.min(o.from[1], o.to[1]), Math.max(o.from[0], o.to[0]) + Math.max(o.from[1], o.to[1])]);
      assert.ok(lo[0] <= hi[0] && lo[1] >= hi[1], where);
      assert.deepEqual({ ...edit.plan, doors: edit.plan.doors.filter(o => o !== wide) }, { ...plan, doors: plan.doors.filter(o => o !== d) }, where);
      seen.widened++;
    }
  }
  assert.ok(seen.moved > 200 && seen.widened > 100 && seen.full > 20, JSON.stringify(seen));
});

test('a basin, a shower or a toilet stands against a wall of every bathroom and can be turned all the way round', () => {
  for (const [name, plan] of TEN) for (const r of plan.rooms) if (r.use === 'bathroom') for (const kind of FIXTURE_KINDS) {
    const [x0, y0, x1, y1] = outlineBounds(r.corners), at: Point = [Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2)], where = `${name}, ${kind} in ${r.id}`;
    const { plan: next, id } = addFixture(plan, kind, at), there = (p: Plan) => p.fixtures.find(f => f.id === id)!;
    assert.equal(homeOf(next).fixtures.find(f => f.id === id)!.room, r.id, where);
    const near = moveFixture(next, id!, [x0 + 1, at[1]]).plan;
    assert.deepEqual([there(near).back, there(near).corner[0]], ['west', x0], where);
    const round = [1, 2, 3, 4].reduce(p => turnFixture(p, id!).plan, near);
    assert.deepEqual([there(round).back, there(round).size], [there(near).back, there(near).size], where);
  }
});
