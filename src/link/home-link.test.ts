import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHome, writeHome, type HomeFile } from '../design/file.ts';
import { DESIGN_LIMITS, type FurnitureItem } from '../design/types.ts';
import { SIDES, type Point } from '../plan/types.ts';
import { openSample, SAMPLES } from '../samples/index.ts';
import visitorsHome from '../../tests/homes/my-new-home.home.json' with { type: 'json' };
import { linkOf, openLink } from './home-link.ts';
import { LINK } from './hash.ts';
import { arrived, dice, inventedHome } from './testing.ts';
import { fromSigns, toDigits } from './text.ts';

const ADDRESS = 'https://example.org/sofameter/';
const hashOf = async (file: HomeFile, design = ''): Promise<string> => (await linkOf(file, design, ADDRESS)).url.slice(ADDRESS.length);
/** The same link as it stands in a square code. */
const inDigits = (hash: string): string => `#q1${toDigits(fromSigns(hash.slice(3))!)}`;
async function homeIn(hash: string): Promise<string> {
  const opened = await openLink(hash);
  if ('problem' in opened) return assert.fail(`${opened.problem}: ${hash.slice(0, 60)}`);
  assert.deepEqual(opened.issues, []);
  return writeHome(opened.file);
}

test('a home from a link is the home from the file: 200 invented homes, the samples and the home of a visitor', async () => {
  const invented = Array.from({ length: 200 }, (_, seed) => inventedHome(seed)), homes = [...invented, ...SAMPLES.map(s => openSample(s.id)), readHome(visitorsHome).file!];
  for (const home of homes) {
    const hash = await hashOf(home), same = writeHome(arrived(home));
    assert.match(hash, /^#h1[A-Za-z0-9]+$/);
    assert.equal(await homeIn(hash), same);
    assert.equal(await homeIn(inDigits(hash)), same);
  }
});

test('the design that is shown travels, and the link says what stays behind', async () => {
  const home = inventedHome(3), [first] = home.designs, [second] = inventedHome(3).designs;
  assert.deepEqual((await linkOf(home, first.id, ADDRESS)).left, []);
  const chair: FurnitureItem = {
    id: 'f-1', catalogId: 'own-model', position: [1, 0, 1], rotationY: 0, size: [0.8, 0.9, 1],
    name: 'My chair', modelId: 'p-2', price: 0, notes: 'from my aunt', materials: { body: { materialId: 'custom-image', textureAssetId: 'p-1' } },
  };
  const full: HomeFile = {
    ...home, pictures: { 'p-1': 'data:image/png;base64,iVBORw0KGgo', 'p-2': 'data:model/gltf-binary;base64,Z2xUR' },
    designs: [first, {
      ...second, name: 'Second try', currency: 'EUR', furniture: [...second.furniture, chair],
      surfaces: { ...second.surfaces, 'building.outside': { materialId: 'custom-image', textureAssetId: 'p-1' } },
    }],
  };
  const link = await linkOf(full, second.id, ADDRESS);
  assert.deepEqual(link.left, ['pictures', 'models', 'notes', 'prices', 'designs']);
  assert.equal(await homeIn(link.url.slice(ADDRESS.length)), writeHome(arrived(full, full.designs[1])));
  // the visitor may have closed the design meanwhile: then it is the first one
  assert.equal(await hashOf(full, 'gone'), await hashOf(home));
});

test('says how long the link is', async () => {
  for (const { id } of SAMPLES) assert.equal((await linkOf(openSample(id), '', ADDRESS)).size, 'quiet', id);
  const home = openSample('studio'), short = (await linkOf(home, '', ADDRESS)).length;
  const sizes = { quiet: [2000 - short], long: [2001 - short, 4000 - short], 'too-long': [4001 - short, 6000] };
  for (const [size, longer] of Object.entries(sizes)) for (const more of longer) {
    // the address counts too: people send the whole of it
    const link = await linkOf(home, '', `${ADDRESS}${'x'.repeat(more)}`);
    assert.deepEqual([link.size, link.length], [size, link.url.length], `${more} longer`);
  }
});

test('names with every kind of sign arrive as they would in a file', async () => {
  const signs = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => String.fromCodePoint(from + i));
  const every = [...signs(0, 0xd7ff), ...signs(0xe000, 0xffff), ...signs(0x1f300, 0x1fb00), ...signs(0xe0000, 0xe0080), '\ud800', '\udfff', '\u{10ffff}'];
  const names = [
    '👨‍👩‍👧‍👦 غرفة العائلة 🏳️‍🌈', 'مجلس \u202eslooT\u202c 12', '\u2067شقة\u2069 (3)', 'e\u0301\u0302\u0323', 'ﷺ'.repeat(200), '👩‍🚀'.repeat(200),
    '%41%20&amp;?x=1#h1', '<b>"`\\', '__proto__', 'constructor', ' \t ', '\u200f',
  ];
  for (let i = 0; i < every.length; i += 30) names.push(`a${every.slice(i, i + 30).join('')}z`);
  // a sign that stands for nothing, half of a pair, becomes the question mark that a browser shows for it
  const whole = (text = '') => new TextDecoder().decode(new TextEncoder().encode(text));
  const { plan, designs: [design], pictures } = openSample('studio'), [chair] = design.furniture;
  for (let i = 0; i < names.length; i += 25) {
    const name = names[i], furniture = names.slice(i, i + 25).map((name, n) => ({ ...chair, id: `f-${n}`, name }));
    const named: HomeFile = { plan: { ...plan, name }, designs: [{ ...design, name, furniture }], pictures };
    const opened = await openLink(await hashOf(named)), file = readHome(writeHome(named)).file!;
    if ('problem' in opened) assert.fail(`${opened.problem} at ${i}`);
    assert.deepEqual([opened.file.plan.name, opened.file.designs[0].name], [whole(file.plan.name), whole(file.designs[0].name)]);
    assert.deepEqual(opened.file.designs[0].furniture.map(f => f.name), file.designs[0].furniture.map(f => f.name && whole(f.name)));
  }
});

test('what a file would tidy up is tidy in a link too', async () => {
  const home = openSample('courtyard'), { plan, designs: [design] } = home, [first, ...rooms] = plan.rooms;
  const [a, b, c, d] = first.corners, middle: Point = [a[0], (a[1] + d[1]) >> 1];
  const outline = (...corners: Point[]): HomeFile => ({ ...home, plan: { ...plan, rooms: [{ ...first, corners }, ...rooms] } });
  const untidy: Record<string, HomeFile> = {
    'a corner in the middle of a side': outline(a, b, c, d, middle),
    'a corner twice': outline(a, a, b, c, d),
    'the last corner is the first': outline(a, b, c, d, a),
    'the other way round': outline(a, d, c, b),
    'the name of the home far too long': { ...home, plan: { ...plan, name: 'ا'.repeat(5000) } },
    'names far too long, and pieces turned backwards': {
      ...home, designs: [{ ...design, furniture: design.furniture.map(f => ({ ...f, name: '👩‍🚀'.repeat(900), rotationY: -90.4 })) }],
    },
    'paint on a wall that is gone': { ...home, designs: [{ ...design, surfaces: { 'gone.wall.north': { materialId: 'paint-sage' }, ...design.surfaces } }] },
  };
  for (const [what, file] of Object.entries(untidy)) {
    const fromFile = readHome(writeHome(file)).file!;
    assert.equal(await homeIn(await hashOf(file)), writeHome(arrived(fromFile)), what);
  }
});

test('a plan that nobody could open gets no link', async () => {
  const { plan, ...rest } = openSample('studio'), [room, ...rooms] = plan.rooms;
  const crossed: HomeFile = { ...rest, plan: { ...plan, rooms: [{ ...room, corners: [[0, 0], [300, 300], [300, 0], [0, 300]] }, ...rooms] } };
  assert.equal(await linkOf(crossed, '', ADDRESS).then(({ url }) => url, (error: Error) => error.message), 'a home with mistakes in its plan has no link');
});

test('a door whose direction does not fit its wall opens to the same side as in the file, with the same warning', async () => {
  const { plan, ...rest } = openSample('family');
  for (const opens of SIDES) {
    const wrong: HomeFile = { ...rest, plan: { ...plan, doors: plan.doors.map(door => ({ ...door, opens })) } };
    const { file, issues } = readHome(writeHome(wrong)), opened = await openLink(await hashOf(wrong));
    if ('problem' in opened) return assert.fail(opened.problem);
    assert.equal(writeHome(opened.file), writeHome(arrived(file!)));
    assert.ok(issues.length > 0);
    assert.deepEqual(opened.issues.map(({ code }) => code), issues.map(({ code }) => code));
  }
});

test('a home with as many things as a file may hold opens from its link', async () => {
  const home = openSample('studio'), [design] = home.designs, [chair] = design.furniture;
  const furniture = Array.from({ length: DESIGN_LIMITS.furniture }, (_, i) => ({ ...chair, id: `f-${i}` }));
  const crowded: HomeFile = { ...home, designs: [{ ...design, furniture }] };
  assert.equal((await linkOf(crowded, '', ADDRESS)).size, 'quiet');
  assert.equal(await homeIn(await hashOf(crowded)), writeHome(arrived(crowded)));
});

test('a link that would unpack to more than anybody reads is too long', async () => {
  const home = openSample('studio'), [design] = home.designs, [chair] = design.furniture;
  const furniture = Array.from({ length: DESIGN_LIMITS.furniture }, (_, i) => ({ ...chair, id: `f-${i}`, name: `مقعد من خشب الزان بمسند أزرق اشتريناه من السوق القديم ${i}` }));
  assert.equal((await linkOf({ ...home, designs: [{ ...design, furniture }] }, '', ADDRESS)).size, 'too-long');
});

test('a link in digits that was cut or changed is never opened', async () => {
  const code = inDigits(await hashOf(openSample('studio'))), d = dice(3);
  for (let end = 0; end < code.length; end++) assert.deepEqual(await openLink(code.slice(0, end)), { problem: end < 2 ? 'none' : 'broken' }, `cut at ${end}`);
  for (let i = 0; i < 1000; i++) {
    const at = d.whole(3, code.length - 1), digit = String(d.whole(0, 9));
    if (digit !== code[at]) assert.ok('problem' in await openLink(code.slice(0, at) + digit + code.slice(at + 1)), `digit ${at} to ${digit}`);
  }
  assert.equal(await homeIn(`#Q1${code.slice(3, 90)} ${code.slice(90)}%20`), await homeIn(code));
  assert.deepEqual(await openLink(`#q2${code.slice(3)}`), { problem: 'newer' });
});
