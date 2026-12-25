import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromHash, toHash } from './index.ts';
import type { LinkFile, LinkPaint } from './home.ts';
import { DOORS, FIXTURES, ITEMS, MATERIALS, PARTS, PATTERNS, SIDES, TIMES, USES } from './lists.ts';

/** The same random numbers in every run. */
function dice(seed: number) {
  let a = seed;
  const next = () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const whole = (min: number, max: number) => min + Math.floor(next() * (max - min + 1)), yes = (chance = 0.5) => next() < chance;
  return { whole, yes, one: <T>(list: readonly T[]) => list[whole(0, list.length - 1)] };
}
const WORDS = ['Our new home', 'غرفة الجلوس', 'Room 2', 'مجلس الرجال', 'Zoë’s room', '🛋 corner', 'x'];

function randomPaint(d: ReturnType<typeof dice>): LinkPaint {
  const material = d.one(MATERIALS), hex = () => `#${d.whole(0, 0xffffff).toString(16).padStart(6, '0')}`;
  if (d.yes()) return material;
  const p: Exclude<LinkPaint, string> = { material, color: hex() };
  if (d.yes(0.2)) p.roughness = d.whole(0, 100) / 100;
  if (d.yes(0.2)) p.metalness = d.whole(0, 100) / 100;
  if (d.yes(0.2)) p.relief = d.whole(0, 300) / 100;
  if (d.yes(0.2)) p.opacity = d.whole(5, 100) / 100;
  if (d.yes(0.2)) p.size = d.whole(200, 40000) / 100;
  if (d.yes(0.2)) p.turn = d.whole(-360, 360);
  if (d.yes(0.2)) p.joint = d.whole(0, 500) / 100;
  if (d.yes(0.2)) p.jointColor = hex();
  if (d.yes(0.2)) p.pattern = d.one(PATTERNS);
  return p;
}

/** A home that uses every field somewhere. It does not have to be buildable: only the link is tested here. */
function randomHome(seed: number): LinkFile {
  const d = dice(seed), point = (): [number, number] => [d.whole(-3000, 3000), d.whole(-3000, 3000)], ids = { r: 0, d: 0, w: 0, f: 0, c: 0 };
  const line = () => { const from = point(), way = d.whole(40, 600) * (d.yes() ? 1 : -1); return { from, to: (d.yes() ? [from[0] + way, from[1]] : [from[0], from[1] + way]) as [number, number] }; };
  const many = <T>(most: number, make: () => T): T[] => Array.from({ length: d.whole(0, most) }, make);
  const rooms = [0, ...many(12, () => 0)].map(() => {
    const [x, y] = point(), w = d.whole(100, 900), h = d.whole(100, 900), a = d.whole(20, w - 20), b = d.whole(20, h - 20);
    const shapes: [number, number][][] = [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]], [[x, y], [x + w, y], [x + w, y + b], [x + a, y + b], [x + a, y + h], [x, y + h]], [[x, y], [x, y + h], [x - w, y + h], [x - w, y]]];
    const corners = d.one(shapes), typed = corners.map((_, i) => i).filter(() => d.yes(0.3));
    return { id: `r${++ids.r}`, use: d.one(USES), ...(d.yes(0.3) && { name: d.one(WORDS) }), corners, ...(d.yes(0.2) && { ceiling: d.whole(200, 600) }), ...(typed.length && { typed }) };
  });
  const doors = many(12, () => { const kind = d.one(DOORS), l = line(), y = l.from[0] === l.to[0]; return { id: `d${++ids.d}`, kind, ...l, height: d.whole(180, 400), ...(kind === 'swing' && { hinge: d.one(['from', 'to']), opens: d.one(y ? ['east', 'west'] : ['north', 'south']) }), ...(d.yes(0.3) && { clearWidth: d.whole(40, 200) }) }; });
  const windows = many(12, () => ({ id: `w${++ids.w}`, ...line(), sill: d.whole(0, 200), top: d.whole(210, 400) }));
  const fixtures = many(6, () => ({ id: `f${++ids.f}`, kind: d.one(FIXTURES), corner: point(), size: [d.whole(20, 400), d.whole(20, 400)], back: d.one(SIDES) }));
  const checks = many(3, () => ({ id: `c${++ids.c}`, from: point(), to: point(), cm: d.whole(100, 3000) }));
  const owners = ['building', ...rooms, ...doors, ...windows, ...fixtures].map(o => (typeof o === 'string' ? o : o.id));
  const paint = Object.fromEntries(many(40, () => [`${d.one(owners)}.${d.yes(0.95) ? d.one(PARTS) : 'wall.north-7'}`, randomPaint(d)]));
  const furniture = many(60, () => ({
    item: d.yes(0.98) ? d.one(ITEMS) : 'something-new', at: point(), ...(d.yes() && { turn: d.whole(1, 359) }), ...(d.yes(0.1) && { up: d.whole(0, 300) }), ...(d.yes(0.4) && { size: [d.whole(1, 1200), d.whole(1, 300), d.whole(1, 1200)] }),
    ...(d.yes(0.1) && { name: d.one(WORDS) }), ...(d.yes(0.1) && { locked: true }), ...(d.yes(0.2) && { paint: { [d.one(PARTS)]: randomPaint(d) } }), ...(d.yes(0.1) && { lamp: d.yes() ? false as const : { on: d.yes(), power: d.whole(0, 5000) / 1000, kelvin: d.whole(1500, 9000) } }),
  }));
  const openDoors = doors.filter(() => d.yes(0.3)).map(o => o.id), time = d.one(TIMES);
  const light = d.yes(0.8) ? time : { time, exposure: d.whole(200, 3000) / 1000, sunFrom: d.whole(0, 360000) / 1000, sunHeight: d.whole(0, 90), sun: d.whole(0, 80) / 10, sky: d.whole(0, 40) / 10, lamps: d.yes(), lampLevel: d.whole(0, 30) / 10 };
  return {
    format: 'home-plan', version: 1, unit: 'cm', name: d.yes() ? d.one(WORDS) : '', ceiling: d.whole(200, 600), walls: { outer: d.whole(5, 60), inner: d.whole(5, 60) }, rooms, doors, windows, fixtures,
    ...(checks.length && { checks }), ...(d.yes(0.3) && { start: { at: point(), look: d.whole(0, 359) } }),
    designs: [{ ...(d.yes(0.2) && { name: d.one(WORDS) }), light, ...(openDoors.length && { openDoors }), ...(Object.keys(paint).length && { paint }), furniture }],
  };
}

test('1,000 random homes come out of their link as they went in', async () => {
  for (let seed = 1; seed <= 1000; seed++) {
    const home = randomHome(seed), hash = await toHash(home), back = await fromHash(hash);
    assert.match(hash, /^#h1[A-Za-z0-9]+$/);
    assert.deepEqual(back, { file: home }, `seed ${seed}`);
  }
});

test('notes, prices, own pictures, own models and other designs stay behind', async () => {
  const home = randomHome(3), [design] = home.designs!;
  const more: LinkFile = { ...home, designs: [{ ...design, currency: 'EUR', paint: { ...design.paint, 'building.outside': { material: 'custom-image', picture: 'p-1' } }, furniture: [...design.furniture!, { item: 'own-model', at: [5, 6], size: [80, 90, 100], name: 'My chair', price: 20, notes: 'secret', model: 'p-2' }] }, { name: 'second', furniture: [] }], pictures: { 'p-1': 'data:', 'p-2': 'data:' } };
  const { 'building.outside': _, ...paint } = design.paint ?? {};
  assert.deepEqual(await fromHash(await toHash(more)), { file: { ...home, designs: [{ ...design, paint, furniture: [...design.furniture!, { item: 'own-model', at: [5, 6], size: [80, 90, 100], name: 'My chair' }] }] } });
});

test('a link that was cut or changed is never opened', async () => {
  const hash = await toHash(randomHome(7)), d = dice(11);
  for (let end = 0; end < hash.length; end++) assert.ok('problem' in await fromHash(hash.slice(0, end)), `cut at ${end}`);
  const signs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-%';
  for (let i = 0; i < 2000; i++) {
    const at = d.whole(3, hash.length - 1), sign = d.one(signs.split(''));
    if (sign !== hash[at]) assert.ok('problem' in await fromHash(hash.slice(0, at) + sign + hash.slice(at + 1)), `sign ${at} to ${sign}`);
  }
});

test('says why it cannot open a link', async () => {
  assert.deepEqual(await fromHash(''), { problem: 'none' });
  assert.deepEqual(await fromHash('#top'), { problem: 'none' });
  assert.deepEqual(await fromHash('#h2abc'), { problem: 'newer' });
  assert.deepEqual(await fromHash('#h1'), { problem: 'broken' });
});
