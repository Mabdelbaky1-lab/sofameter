// Invented homes for the tests of the link. Not part of the app.
import { readHome, type HomeFile } from '../design/file.ts';
import { DESIGN_LIMITS, type Design } from '../design/types.ts';
import { CATALOG, partsOf, type CatalogItem } from '../furniture/catalog.ts';
import { surfacesOf } from '../geometry/surfaces.ts';
import { MATERIALS as LIBRARY } from '../materials/library.ts';
import { checkPlan } from '../plan/check.ts';
import { homeOf } from '../plan/derive.ts';
import { planFields } from '../plan/format.ts';
import { outlineBounds } from '../plan/outline.ts';
import { dice as rollOf, randomHome as randomPlan } from '../plan/testing.ts';
import type { Plan, PlanCheck, PlanRoom, PlanWindow, Point } from '../plan/types.ts';
import type { LinkFile, LinkItem, LinkLight, LinkPaint } from './home.ts';
import { DOORS, FIXTURES, ITEMS, MATERIALS, PARTS, PATTERNS, SIDES, TIMES, USES } from './lists.ts';

/** The same luck in every run. */
export function dice(seed: number) {
  const whole = rollOf(seed), yes = (chance = 0.5): boolean => whole(1, 100) <= chance * 100;
  return {
    whole, yes,
    one: <T>(list: readonly T[]): T => list[whole(0, list.length - 1)],
    many: <T>(most: number, make: (n: number) => T): T[] => Array.from({ length: whole(0, most) }, (_, i) => make(i + 1)),
    /** Some of these fields. */
    some: <T extends object>(fields: T, chance = 0.3): Partial<T> => Object.fromEntries(Object.entries(fields).filter(() => yes(chance))) as Partial<T>,
  };
}
type Dice = ReturnType<typeof dice>;

const WORDS = ['Our new home', 'غرفة الجلوس', 'Room 2', 'مجلس الرجال', 'Zoë’s room', '🛋 corner', 'x'];
const colour = (d: Dice): string => `#${d.whole(0, 0xffffff).toString(16).padStart(6, '0')}`;

function randomPaint(d: Dice, material: string): LinkPaint {
  if (d.yes()) return material;
  return {
    material, color: colour(d), ...d.some({
      roughness: d.whole(0, 100) / 100, metalness: d.whole(0, 100) / 100, relief: d.whole(0, 300) / 100, opacity: d.whole(5, 100) / 100, size: d.whole(200, 40_000) / 100,
      turn: d.whole(-360, 360), joint: d.whole(0, 500) / 100, jointColor: colour(d), pattern: d.one(PATTERNS),
    }),
  };
}

function randomLight(d: Dice): LinkLight {
  const time = d.one(TIMES);
  if (d.yes(0.7)) return time;
  return {
    time, exposure: d.whole(200, 3000) / 1000, sunFrom: d.whole(0, 360_000) / 1000, sunHeight: d.whole(0, 90), sun: d.whole(0, 80) / 10, sky: d.whole(0, 40) / 10,
    lamps: d.yes(), lampLevel: d.whole(0, 30) / 10,
  };
}

const randomLamp = (d: Dice): LinkItem['lamp'] => d.yes() && { on: d.yes(), power: d.whole(0, 5000) / 1000, kelvin: d.whole(1500, 9000) };

// ---------- homes that nobody could build ----------

/** A home that uses every field somewhere. It does not have to make sense: only the format is tested with it. */
export function randomHome(seed: number): LinkFile {
  const d = dice(seed), point = (): Point => [d.whole(-3000, 3000), d.whole(-3000, 3000)];
  const line = (): { from: Point; to: Point } => {
    const [x, y] = point(), way = d.whole(40, 600) * (d.yes() ? 1 : -1);
    return { from: [x, y], to: d.yes() ? [x + way, y] : [x, y + way] };
  };
  const rooms = [1, ...d.many(12, n => n + 1)].map(n => {
    const corners = randomOutline(d, point()), typed = corners.map((_, i) => i).filter(() => d.yes(0.3));
    return { id: `r${n}`, use: d.one(USES), corners, ...d.some({ name: d.one(WORDS), ceiling: d.whole(200, 600) }), ...(typed.length && { typed }) };
  });
  const doors = d.many(12, n => {
    const kind = d.one(DOORS), swing = kind === 'swing' && { hinge: d.one(['from', 'to']), opens: d.one(SIDES) };
    return { id: `d${n}`, kind, ...line(), height: d.whole(180, 400), ...swing, ...d.some({ clearWidth: d.whole(40, 200) }) };
  });
  const windows = d.many(12, n => ({ id: `w${n}`, ...line(), sill: d.whole(0, 200), top: d.whole(210, 400) }));
  const fixtures = d.many(6, n => ({ id: `f${n}`, kind: d.one(FIXTURES), corner: point(), size: [d.whole(20, 400), d.whole(20, 400)], back: d.one(SIDES) }));
  const checks = d.many(3, n => ({ id: `c${n}`, from: point(), to: point(), cm: d.whole(100, 3000) }));

  const owners = ['building', ...[rooms, doors, windows, fixtures].flatMap(all => all.map(({ id }) => id))];
  // the third wall to the same side has no place in the lists, and something new has none either: both are written out
  const paint = Object.fromEntries(d.many(40, () => [`${d.one(owners)}.${d.yes(0.95) ? d.one(PARTS) : 'wall.north-3'}`, randomPaint(d, d.one(MATERIALS))]));
  const furniture = d.many(60, (): LinkItem => ({
    item: d.yes(0.95) ? d.one(ITEMS) : 'something-new', at: point(), ...d.some({
      turn: d.whole(1, 359), up: d.whole(0, 300), size: [d.whole(1, 1200), d.whole(1, 300), d.whole(1, 1200)], name: d.one(WORDS), locked: true,
      paint: { [d.one(PARTS)]: randomPaint(d, d.one(MATERIALS)) }, lamp: randomLamp(d),
    }),
  }));
  const openDoors = doors.filter(() => d.yes(0.3)).map(({ id }) => id);
  return {
    format: 'home-plan', version: 1, unit: 'cm', name: d.yes() ? d.one(WORDS) : '', ceiling: d.whole(200, 600), walls: { outer: d.whole(5, 60), inner: d.whole(5, 60) },
    rooms, doors, windows, fixtures, ...(checks.length && { checks }), ...d.some({ start: { at: point(), look: d.whole(0, 359) } }),
    designs: [{ ...d.some({ name: d.one(WORDS) }), light: randomLight(d), ...(openDoors.length && { openDoors }), ...(Object.keys(paint).length && { paint }), furniture }],
  };
}

/** A box, an L, or a box whose first side runs along y. */
function randomOutline(d: Dice, [x, y]: Point): Point[] {
  const w = d.whole(100, 900), h = d.whole(100, 900), a = d.whole(20, w - 20), b = d.whole(20, h - 20);
  return d.one<Point[]>([
    [[x, y], [x + w, y], [x + w, y + h], [x, y + h]],
    [[x, y], [x + w, y], [x + w, y + b], [x + a, y + b], [x + a, y + h], [x, y + h]],
    [[x, y], [x, y + h], [x - w, y + h], [x - w, y]],
  ]);
}

// ---------- homes that the page opens ----------

/**
 * A home that the page opens without a word, with a bit of everything. Five homes in a row together hold every piece
 * of furniture and every material that the page has.
 */
export function inventedHome(seed: number): HomeFile {
  const d = dice(seed), share = <T>(all: readonly T[]): T[] => all.filter((_, i) => i % 5 === seed % 5), plan = inventedPlan(d, seed);
  const materials = share(LIBRARY.map(({ id }) => id).filter(id => id !== 'custom-image'));
  let used = 0;
  const painted = (parts: string[], chance: number) => Object.fromEntries(parts.filter(() => d.yes(chance)).map(part => [part, randomPaint(d, materials[used++ % materials.length])]));
  const item = (def: CatalogItem): LinkItem => ({
    item: def.id, at: somewhereIn(d, d.one(plan.rooms)), paint: painted(partsOf(def), 0.7), ...d.some({
      turn: d.whole(1, 359), ...(def.stand !== 'ceiling' && { up: d.whole(...DESIGN_LIMITS.up) }), size: [d.whole(1, 300), d.whole(1, 300), d.whole(1, 300)],
      name: d.one(WORDS), locked: true, ...(def.light && { lamp: randomLamp(d) }),
    }),
  });
  const surfaces = [...surfacesOf(homeOf(plan)).values()].filter(surface => surface.editable).map(({ id }) => id);
  const design = {
    ...d.some({ name: d.one(WORDS) }), light: randomLight(d), openDoors: plan.doors.filter(({ kind }) => kind !== 'open' && d.yes()).map(({ id }) => id),
    paint: painted(surfaces, 0.5), furniture: [...share(CATALOG), ...d.many(20, () => d.one(CATALOG))].map(item),
  };
  const { file, issues } = readHome({ ...planFields(plan), designs: [design] });
  if (!file || issues.length) throw new Error(`the invented home ${seed} is not fit to live in: ${JSON.stringify(issues)}`);
  return file;
}

const somewhereIn = (d: Dice, { corners }: PlanRoom): Point => { const [x0, y0, x1, y1] = outlineBounds(corners); return [d.whole(x0, x1), d.whole(y0, y1)]; };

/** The random plan of the plan's own tests, and then one change after the other, as long as nobody complains about it. */
function inventedPlan(d: Dice, seed: number): Plan {
  let next = seed * 100, plan = randomPlan(next);
  while (checkPlan(plan).length) plan = randomPlan(++next);
  const attempt = (change: Partial<Plan>) => { const changed = { ...plan, ...change }; if (!checkPlan(changed).length) plan = changed; };
  const change = <K extends 'rooms' | 'doors' | 'windows'>(list: K, i: number, more: Partial<Plan[K][number]>) =>
    attempt({ [list]: plan[list].map((one, n) => (n === i ? { ...one, ...more } : one)) });

  plan.rooms.forEach((_, i) => {
    change('rooms', i, { use: d.one(USES) });
    for (let n = d.whole(0, 3); n; n--) change('rooms', i, { corners: withNick(d, plan.rooms[i].corners) });
    const all = plan.rooms[i].corners, first = d.whole(0, 3), corners = [...all.slice(first), ...all.slice(0, first)];
    change('rooms', i, { corners, typed: corners.map((_, k) => k).filter(() => d.yes()), ...d.some({ name: d.one(WORDS), ceiling: d.whole(240, 400) }) });
    const [x0, y0, , y1] = outlineBounds(corners), y = d.whole(y0 + 10, Math.max(y0 + 10, y1 - 100));
    const window: PlanWindow = { id: `w${plan.windows.length + 1}`, from: [x0, y], to: [x0, y + 80], sill: 90, top: 210 };
    attempt({ windows: [...plan.windows, window] });
  });
  plan.doors.forEach(({ from, to }, i) => {
    const opens = d.one(from[1] === to[1] ? ['north', 'south'] as const : ['east', 'west'] as const);
    change('doors', i, { kind: d.one(DOORS), height: d.whole(190, 230), hinge: d.one(['from', 'to'] as const), opens, ...d.some({ clearWidth: d.whole(60, 85) }) });
    if (d.yes()) change('doors', i, { from: to, to: from });
  });
  plan.windows.forEach((_, i) => change('windows', i, { sill: d.whole(0, 120), top: d.whole(180, 235) }));
  for (let n = 0; n < 12; n++) {
    const id = `f${plan.fixtures.length + 1}`, kind = d.one(FIXTURES), size: Point = [d.whole(30, 100), d.whole(30, 100)];
    attempt({ fixtures: [...plan.fixtures, { id, kind, corner: somewhereIn(d, d.one(plan.rooms)), size, back: d.one(SIDES) }] });
  }
  const [left, top, right, bottom] = outlineBounds(plan.rooms.flatMap(({ corners }) => corners)), x = left + 20, y = d.whole(top + 20, bottom - 20);
  const checks = [{ id: 'c1', from: [left, y], to: [right, y], cm: right - left + d.whole(-2, 2) }, { id: 'c2', from: [x, bottom], to: [x, top], cm: bottom - top }];
  if (d.yes()) attempt({ checks: checks as PlanCheck[] });
  if (d.yes()) attempt({ start: { at: somewhereIn(d, plan.rooms[0]), look: d.whole(0, 359) } });
  return { ...plan, name: d.one(WORDS), ceiling: d.whole(240, 400) };
}

/** Cuts a piece out of an outline at one corner: a box becomes an L, and has two walls to the same side. */
function withNick(d: Dice, corners: readonly Point[]): Point[] {
  const at = d.whole(0, corners.length - 1), [x, y] = corners[at];
  const towards = ([toX, toY]: Point): Point => { const way = d.whole(30, 120); return [x + Math.sign(toX - x) * way, y + Math.sign(toY - y) * way]; };
  const before = towards(corners[(at + corners.length - 1) % corners.length]), after = towards(corners[(at + 1) % corners.length]);
  return [...corners.slice(0, at), before, [before[0] + after[0] - x, before[1] + after[1] - y], after, ...corners.slice(at + 1)];
}

// ---------- what a link leaves of a home ----------

/** The home as it has to come out of its link: one design, without notes, prices, own pictures and models, with the ids that a link gives. */
export function arrived({ plan, designs }: HomeFile, design = designs[0]): HomeFile {
  const ids = new Map([['building', 'building']]);
  const numbered = <T extends { id: string }>(all: readonly T[], letter: string): T[] =>
    all.map((one, i) => { const id = `${letter}${i + 1}`; ids.set(one.id, id); return { ...one, id }; });
  const { rooms, doors, windows, fixtures, checks = [] } = plan;
  const renamed = { rooms: numbered(rooms, 'r'), doors: numbered(doors, 'd'), windows: numbered(windows, 'w'), fixtures: numbered(fixtures, 'f'), checks: numbered(checks, 'c') };
  const without = (paint: Design['surfaces'] = {}) => Object.entries(paint).filter(([, { textureAssetId }]) => !textureAssetId);
  const renamedKey = (key: string): string => key.replace(/^[^.]+/, owner => ids.get(owner)!);
  const surfaces = Object.fromEntries(without(design.surfaces).map(([key, paint]) => [renamedKey(key), paint]));
  const furniture = design.furniture.map(item => ({ ...item, notes: undefined, price: undefined, modelId: undefined, materials: Object.fromEntries(without(item.materials)) }));
  const openDoors = doors.filter(({ id }) => design.openDoors.includes(id)).map(({ id }) => ids.get(id)!);
  return { plan: { ...plan, ...renamed }, designs: [{ ...design, surfaces, furniture, openDoors, currency: 'SAR' }], pictures: {} };
}
