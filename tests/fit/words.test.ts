// The module's own test of its sentences, with the sentences of our page (fit-words.ts). A headline is a sign and has no full stop.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Assumption, Carry, PlanFault } from '../../src/fit/from-plan.ts';
import type { Idea } from '../../src/fit/ideas.ts';
import type { Answer, Code, NarrowPlace, Verdict } from '../../src/fit/solve.ts';
import { solve } from '../../src/fit/solve.ts';
import type { Lang } from '../../src/fit/words.ts';
import { WORDS, assumptionText, explain, faultText, ideaText, placeText, poseText } from '../../src/fit/words.ts';
import type { Piece } from '../../src/fit/types.ts';
import { twoRooms } from './homes.ts';

const LANGS: Lang[] = ['en', 'ar'];
const CODES: Code[] = ['bad-input', 'too-large', 'no-start', 'no-goal', 'too-complex', 'stopped', 'no-way'];
const FAULTS: PlanFault[] = ['unknown-door', 'unknown-room', 'door-off-wall', 'door-inside'];
const ASSUMPTIONS: Assumption[] = [
  { code: 'clear-way', door: 'a', width: 78, height: 206 }, { code: 'clear-way', door: 'a', height: 206 }, { code: 'half-open', door: 'a', width: 80, height: 216 },
  { code: 'both-leaves', door: 'a' }, { code: 'leaf-off', door: 'a' }, { code: 'narrower-than-measured', door: 'a', width: 90 },
  { code: 'side-doors-open', doors: ['a', 'b'] }, { code: 'side-doors-shut', doors: ['b'] },
  { code: 'space-outside', width: 270, depth: 150 }, { code: 'legs-off', height: 72 }, { code: 'way-cleared' },
];
const names = { en: { 'door:a': 'Kitchen door', 'door:b': 'Store door' }, ar: { 'door:a': 'باب المطبخ', 'door:b': 'باب المستودع' } };
/** Without the marks around the names. */
const plain = (text: string) => text.replace(/[\u2068\u2069]/g, '');

const sofa = (depth: number, height = 90): Piece => ({ length: 200, depth, height });
const door = (depth: number, height = 90) => solve(twoRooms(sofa(depth, height), ['flat']));
const said = (answer: Answer, lang: Lang, piece = sofa(80)) => {
  const { headline, places, notes } = explain(answer, piece, lang, { door: lang === 'en' ? 'Bedroom door' : 'باب غرفة النوم' });
  return [headline, ...places, ...notes].map(plain);
};

test('what is said about a door', () => {
  assert.deepEqual(said(door(80), 'en'), ['It gets in, with 6 cm to spare', 'Bedroom door: 6 cm to spare.']);
  assert.deepEqual(said(door(80), 'ar'), ['تدخل، ويبقى 6 سم', 'باب غرفة النوم: يبقى 6 سم.']);
  assert.deepEqual(said(door(83), 'en'), ['Tight: only 3 cm to spare', 'Bedroom door: only 3 cm to spare. Measure again here.']);
  assert.deepEqual(said(door(83), 'ar'), ['تدخل بصعوبة: يبقى 3 سم فقط', 'باب غرفة النوم: يبقى 3 سم فقط. قِس هنا مرة أخرى.']);
  assert.deepEqual(said(door(86), 'en').slice(0, 2), ['Tight: it just fits, with nothing to spare', 'Bedroom door: nothing to spare. Measure again here.']);
  assert.deepEqual(said(door(86), 'ar').slice(0, 2), ['تدخل بالمقاس تمامًا، ولا يبقى شيء', 'باب غرفة النوم: لا يبقى شيء. قِس هنا مرة أخرى.']);
  assert.deepEqual(said(door(90), 'en'), ['It gets stuck: 4 cm missing', 'Stuck here: Bedroom door, 4 cm too narrow.', WORDS.en.stillPossible]);
  assert.deepEqual(said(door(90), 'ar'), ['تعلق في الطريق: ينقص 4 سم', 'تعلق هنا: باب غرفة النوم، أضيق من اللازم بـ\u00a04 سم.', WORDS.ar.stillPossible]);
  assert.deepEqual(said(door(60, 215), 'en'), ['It gets stuck: 10 cm too tall', 'Stuck here: Bedroom door, 10 cm too low.', WORDS.en.stillPossible]);
  assert.deepEqual(said(door(60, 215), 'ar').slice(0, 2), ['تعلق في الطريق: ارتفاعها زائد 10 سم', 'تعلق هنا: باب غرفة النوم، أخفض من اللازم بـ\u00a010 سم.']);
});

test('a hall can be wide enough to carry it, and too narrow to turn it or to tip it over', () => {
  const at = (angle: number, spare: number, more: Partial<NarrowPlace> = {}): NarrowPlace => ({ x: 0, y: 0, angle, pose: 'flat', name: 'hall', spare, ...more });
  const say = (place: NarrowPlace) => LANGS.map(lang => plain(placeText(place, lang, { hall: lang === 'en' ? 'Hall' : 'الممر' })));
  assert.deepEqual(say(at(92, -7)), ['Hall: 7 cm too narrow.', 'الممر: أضيق من اللازم بـ\u00a07 سم.']);
  assert.deepEqual(say(at(-40, -7)), ['Hall: 7 cm too narrow to turn it.', 'الممر: أضيق من اللازم بـ\u00a07 سم عند تدويرها.']);
  assert.deepEqual(say(at(0, -7, { tipping: true })), ['Hall: 7 cm too narrow to tip it over.', 'الممر: أضيق من اللازم بـ\u00a07 سم عند قلبها.']);
  assert.deepEqual(say(at(30, -7, { tipping: true, low: true })), ['Hall: 7 cm too low to tip it over.', 'الممر: أخفض من اللازم بـ\u00a07 سم عند قلبها.']);
  assert.deepEqual(say(at(45, 2)), ['Hall: only 2 cm to spare when you turn it. Measure again here.', 'الممر: يبقى 2 سم فقط عند تدويرها. قِس هنا مرة أخرى.']);
  assert.deepEqual(say(at(45, 12)), ['Hall: 12 cm to spare when you turn it.', 'الممر: يبقى 12 سم عند تدويرها.']);
});

test('far too long, and a number that may be too careful', () => {
  const place: NarrowPlace = { x: 0, y: 0, angle: 45, pose: 'flat', name: 'door', spare: -9 };
  const answer = (code: Code, spare: number | null): Answer => ({ verdict: 'stuck', code, spare, route: [place], narrow: [place], stuckAt: place, poses: ['flat'] });
  assert.deepEqual(said(answer('too-long', null), 'en'), ['It gets stuck: it is far too long', 'Stuck here: Bedroom door.', WORDS.en.stillPossible]);
  assert.deepEqual(said(answer('too-long', null), 'ar').slice(0, 2), ['تعلق في الطريق: أطول من اللازم بكثير', 'تعلق هنا: باب غرفة النوم.']);
  assert.deepEqual(said(answer('at-most', -9), 'en').slice(0, 2), ['It gets stuck: up to 9 cm missing', 'Stuck here: Bedroom door, 9 cm too narrow to turn it.']);
  assert.deepEqual(said(answer('at-most', -9), 'ar').slice(0, 1), ['تعلق في الطريق: ينقص 9 سم على الأكثر']);
});

test('what can still help', () => {
  const carry: Carry = { frontDoor: 'a', room: 'b', piece: sofa(80) }, idea = (leafOff: string[], lower = 0, tipped = false): Idea => ({ leafOff, lower, tipped, carry });
  const say = (one: Idea, lang: Lang, verdict: Verdict = 'stuck') => plain(ideaText(one, verdict, lang, names[lang]));
  assert.equal(say(idea(['a']), 'en'), 'Lift this door off its hinges: Kitchen door. Then it gets in.');
  assert.equal(say(idea(['a', 'b']), 'en', 'tight'), 'Lift these doors off their hinges: Kitchen door, Store door. Then there is enough room.');
  assert.equal(say(idea([], 4), 'en'), 'Take the legs off, if that makes it at least 4 cm lower. Then it gets in.');
  assert.equal(say(idea(['a'], 4), 'en'), 'Take the legs off, if that makes it at least 4 cm lower. Lift this door off its hinges: Kitchen door. Then it gets in.');
  assert.equal(say(idea([], 0, true), 'en'), 'Tip it over on the way. Then it gets in.');
  assert.equal(say(idea(['a']), 'ar'), 'ارفع هذا الباب عن مفصلاته: باب المطبخ. عندها تدخل.');
  assert.equal(say(idea(['a', 'b'], 4), 'ar', 'tight'), 'فكّ الأرجل إذا كان ذلك ينقص ارتفاعها 4 سم على الأقل. ارفع هذه الأبواب عن مفصلاتها: باب المطبخ، باب المستودع. عندها يصبح المكان كافيًا.');
  assert.equal(say(idea([], 0, true), 'ar'), 'اقلبها أثناء النقل. عندها تدخل.');
});

test('nothing is said twice', () => {
  const at = (x: number, spare: number) => ({ x, y: 0, angle: 0, pose: 'flat' as const, name: 'door', spare }), first = at(1, -7);
  const answer: Answer = { verdict: 'stuck', spare: -7, route: [], narrow: [first, at(2, -7), at(3, 2), at(4, 2)], stuckAt: first, poses: ['flat'] };
  assert.deepEqual(said(answer, 'en').slice(1, -1), ['Stuck here: Bedroom door, 7 cm too narrow.', 'Bedroom door: only 2 cm to spare. Measure again here.']);
});

test('how it is held depends on what it is: a sofa, a mattress, a wardrobe', () => {
  const mattress: Piece = { length: 200, depth: 160, height: 20 }, wardrobe: Piece = { length: 100, depth: 60, height: 230 };
  const held = (piece: Piece) => (['back', 'end'] as const).map(pose => poseText(pose, piece, 'en'));
  assert.deepEqual(held(sofa(80)), ['on its back', 'standing on its end']);
  assert.deepEqual(held(mattress), ['on its long edge', 'standing on its end']);
  assert.deepEqual(held(wardrobe), ['on its back', 'on its side']);
  const answer = solve(twoRooms(wardrobe, ['flat', 'back', 'end']));
  assert.deepEqual(said(answer, 'en', wardrobe).slice(-1), ['Carry it on its side.']);
  assert.deepEqual(said(answer, 'ar', wardrobe).slice(-1), ['انقلها على جنبها.']);
});

test('every code has a sentence in both languages, with the numbers and names where they belong', () => {
  const answer = (code: Code): Answer => ({ verdict: code === 'no-way' ? 'stuck' : 'unknown', code, spare: null, route: [], narrow: [], poses: [] });
  for (const lang of LANGS) {
    const answers = [...CODES.map(code => said(answer(code), lang)), ...[80, 83, 86, 90].map(depth => said(door(depth), lang)), said(door(60, 215), lang)], headlines = answers.map(([first]) => first);
    for (const text of headlines) { assert.match(text, /^\S.*[^.\s]$/, text); if (lang === 'ar') assert.doesNotMatch(text, /[a-z]/i, text); }
    const all = [
      ...answers.flatMap(([, ...rest]) => rest),
      ...FAULTS.map(fault => faultText(fault, lang)), ...ASSUMPTIONS.map(assumption => plain(assumptionText(assumption, lang, names[lang]))),
      ...['door:x', 'room:x', 'outside', undefined].map(name => placeText({ x: 0, y: 0, angle: 0, pose: 'flat', name, spare: 12 }, lang)),
      explain(answer('no-way'), sofa(80), lang).unchecked,
    ];
    for (const text of all) assert.match(text, /^\S.*[.?؟]$/, text);
    for (const text of [...headlines, ...all]) {
      assert.doesNotMatch(text, /undefined|null|NaN|(door|room):\S|guarantee|certain|مضمون|ضمان|نضمن|أكيد/i, text);
      for (const [, unit] of text.matchAll(/\d+ (\S+)/g)) assert.match(unit, lang === 'en' ? /^cm/ : /^سم/, text);
    }
    assert.ok(ASSUMPTIONS.every(assumption => !('door' in assumption) || plain(assumptionText(assumption, lang, names[lang])).startsWith(`${names[lang]['door:a']}: `)));
    assert.equal(new Set(Object.values(WORDS[lang].held)).size, 5);
  }
});

test('what was not checked is always said', () => {
  for (const answer of [door(80), door(83), door(90), solve(twoRooms({ length: 0, depth: 0, height: 0 }, ['flat']))]) {
    const [en, ar] = LANGS.map(lang => explain(answer, sofa(80), lang).unchecked);
    for (const word of ['stairs', 'lift', 'landing']) assert.ok(en.includes(word));
    for (const word of ['الدرج', 'المصعد', 'بسطة']) assert.ok(ar.includes(word));
  }
});
