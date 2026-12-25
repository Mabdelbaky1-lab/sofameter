// "Will it get in?" on a page of its own (tests/pages/getin.html): the card, its film, and the sofa of the first visit.
// Every number that the page shows is compared with the calculation, which is asked the same question once more in here.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { readHome } from '../../../src/design/file.ts';
import { planDrawing } from '../../../src/export/drawing.ts';
import { itemName } from '../../../src/export/list.ts';
import { WORDS, assumptionText, faultText, placeText, poseText } from '../../../src/fit/words.ts';
import { outlinesOf } from '../../../src/getin/film.ts';
import first from '../../../src/getin/first.json' with { type: 'json' };
import { ceilingThatCounts, lowDoors, search } from '../../../src/getin/question.ts';
import { heldOf, signsOf } from '../../../src/getin/signs.ts';
import { bend } from '../../../src/getin/testing.ts';
import { signAt, wayOf } from '../../../src/getin/way.ts';
import { say } from '../../../src/page/texts.ts';
import { homeOf } from '../../../src/plan/derive.ts';
import { remove } from '../../../src/plan/edit.ts';
import { entryDoors } from '../../../src/plan/entry.ts';
import { twoRooms } from '../../../src/plan/testing.ts';
import { openSample } from '../../../src/samples/index.ts';
import { asked, calculated, plain, solved, trialPage } from '../../pages/trial.mjs';

const PHONE = { phone: true, width: 390, height: 844 };
/** In English on a computer, in Arabic on a phone. */
const BOTH = [{ lang: 'en' }, { lang: 'ar', ...PHONE }];
const SOFA = [228, 95, 83], LONG = [280, 100, 80], FRIDGE = [70, 75, 212], WARDROBE = [120, 60, 220], BED = [185, 215, 110], SHELF = [80, 40, 250];

/** What is asked, in which home, and the centimetres on the sign: below zero they are missing, `null` means that there is no honest number. */
const QUESTIONS = [
  ['the sofa on the first screen', 'courtyard', { item: 'sofa-3', size: SOFA }, 8],
  ['the same through a gate that nobody measured', 'courtyard', { item: 'sofa-3', size: SOFA, clear: { 'd-gate': null } }, 5],
  ['the same through the other door', 'courtyard', { item: 'sofa-3', size: SOFA, door: 'd-front' }, 0],
  ['the sofa of the visitor', 'visitor', { item: 'sofa-3', size: SOFA }, 8],
  ['a longer sofa that is not in the home', 'visitor', { size: LONG }, -2],
  ['a sofa that misses by one centimetre', 'visitor', { item: 'sofa-3', size: SOFA, clear: { d5: 82 } }, -1],
  ['one centimetre more, and it just fits', 'visitor', { item: 'sofa-3', size: SOFA, clear: { d5: 83 } }, 0],
  ['a fridge that may not lie', 'visitor', { item: 'fridge', size: [62, 66, 186], room: 'kitchen', upright: true }, 29],
  ['a fridge that is higher than the door', 'visitor', { size: FRIDGE, room: 'kitchen', upright: true }, null],
  ['the same fridge, if it may lie', 'visitor', { size: FRIDGE, room: 'kitchen' }, 21],
  ['a fridge for which two doors are too low', 'courtyard', { size: [70, 60, 208], room: 'bedroom', upright: true }, null],
  ['a wardrobe that has to stand', 'visitor', { size: WARDROBE, room: 'bed', upright: true }, null],
  ['the same wardrobe, carried on its side', 'visitor', { size: WARDROBE, room: 'bed' }, 9],
  ['a wardrobe that is as high as the door', 'visitor', { size: [120, 60, 211], upright: true }, 31],
  ['a shelf that is tipped over under the ceiling', 'visitor', { size: SHELF }, 38],
  ['a wardrobe that goes on its side and then on its back', 'studio', { size: [200, 60, 220], room: 'main' }, 18],
  ['a wide bed in one piece', 'visitor', { size: BED, room: 'bed' }, -35],
  ['one half of this bed', 'visitor', { size: [92, 215, 40], room: 'bed' }, 22],
  ['a mattress', 'visitor', { size: [180, 200, 30], room: 'bed' }, 42],
  ['a room to which no way leads', 'visitor', { size: SOFA, without: ['d1', 'd2'] }, null],
  ['a home without a door to the outside', 'visitor', { size: SOFA, without: ['d5'] }, null],
  ['a small landing in front of the door', 'visitor', { item: 'sofa-3', size: SOFA, outside: { width: 150, depth: 150 } }, -52],
  ['a landing that is wider than it is deep', 'visitor', { item: 'sofa-3', size: SOFA, outside: { width: 240, depth: 180 } }, -19],
  ['hardly any landing', 'visitor', { item: 'sofa-3', size: SOFA, outside: { width: 60, depth: 60 } }, null],
  ['a washing machine for the bathroom', 'visitor', { size: [60, 60, 85], room: 'bath', upright: true }, 9],
  ['a roll of carpet', 'visitor', { size: [400, 40, 40] }, 38],
  ['a tall wardrobe in a flat with low doors', 'family', { size: [240, 60, 230], room: 'child-1' }, null],
  ['a sofa over the balcony of a flat', 'family', { size: SOFA, door: 'balcony-door' }, 10],
  ['a corner sofa through the front door', 'house', { item: 'sofa-l', size: [270, 175, 85] }, -11],
  ['the same through the door of the terrace', 'house', { item: 'sofa-l', size: [270, 175, 85], door: 'terrace-door' }, 45],
];

/** Where the sofa of the first visit is in every picture from now on, in centimetres. Each call gives those that are new. */
async function follow(page) {
  await page.run(() => {
    const { studio } = window.planner.view, seen = window.places = [];
    studio.onDrawn(() => { const sofa = studio.scene.getObjectByName('carried'); if (sofa) seen.push([sofa.position.x * 100, sofa.position.z * 100]); });
  });
  return () => page.run(() => window.places.splice(0));
}

/** Somebody buys a sofa after reading this card. So all that the calculation says stands in it, once, and nothing sounds better than it is. */
async function tellsAll(page, lang, { problem, answer, assumptions, names, said }, what) {
  const { text, box, red, counted, doors, landings, ceilings, play } = await page.card(), words = WORDS[lang], tell = (key, values) => plain(say(lang, key, values));
  const times = sentence => text.split(plain(sentence)).length - 1, inBox = sentence => assert.ok(box.includes(plain(sentence)), `${what}: "${sentence}" is missing in "${box}"`);
  const yes = answer.verdict === 'passes' || answer.verdict === 'tight', advice = said.notes.filter(note => note !== words.stillPossible);

  // what was not checked is always said, under a yes right beside it. Every tight place is named
  for (const sentence of [said.unchecked, ...said.places]) assert.equal(times(sentence), 1, `${what}: ${sentence}`);
  if (yes) inBox(said.unchecked);
  assert.equal(red, answer.verdict === 'stuck', what);
  if (answer.stuckAt) {
    // how to carry it would sound as if that helped
    const tried = heldOf(answer, problem.piece, lang);
    assert.deepEqual([advice.map(times), times(words.stillPossible), tried && times(tried)], [advice.map(() => 0), 1, tried && 1], what);
  } else advice.forEach(inBox);

  // every number that nobody measured is called a guess, and a yes names every one on which it hangs: measuring only the first door is not enough
  const legs = assumptions.filter(({ code }) => code === 'clear-way' || code === 'half-open'), guesses = legs.filter(({ width }) => width !== undefined);
  assert.deepEqual(doors.map(({ id }) => id).sort(), legs.map(({ door }) => door).sort(), what);
  for (const { id, text: about } of doors) {
    const guess = guesses.find(({ door }) => door === id);
    assert.ok(about.includes(guess ? tell('way.guess', { n: guess.width }) : tell('way.measured')), `${what}: ${about}`);
  }
  const hangsOn = guesses.map(({ door, width }) => `${names[`door:${door}`]}: ${tell('way.guess', { n: width })}`);
  assert.deepEqual(hangsOn.map(sentence => box.split(sentence).length - 1), hangsOn.map(() => (yes ? 1 : 0)), `${what}: ${box}`);
  for (const one of assumptions) if (one.code === 'leaf-off' || one.code === 'legs-off') inBox(assumptionText(one, lang, names));
  // the same for heights: of a door that is hardly higher than the piece, or a little too low, and of the ceiling when the piece is tipped over under it
  const low = lowDoors(problem, answer, assumptions), [, measure] = tell('way.tall', { door: '|', n: '|', m: '|' }).split('|');
  const tall = new Set(low.map(({ door, needs, height }) => tell('way.tall', { door: names[`door:${door}`], n: needs, m: height })));
  tall.forEach(inBox);
  assert.equal(times(measure), tall.size, `${what}: ${box}`);
  const over = ceilingThatCounts(problem, answer);
  if (over) assert.deepEqual(ceilings, [tell(over.stands ? 'way.ceiling' : 'way.ceiling.tip')], what);
  assert.deepEqual(counted, [...new Set([...said.counted.filter(sentence => sentence !== words.counted['way-cleared']()), say(lang, 'way.box')].map(plain))], what);

  assert.deepEqual([landings, play], [1, answer.route.length > 1 ? [tell(yes ? 'way.play' : 'way.play.stuck')] : []], what);
  assert.ok(!/\d[.,\u066b]\d|tilt|guarant|it will|into your home/i.test(text), `${what}: ${text}`);
}

/** Something that has no name or no number may never be read as a word. */
const UNFILLED = /[{}]|undefined|null|NaN/;

export default async function (kit) {
  const { part, root } = kit, trial = trialPage(kit);
  const mine = readHome(await readFile(join(root, 'tests/homes/my-new-home.home.json'), 'utf8')).file, { plan: visitor, designs: [design] } = mine, homes = { visitor: mine };
  const homeFile = home => homes[home] ??= openSample(home), planOf = home => homeFile(home).plan;
  /** How a check names the window in which it runs. */
  const inWindow = ({ lang, width = 1440, height = 900, calm }) => `${lang}, ${width} x ${height}${calm ? ', with less movement' : ''}`;

  for (const { lang, ...device } of BOTH) await part('getin', `${lang}: ${QUESTIONS.length} questions: every sign shows the number of the calculation, and the card tells all of it`, async () => {
    for (const home of new Set(QUESTIONS.map(([, home]) => home))) {
      const page = await trial.open(`&home=${home}`, { lang, ...device });
      for (const [what, , { clear = {}, without = [], outside, ...question }, wanted] of QUESTIONS.filter(([, of]) => of === home)) {
        const measured = door => (door.id in clear ? { ...door, clearWidth: clear[door.id] ?? undefined } : door);
        // a home of another name: what was measured in front of its door for the last question is not known here
        const plan = { ...planOf(home), name: what, doors: planOf(home).doors.filter(({ id }) => !without.includes(id)).map(measured) };
        await page.ask({ ...question, plan });
        await page.until(known => document.activeElement.matches(known ? '.which > button' : '.three > :first-child input'), 5000, !!question.item);
        await page.size(...question.size);
        const { tick, text } = await page.card(), known = question.item && homeFile(home).designs[0].furniture.find(({ catalogId }) => catalogId === question.item);
        assert.deepEqual([await page.texts('.sheet h2'), await page.texts('.what b')], [[say(lang, known ? 'way.ask' : 'way.shop')], known ? [itemName(known, lang)] : []], what);
        // the page knows by itself that a fridge has to stand. A piece from a shop may be anything
        if (question.item) assert.equal(tick, !!question.upright, what);
        else if (tick !== !!question.upright) await page.clickOn('.tick');
        if (question.door) await page.pick('door', question.door);
        await page.answered();
        assert.deepEqual([text, (await page.card()).text].map(all => all.includes(say(lang, 'way.balcony'))), [false, question.door === 'balcony-door'], what);
        if (outside) { await page.fill('.landing input', outside.width); await page.fill('.landing input', outside.depth, 1); await page.answered(); }
        const { headline, lines, signs } = await page.read();
        assert.doesNotMatch((await page.card()).text, UNFILLED, what);
        if (what === 'a home without a door to the outside') { assert.deepEqual([lines[0], signs], [say(lang, 'way.nodoor'), []]); continue; }
        const right = calculated({ ...question, plan, outside, lang });
        assert.deepEqual([right.answer.spare, headline], [wanted, right.headline], what);
        await tellsAll(page, lang, right, what);
        // nobody is sent to measure a ceiling that does not count
        if (question.upright || !question.item) assert.equal((await page.card()).ceilings.length > 0, !!ceilingThatCounts(right.problem, right.answer), what);
        if (wanted === null) assert.ok(signs.every(({ text, wrong }) => wrong && !/\d/.test(text)), `${what}: ${JSON.stringify(signs)}`);
        else assert.deepEqual([Number(/\d+/.exec(signs[0].text)[0]), signs[0].wrong], [Math.abs(wanted), wanted < 0], what);
      }
      page.done();
    }
  });

  for (const { lang, ...device } of BOTH) await part('getin', `${lang}: what could help: every row keeps its promise, and a second click takes it back`, async () => {
    const told = [], page = await trial.open('&home=visitor', { lang, ...device }), marked = () => page.run(() => [...document.querySelectorAll('.leg.marked')].map(leg => leg.dataset.door));
    const forgotten = { ...visitor, doors: visitor.doors.map(door => ({ ...door, clearWidth: undefined })) };
    for (const { plan, upright, ...question } of [
      { plan: visitor, size: LONG }, { plan: forgotten, size: LONG }, { plan: visitor, size: FRIDGE, room: 'kitchen', upright: true }, { plan: planOf('house'), size: [270, 175, 85] },
      { plan: visitor, size: BED, room: 'bed' },
    ]) {
      const [carry, ...others] = entryDoors(plan).map(({ id }) => asked({ plan, upright, ...question, door: id })), help = [...search({ plan, carry, others })].flatMap(one => one.help ?? []);
      await page.ask({ plan, room: question.room }); await page.size(...question.size);
      if (upright) await page.clickOn('.tick');
      await page.answered();
      const first = await page.read(), { text } = await page.card();
      assert.equal(first.rows.length, help.length, first.headline);
      assert.deepEqual(await marked(), help.flatMap(({ kind, door }) => (kind === 'measure' ? [door] : [])));
      assert.equal(text.includes(say(lang, 'way.help.none')), !help.length, 'it is said when nothing of this helps');
      for (const [i, { label, then }] of first.rows.entries()) {
        await page.clickOn('.helps button', label);
        if (help[i].kind === 'measure') {   // the field for this door is waiting for the number
          assert.deepEqual([then, await page.run(() => document.activeElement.matches('.leg.marked input'))], [undefined, true]);
          continue;
        }
        await page.answered();
        const now = await page.read(), promised = Number(/\d+/.exec(then)?.[0] ?? 0), kept = Number(/\d+/.exec(now.headline)?.[0] ?? 0);
        assert.equal(kept, promised, `${label}: ${then}, but then ${now.headline}`);
        assert.notEqual(now.headline, first.headline, label);
        await tellsAll(page, lang, solved(plan, help[i].idea?.carry ?? others.find(({ frontDoor }) => frontDoor === help[i].door), lang), label);
        // tipping it over is a tick further up, so this row is gone: then the focus goes to the answer
        const { leafOff, lower } = help[i].idea ?? {}, chosen = help[i].kind === 'door' ? '.which' : leafOff.length || lower ? '.helps' : '.said';
        assert.ok(await page.run(where => !!document.activeElement.closest(where), chosen), `${label}: the focus is not in ${chosen}`);
        told.push(`${label}: ${now.headline}`);
        // back: the pressed row once more, the first door from the list, or the tick
        if (now.rows[0]?.pressed) { assert.equal(now.rows[0].then, then); await page.clickOn('.helps button[aria-pressed="true"]'); }
        else if (upright) await page.clickOn('.tick');
        else await page.pick('door', entryDoors(plan)[0].id);
        await page.answered();
        assert.deepEqual(await page.read(), first, label);
      }
    }
    page.done();
    return told.join('\n        ');
  });

  for (const device of [
    ...BOTH, { lang: 'en', width: 1280, height: 720 }, { lang: 'en', ...PHONE, calm: true },
  ]) await part('getin', `${inWindow(device)}: from the bad news one click leads to what could help`, async () => {
    const { lang } = device, page = await trial.open('&home=visitor', device), links = () => page.texts('.said .to-help');
    await page.size(...SOFA); await page.answered();
    assert.deepEqual(await links(), [], 'the sofa gets in, so there is nothing to help');
    await page.size(...LONG); await page.answered();
    assert.deepEqual(await links(), [say(lang, 'way.help')]);
    await page.clickOn('.said .to-help', say(lang, 'way.help'));
    // the answer, the button for the film and the words of the first two things that could help stand in front of the person at the same time
    await page.until(() => [...document.querySelectorAll('.said, .play, .way h3[tabindex], .helps li:nth-child(-n + 2) small')].filter(el => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return [2, height / 2, height - 2].every(y => el.contains(document.elementFromPoint(left + width / 2, top + y)));
    }).length === 5);
    assert.equal(await page.run(() => document.activeElement.matches('.way h3') && document.activeElement.textContent), say(lang, 'way.help'));
    page.done();
  });

  for (const device of [
    ...BOTH, { lang: 'ar' }, { lang: 'en', width: 1280, height: 560 },
  ]) await part('getin', `${inWindow(device)}: with the keys alone everything in the card is reached, has a name, and is never under the answer`, async () => {
    const page = await trial.open('&home=visitor', device);
    await page.size(...LONG); await page.answered();
    await page.run(() => document.querySelector('.sheet > header button, .sheet button').focus());
    const seen = [];
    for (let i = 0; i < 60; i++) {
      await page.press('Tab');
      const at = await page.run(() => {
        const el = document.activeElement, box = el.getBoundingClientRect(), spot = el.matches('input[type="checkbox"]') ? el.closest('label') : el;
        if (!el.closest('.way')) return null;
        const points = [[0.5, 0.5], [0.5, 0], [0.5, 1]].map(([x, y]) => [box.left + 4 + x * (box.width - 8), box.top + 4 + y * (box.height - 8)]);
        const under = points.map(([x, y]) => document.elementFromPoint(x, y)).filter(top => !spot.contains(top) && !top?.contains(el)).map(top => top?.className || top?.tagName);
        return { name: el.getAttribute('aria-label') || el.closest('label')?.textContent || el.labels?.[0]?.textContent || el.textContent, under };
      });
      if (!at) break;
      seen.push(at);
    }
    assert.deepEqual(seen.filter(({ name, under }) => !name.trim() || under.length), [], 'without a name, or covered');
    const reachable = await page.run(() => {
      const all = [...document.querySelectorAll('.way :is(button, input, summary, a)')];
      return all.filter(el => el.getClientRects().length && !el.closest('details:not([open]) > :not(summary)')).length;
    });
    assert.equal(seen.length, reachable, seen.map(({ name }) => name).join(' | '));
    page.done();
    return `${seen.length} steps`;
  });

  for (const { lang, ...device } of BOTH) await part('getin', `${lang}: nothing is asked before all sizes are there, and every change asks again`, async () => {
    const page = await trial.open('&home=visitor', { lang, ...device }), asked = () => page.run(() => window.asked), plan = () => page.state('plan');
    // counts the questions, and the workers that were stopped
    await page.run(() => {
      const Real = Worker, stop = Real.prototype.terminate;
      Object.assign(window, { asked: 0, stopped: new Set() });
      window.Worker = function (...how) { window.asked++; return new Real(...how); };
      Real.prototype.terminate = function () { window.stopped.add(this); stop.call(this); };
    });
    const [width, depth, height] = SOFA, empty = async () => { const { headline, signs } = await page.read(); assert.deepEqual([headline, signs, await asked()], [undefined, [], 0]); };
    await empty(); await page.fill('.three input', width); await empty(); await page.fill('.three input', depth, 1); await empty();
    await page.fill('.three input', height, 2); await page.answered();
    const told = [], next = async (what, more = {}) => {
      await page.answered();
      const { headline } = await page.read(), right = calculated({ plan: await plan(), size: SOFA, lang, ...more }).headline;
      assert.equal(headline, right, what); assert.notEqual(headline, told.at(-1), what); assert.equal(await asked(), told.length + 1, what);
      told.push(headline);
      assert.equal(await page.run(() => window.stopped.size), told.length, 'a worker goes on although nobody waits for it');
    };
    await next('all three sizes');
    await page.fill('.three input', LONG[0]); await next('another width', { size: [LONG[0], depth, height] });
    await page.fill('.three input', width); await next('and back');
    await page.pick('room', 'bed'); await next('another room', { room: 'bed' });
    await page.pick('room', 'living'); await next('and back');
    await page.clickOn('.tick input'); await next('it may not be tipped over', { upright: true });
    await page.clickOn('.tick input'); await next('and back');
    // a clear width that somebody types belongs to the plan: undo takes it back, and the answer as well
    await page.fill('.leg[data-door="d5"] input', 85); await next('another clear width');
    assert.equal((await plan()).doors.find(({ id }) => id === 'd5').clearWidth, 85);
    await page.run(() => window.planner.home.getState().undo()); await next('undo');
    assert.equal((await plan()).doors.find(({ id }) => id === 'd5').clearWidth, 91);
    // a number that is wider than the opening changes nothing until somebody says that the opening is wrong
    await page.fill('.leg[data-door="d5"] input', 100);
    assert.deepEqual([await asked(), (await plan()).doors.find(({ id }) => id === 'd5').clearWidth], [told.length, 91]);
    const says = async words => {
      const field = await page.run(() => document.querySelector('.leg[data-door="d5"] input').value), { text } = (await page.card()).doors.find(({ id }) => id === 'd5');
      return [field, text.includes(plain(words)), (await page.texts('.leg[data-door="d5"] .btn')).length];
    };
    assert.deepEqual(await says(say(lang, 'door.clear.wide', { n: 95 })), ['100', true, 1]);
    await page.clickOn('.leg[data-door="d5"] .btn'); await next('a wider opening');
    assert.deepEqual(await says(say(lang, 'way.measured')), ['100', true, 0]);
    await page.run(() => window.planner.home.getState().undo()); await next('undo');
    const outside = { width: 150, depth: 150 };
    await page.fill('.landing input', outside.width); await page.answered();
    assert.equal(await asked(), told.length + 1); told.push('');
    await page.fill('.landing input', outside.depth, 1); await next('a small landing', { outside });
    // the landing belongs to the door: whoever asks about the next piece finds it there
    await page.ask({}); await page.size(...SOFA); await page.answered();
    assert.equal((await page.read()).headline, told.at(-1));
    page.done();
    return `${told.length} answers`;
  });

  for (const { lang, ...device } of BOTH) await part('getin', `${lang}: a hurried person, legs of another height, a closer look at a tight place, the room for a piece from a shop, and closing`, async () => {
    const page = await trial.open('&home=visitor', { lang, ...device }), plan = planOf('visitor'), told = more => calculated({ plan, size: LONG, lang, ...more });
    const question = () => page.run(() => window.planner.page.getState().question);
    await page.run(() => window.planner.page.setState({ question: null }));
    const { seen } = await page.scene();
    // the next number is typed before the last answer is there: only the last question gets one
    await page.ask({}); await page.size(...SOFA);
    for (const width of [300, 240, LONG[0]]) await page.fill('.three input', width);
    await page.fill('.three input', LONG[1], 1); await page.fill('.three input', LONG[2], 2); await page.answered();
    assert.equal((await page.read()).headline, told().headline);
    // the smallest height that helps stands in the field. Somebody who measured another one types it
    await page.clickOn('.helps button', say(lang, 'way.help.legs.least', { n: 2 }).split(':')[0]); await page.answered();
    for (const legs of [70, 79, 78]) {
      await page.fill('.helps input', legs); await page.answered();
      assert.equal((await page.read()).headline, told({ legs }).headline, `${legs} cm without legs`);
    }
    await page.clickOn('.helps button[aria-pressed="true"]'); await page.answered();

    // a click on the sentence about a tight place brings the camera there. On the way to the kitchen there are three of them
    await page.ask({ room: 'kitchen' }); await page.size(...SOFA); await page.answered();
    const { answer: { narrow } } = told({ size: SOFA, room: 'kitchen' }), home = homeOf(plan), look = at => page.run(place => {
      const { studio } = window.planner.view, { size: { width, height }, insets: { top, right, bottom, left } } = studio.view, [x, y] = studio.screenOf(place);
      return { across: (x - left) / (width - left - right), down: (y - top) / (height - top - bottom), distance: studio.camera().distance };
    }, at);
    for (const [i, place] of narrow.entries()) {
      const whole = await look(signAt(place, home));
      await page.clickOn(`.tight li:nth-child(${i + 1}) button`); await page.scene();
      const close = await look(signAt(place, home));
      assert.ok(i || close.distance < whole.distance / 1.3, `${place.name}: from ${whole.distance} to ${close.distance}`);
      for (const share of [close.across, close.down]) assert.ok(share > 0.3 && share < 0.7, `${place.name} is not in the middle: ${JSON.stringify(close)}`);
    }
    assert.equal(narrow.length, 3);
    // it stays there while a number is changed, and shows another way as a whole
    const camera = () => page.run(() => window.planner.view.studio.camera()), near = await camera();
    await page.fill('.three input', SOFA[2] - 1, 2); await page.answered(); await page.scene();
    assert.deepEqual(await camera(), near);
    await page.fill('.three input', SOFA[2], 2); await page.pick('room', 'living'); await page.answered(); await page.scene();
    assert.notDeepEqual(await camera(), near);

    // the key closes only what lies on top: first the list of doors and rooms, and the focus is on its button again
    const list = () => page.run(() => [document.querySelectorAll('.which [role="group"]').length, document.activeElement.matches('.which > button')]);
    await page.clickOn('.which > button'); await page.press('Tab');
    assert.deepEqual(await list(), [1, false]);
    await page.press('Escape');
    assert.deepEqual(await list(), [0, true]);

    // the page puts the piece into the room that was chosen last
    await page.pick('room', 'bed'); await page.answered();
    assert.deepEqual(await list(), [0, true]);
    await page.clickOn('.way > .btn.edge');
    const { placed } = await page.run(() => window.planner.page.getState());
    assert.deepEqual([placed.room, Object.values(placed.size), await question()], ['bed', SOFA, null]);

    // the page asks about another piece while the card is open: nothing that was chosen for the last one stays
    const ofFridge = { size: [62, 66, 186], room: 'kitchen' };
    for (const [item, more] of [['sofa-3', { size: SOFA }], ['fridge', { ...ofFridge, upright: true }], ['sofa-3', { size: SOFA }]]) {
      await page.run((kind, room) => window.planner.ask(kind, room), item, more.room ?? 'living'); await page.answered();
      const right = told(more);
      assert.deepEqual([(await page.read()).headline, (await page.card()).tick], [right.headline, !!more.upright], item);
      await page.pick('room', 'bed'); await page.answered();
    }

    // the key and the cross close the card, and nothing of it stays in the picture
    for (const close of [() => page.press('Escape'), page.leave]) {
      await page.ask({}); await page.size(...LONG); await page.answered();
      await close();
      assert.deepEqual([await question(), (await page.scene()).seen], [null, seen]);
    }
    page.done();
  });

  for (const { lang, ...device } of BOTH) await part('getin', `${lang}: the field of the door that decides stands above the answer, and never goes away under the fingers`, async () => {
    const page = await trial.open('&home=visitor', { lang, ...device }), plan = bend({ front: 92, living: 90 });
    const above = () => page.run(() => [...document.querySelectorAll('.leg')].filter(leg => !leg.closest('details')).map(leg => leg.dataset.door));
    await page.ask({ plan }); await page.size(...SOFA); await page.answered();
    assert.deepEqual(await above(), ['in']);
    // now the other door is the tighter one. Its field comes up when this one is left. "Done" on the keyboard of a phone leaves it, too
    await page.fill('.leg[data-door="in"] input', 95); await page.answered();
    if (!device.phone) {
      assert.deepEqual([await above(), await page.run(() => document.activeElement.closest('.leg')?.dataset.door)], [['in'], 'in']);
      await page.press('Tab');
    }
    await page.until(() => !document.querySelector('details .leg[data-door="front"]'));
    assert.deepEqual(await above(), ['front']);
    page.done();
  });

  for (const { lang, ...device } of BOTH) await part('getin', `${lang}: the room of the question goes away while the card is open: it says so, and asks about another one`, async () => {
    const page = await trial.open('&home=visitor', { lang, ...device }), { plan } = remove(visitor, ['bed']);
    await page.ask({ room: 'bed' }); await page.size(...SOFA); await page.answered();
    assert.ok(await page.run(next => window.planner.home.getState().setPlan(next).ok, plan)); await page.answered();
    const { headline, lines, signs } = await page.read(), { text } = await page.card();
    assert.deepEqual([headline, lines, signs], [WORDS[lang].unknown, [faultText('unknown-room', lang)], []]);
    // no line speaks of it any more, and nobody can put the piece there
    const { names } = calculated({ plan, size: SOFA, lang }), place = '.way > .btn.edge';
    assert.deepEqual([await page.texts('.which > button'), await page.texts(place), UNFILLED.test(text)], [[names['door:d5']], [], false], text);
    await page.pick('room', 'living'); await page.answered();
    assert.deepEqual([(await page.read()).headline, await page.texts(place)], [calculated({ plan, size: SOFA, lang }).headline, [plain(say(lang, 'way.place', { room: names['room:living'] }))]]);
    page.done();
  });

  await part('getin', 'two doors of the same size between the same rooms: each has a name of its own in the card, and no sentence stays behind when one of them was measured', async () => {
    const two = twoRooms(), [between, front] = two.doors, size = [60, 50, 204];
    const plan = { ...two, doors: [{ ...between, from: [310, 20], to: [310, 110] }, { ...between, id: 'second', from: [310, 130], to: [310, 220] }, front] };
    const page = await trial.open('&home=visitor');
    await page.ask({ room: 'left', plan }); await page.size(...size); await page.clickOn('.tick'); await page.answered();
    for (const width of [null, 77, 76]) {
      if (width) { await page.fill('.leg[data-door="second"] input', width); await page.answered(); }
      const right = calculated({ plan: await page.state('plan'), size, room: 'left', upright: true, lang: 'en' }), { counted } = right.said;
      assert.equal(counted.length, new Set(counted).size);
      await tellsAll(page, 'en', right, `the second door: ${width ?? 'not measured'}`);
    }
    page.done();
  });

  await part('getin', 'the ceiling belongs to the answer as soon as the piece has to stand on its end', async () => {
    const page = await trial.open('&home=visitor'), height = () => page.run(() => document.querySelector('.ceiling input')?.value), plan = bend({ ceiling: 250 });
    await page.ask({ plan }); await page.size(...SOFA); await page.answered();
    const high = await page.read();
    assert.deepEqual([high.headline, await height()], [calculated({ plan, size: SOFA, lang: 'en' }).headline, '250']);
    // the doors are 210 high, so this is no ceiling: the plan and the answer stay as they are, and the field says why
    await page.fill('.ceiling input', 205);
    assert.deepEqual([(await page.state('plan')).ceiling, await page.read(), await page.run(() => !!document.querySelector('.ceiling [role="alert"]'))], [250, high, true]);
    await page.fill('.ceiling input', 240); await page.answered();
    const low = await page.read();
    assert.deepEqual([(await page.state('plan')).ceiling, low.headline], [240, calculated({ plan: bend({ ceiling: 240 }), size: SOFA, lang: 'en' }).headline]);
    assert.notEqual(low.headline, high.headline);
    // it does not stand on its end any more, but the field that led there is still in the card
    assert.equal(await height(), '240');
    await page.run(() => window.planner.home.getState().undo()); await page.answered();
    assert.deepEqual([await height(), await page.read()], ['250', high]);
    // a room with a ceiling of its own: the field belongs to this room, says so, and leaves the other ceilings alone
    const own = { ...plan, ceiling: 300, rooms: plan.rooms.map(room => (room.id === 'hall' ? { ...room, ceiling: 250 } : room)) };
    await page.ask({ plan: own }); await page.size(...SOFA); await page.answered();
    assert.deepEqual([(await page.read()).headline, await height()], [high.headline, '250']);
    assert.ok((await page.texts('.ceiling'))[0].includes(homeOf(own).roomsById.get('hall').names.en));
    await page.fill('.ceiling input', 240); await page.answered();
    const { ceiling, rooms } = await page.state('plan');
    assert.deepEqual([ceiling, rooms.map(room => room.ceiling ?? null), (await page.read()).headline], [300, [240, null], low.headline]);
    // a shelf never stands on its end, but under a low ceiling nobody can tip it over. Where it may not be tipped over, the ceiling does not count
    await page.ask({ plan: visitor }); await page.size(...SHELF); await page.answered();
    const about = async () => [(await page.read()).headline, (await page.card()).ceilings], tip = [say('en', 'way.ceiling.tip')];
    const told = (plan, upright) => calculated({ plan, size: SHELF, upright, lang: 'en' }).headline;
    assert.deepEqual(await about(), [told(visitor), tip]);
    await page.fill('.ceiling input', 250); await page.answered();
    assert.deepEqual(await about(), [told({ ...visitor, ceiling: 250 }), tip]);
    await page.clickOn('.tick'); await page.answered();
    assert.deepEqual(await about(), [told({ ...visitor, ceiling: 250 }, true), []]);
    page.done();
    return `250 cm: ${high.headline}. 240 cm: ${low.headline}`;
  });

  await part('getin', 'a long search: it says so, stops when somebody wants it to, and gives up by itself', async () => {
    const page = await trial.open('&home=visitor&item=sofa-3', { before: () => {
      // no answer ever comes, and twenty seconds are over in one
      Worker.prototype.postMessage = () => undefined;
      const wait = window.setTimeout;
      window.setTimeout = (run, ms, ...more) => wait(run, ms === 20000 ? 1000 : ms, ...more);
    } });
    const waits = () => page.until(() => !!document.querySelector('.wait progress')), buttons = () => page.texts('.said button'), nothing = async () => {
      const { headline, lines, signs, rows } = await page.read();
      assert.deepEqual([headline, signs, rows], [WORDS.en.unknown, [], []]); assert.ok(lines[0]);
      assert.equal(await page.run(() => !!document.querySelector('.play')), false);
    };
    await waits();
    assert.deepEqual([(await page.read()).headline, await buttons()], [undefined, [say('en', 'way.stop')]]);
    await page.clickOn('.said button'); await nothing();
    // the button that was pressed is gone, and the focus is not lost with it
    assert.equal(await page.run(() => document.activeElement.closest('.way') !== null), true);
    await page.clickOn('.said button', say('en', 'way.again')); await waits();
    await page.until(() => !document.querySelector('.wait') && !!document.querySelector('[role="status"] b')); await nothing();
    page.done();
  });

  await part('getin', 'a calculation that breaks down gives no answer, and somebody can ask again', async () => {
    const page = await trial.open('&home=visitor&item=sofa-3', { before: () => {
      const post = Worker.prototype.postMessage;
      let broken = true;
      Worker.prototype.postMessage = function (...what) { if (broken) setTimeout(() => this.dispatchEvent(new Event('error'))); else post.apply(this, what); broken = false; };
    } });
    // at once, and not only when the time is up
    await page.until(() => !!document.querySelector('[role="status"] b'), 5000);
    assert.deepEqual([(await page.read()).headline, await page.texts('.said button')], [WORDS.en.unknown, [say('en', 'way.again')]]);
    await page.clickOn('.said button'); await page.answered();
    assert.equal((await page.read()).headline, calculated({ plan: visitor, size: SOFA, lang: 'en' }).headline);
    page.done();
  });

  for (const { lang, ...device } of BOTH) await part('getin', `${lang}: while the next answer is on its way nothing in the card jumps up or down`, async () => {
    const page = await trial.open('&home=visitor', { lang, ...device, before: () => {
      // the first question gets its answer, the next one waits for ever
      const post = Worker.prototype.postMessage;
      let first = true;
      Worker.prototype.postMessage = function (...what) { if (first) post.apply(this, what); first = false; };
    } });
    await page.until(() => !!document.querySelector('.three input'));
    await page.size(...LONG); await page.answered();
    const places = () => page.run(() => {
      const card = document.querySelector('.way'), sticky = card.classList.contains('sticky'), top = el => el.getBoundingClientRect().top;
      card.classList.remove('sticky');   // where everything is in the card, and not where it stays in sight
      const from = top(document.querySelector('.three')), found = [...document.querySelectorAll('.said, .play, .landing, summary')].map(el => Math.round((top(el) - from) * 10) / 10);
      card.classList.toggle('sticky', sticky);
      return found;
    }), before = await places();
    assert.equal(before.length, 4);
    await page.fill('.three input', LONG[0] + 10);
    assert.equal((await page.read()).headline, undefined);
    assert.deepEqual(await places(), before);
    await page.until(() => !!document.querySelector('.wait progress'));
    assert.deepEqual(await places(), before, 'with the bar and its button');
    page.done();
  });

  for (const { lang, ...device } of BOTH) await part('getin', `${lang}: the film goes the way of the calculation, its player and its keys work, and at the end the home is as it was`, async () => {
    const page = await trial.open('&home=visitor', { lang, ...device }), plan = planOf('visitor'), told = [], still = say(lang, 'film.play'), runs = say(lang, 'film.pause');
    const FILMS = [
      ['the sofa of the home', 'sofa-3', SOFA], ['the same to the kitchen', 'sofa-3', SOFA, 'kitchen'],
      ['a mattress that is turned in the hall', undefined, [160, 200, 40], 'bed'], ['a sofa from a shop that gets stuck', undefined, LONG],
    ];
    for (const [what, item, size, room = 'living'] of FILMS) {
      await page.ask({ item, room }); if (!item) await page.size(...size); await page.answered();
      const { answer, piece, names } = calculated({ plan, size, room, lang }), way = wayOf(answer, piece), stuck = answer.verdict === 'stuck', before = await page.scene(), { signs } = await page.read();
      const at = async second => {
        const film = await page.film(), { x, y, up, turned } = way.at(second), right = [x, y, up, ...turned.map(v => v * 100)];
        assert.ok(Math.abs(film.second - second) < 0.006, `${film.second} instead of ${second}`);
        [...film.middle, ...film.turned.map(v => v * 100)].forEach((v, i) => assert.ok(Math.abs(v - right[i]) < 1.5, `${what}, second ${second}: ${film.middle} is not ${[x, y, up]}`));
        return film;
      };
      const sees = async () => {   // all corners of the piece are in the part of the window that is free
        const hidden = await page.run(half => {
          const { studio } = window.planner.view, box = studio.canvas.getBoundingClientRect(), shape = studio.scene.getObjectByName('carried');
          const sheets = [...document.querySelectorAll('.bar, .player')].map(el => el.getBoundingClientRect()), corners = Array.from({ length: 8 }, (_, i) => {
            const corner = shape.localToWorld(shape.position.clone().set(...half.map((v, axis) => (i >> axis & 1 ? v : -v)))), [x, y] = studio.toScreen(corner.x, corner.z, corner.y);
            return [x + box.left, y + box.top];
          });
          const covered = ([x, y]) => sheets.some(({ left, top, right, bottom }) => x > left && x < right && y > top && y < bottom);
          return corners.filter(([x, y]) => x < 0 || y < 0 || x > innerWidth || y > innerHeight || covered([x, y])).map(corner => corner.map(Math.round));
        }, [piece.length, piece.height, piece.depth].map(v => v / 200));
        assert.deepEqual(hidden, [], `${what}, second ${(await page.film()).second}: corners that nobody can see`);
      };

      // the camera may be close to one place. For the film it goes back to where the whole way can be seen
      if (await page.run(() => !!document.querySelector('.tight button'))) { await page.clickOn('.tight button'); await page.scene(); }
      // what the rest of the page hears of the keys. On a button the space bar belongs to the browser
      await page.run(() => { window.others = []; window.addEventListener('keydown', ({ code, target }) => { if (code !== 'Space' || !target.closest('button')) window.others.push(code); }); });
      await page.clickOn('.play');
      await page.until(() => Number(document.querySelector('.track input')?.value) > 0.3);
      assert.deepEqual([(await page.film()).button, await page.run(() => document.activeElement.matches('.player .big'))], [runs, true], 'it starts by itself, and the next key is for its button');
      await page.press('Space'); await page.scene();   // this waits until nothing moves any more
      const stopped = await page.film();
      assert.deepEqual([stopped.button, stopped.second < way.seconds / 2], [still, true], `the space bar stops it: ${stopped.second}`);
      await page.pull(1); await at(1);
      await page.press('ArrowRight'); await page.scene(); await at(1.5);
      await page.press('ArrowLeft'); await page.press('ArrowLeft'); await page.scene(); await at(0.5);
      for (const second of way.stops) { await page.pull(second); assert.equal((await at(second)).stuck, stuck && second === way.seconds, 'red only where it gets stuck'); await sees(); }

      // the yellow marks are at the tight places. A finger on a mark brings the film there, and so do the buttons
      const marks = await page.run(() => [...document.querySelectorAll('.track i')].map(mark => mark.getBoundingClientRect()).map(({ left, top, width, height }) => [left + width / 2, top + height / 2]));
      assert.equal(marks.length, way.marks.length);
      for (const [i, spot] of marks.entries()) {
        await (device.phone ? page.tap(...spot) : page.click(...spot));
        await page.until((wanted, near) => Math.abs(Number(document.querySelector('.track input').value) - wanted) < near, 2000, way.marks[i].at, way.seconds / 50);
      }
      // what the picture shows is said to people who do not see it: the sentence about the tight place, and what to do with the piece
      const spoken = () => page.run(() => document.querySelector('.track input').getAttribute('aria-valuetext')).then(plain);
      await page.pull(0);
      for (const { at: second, place } of way.marks) {
        await page.clickOn('.player button', say(lang, 'film.next')); await page.scene(); await at(second);
        assert.ok((await spoken()).includes(plain(placeText(place, lang, names))), await spoken());
      }
      for (const { at: second } of way.marks.slice(0, -1).reverse()) { await page.clickOn('.player button', say(lang, 'film.before')); await page.scene(); await at(second); }
      for (const { from, to, pose } of way.moves) {
        await page.pull((from + to) / 2);
        const words = plain(!pose ? say(lang, 'film.turn') : pose === 'back' ? say(lang, 'film.flip') : WORDS[lang].tipped(poseText(pose, piece, lang)));
        assert.deepEqual([(await page.read()).signs.at(-1), (await spoken()).includes(words)], [{ text: words, wrong: false }, true]);
      }
      await page.pull(way.marks.at(-1).at);
      const end = await page.film();
      await page.clickOn('.player button', say(lang, 'film.next')); await page.scene();
      assert.deepEqual(await page.film(), end, 'after the last one there is no other');
      assert.deepEqual((await page.read()).signs[0], signs[0], 'the sign in the film has the number of the answer');

      // to the end by itself, and once more from the start
      await page.pull(way.seconds - 0.4); await page.clickOn('.player button', still);
      await page.until(label => document.querySelector('.player .big').getAttribute('aria-label') === label, 5000, still);
      await at(way.seconds); assert.equal((await page.film()).stuck, stuck);
      await page.clickOn('.player button', still);
      await page.until(half => { const now = Number(document.querySelector('.track input').value); return now > 0 && now < half; }, 5000, way.seconds / 2);

      await page.press('Escape');
      await page.until(() => !!document.querySelector('.way .play') && !document.querySelector('.player'));
      assert.ok(await page.run(() => document.activeElement.matches('.play')), 'back on the button that it came from');
      assert.deepEqual(await page.run(() => window.others), [], 'in the page these keys do something else');
      const { seen, kept } = await page.scene();
      assert.deepEqual(seen, before.seen, 'something of the film is left in the picture');
      await page.clickOn('.play'); await page.until(() => !!document.querySelector('.player')); await page.press('Escape'); await page.until(() => !!document.querySelector('.way .play'));
      assert.deepEqual((await page.scene()).kept, kept, 'something of the film is left in the memory');
      told.push(`${what}: ${way.seconds.toFixed(2)} s`);
    }

    // the keys belong to the film, but not those that somebody types into a field, and on a button the space bar presses this button
    await page.clickOn('.play'); await page.until(() => !!document.querySelector('.player')); await page.pull(1);
    await page.run(() => { const field = document.body.appendChild(document.createElement('input')); field.id = 'field'; field.value = '12'; field.focus(); field.select(); });
    await page.press('ArrowRight'); await page.press('Space'); await page.scene();
    assert.deepEqual([await page.run(() => document.querySelector('#field').value), (await page.film()).second], ['12 ', 1]);
    await page.run(() => { document.querySelector('#field').remove(); document.querySelector('.player .btn').focus(); });
    await page.press('Space'); await page.until(() => !!document.querySelector('.way .play') && !document.querySelector('.player'));
    // the plan changes while the film runs: it is not true any more, so the card is there again and asks once more
    await page.clickOn('.play'); await page.until(() => !!document.querySelector('.player'));
    await page.run(next => window.planner.home.getState().setPlan(next), { ...plan, doors: plan.doors.map(door => ({ ...door, clearWidth: undefined })) });
    await page.until(() => !document.querySelector('.player')); await page.answered();
    assert.equal((await page.read()).headline, calculated({ plan: await page.state('plan'), size: LONG, lang }).headline);
    page.done();
    return told.join(', ');
  });

  for (const { lang, ...device } of BOTH) await part('getin', `${lang}: with less movement nothing starts by itself or glides, and the buttons go from stop to stop`, async () => {
    const page = await trial.open('&home=visitor', { lang, ...device, calm: true }), { answer, piece } = calculated({ plan: planOf('visitor'), size: SOFA, lang }), way = wayOf(answer, piece);
    // writes down where the piece is in every picture, and how fast the camera is moved
    await page.run(() => {
      const { studio } = window.planner.view, move = studio.moveCamera, seen = window.seen = { places: [], glides: [] };
      studio.onDrawn(() => { const piece = studio.scene.getObjectByName('carried'); if (piece?.position.y) seen.places.push([piece.position.x, piece.position.z].map(v => v * 100)); });
      studio.moveCamera = (to, seconds) => { seen.glides.push(seconds); return move.call(studio, to, seconds); };
    });
    await page.ask({ item: 'sofa-3' }); await page.answered();
    await page.clickOn('.play'); await page.until(() => !!document.querySelector('.player')); await page.scene();
    const steps = [...way.stops, ...way.marks.map(({ at }) => at)].sort((a, b) => a - b).filter((at, i, all) => !i || at - all[i - 1] > 0.05);
    const at = async wanted => { const { second } = await page.film(); assert.ok(Math.abs(second - wanted) < 0.01, `${second} instead of ${wanted}`); };
    await at(0); assert.equal((await page.film()).button, say(lang, 'film.step'));
    for (const second of steps.slice(1)) { await page.clickOn('.player button', say(lang, 'film.step')); await page.scene(); await at(second); }
    await page.clickOn('.player button', say(lang, 'film.step')); await page.scene(); await at(way.seconds);
    for (const second of steps.slice(0, -1).reverse()) { await page.press('ArrowLeft'); await page.scene(); await at(second); }
    await page.press('ArrowRight'); await page.scene(); await at(steps[1]);
    await page.pull(way.seconds * 0.98); await page.scene(); await at(way.seconds);
    const { places, glides } = await page.run(() => window.seen), stops = steps.map(second => way.at(second));
    assert.deepEqual(places.filter(([x, y]) => !stops.some(stop => Math.hypot(stop.x - x, stop.y - y) < 1)), [], 'the piece was drawn between two stops');
    assert.ok(places.length >= steps.length && glides.length > 1); assert.deepEqual([...new Set(glides)], [0], 'the camera glides');
    page.done();
    return `${steps.length} steps`;
  });

  for (const { lang, ...device } of BOTH) await part('getin', `${lang}: a browser without 3D shows the same answer, the same signs and the same film on the flat plan`, async () => {
    const page = await trial.open('&home=visitor', { lang, ...device, before: () => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return /webgl/.test(kind) ? null : get.call(this, kind, ...more); };
    } });
    /** Where points of the plan are in the window. */
    const onPaper = points => page.run(all => {
      const matrix = document.querySelector('.flat-way svg').getScreenCTM();
      return all.map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix)).map(({ x, y }) => [x, y]);
    }, points);
    const close = (one, other) => Math.hypot(one[0] - other[0], one[1] - other[1]) < 2;
    const near = (found, right, what) => assert.ok(close(found, right), `${what}: ${found.map(Math.round)} is not ${right.map(Math.round)}`);
    /** The corners of the piece and of all outlines, in the window. */
    const corners = () => page.run(() => {
      const cornersOf = (shape, points) => points.map(([x, y]) => new DOMPoint(x, y).matrixTransform(shape.getScreenCTM())).map(({ x, y }) => [x, y]);
      const piece = document.querySelector('.flat-way polygon'), outlines = [...document.querySelectorAll('.flat-way rect')].map(rect => {
        const { x, y, width, height } = rect.getBBox();
        return cornersOf(rect, [[x, y], [x + width, y], [x + width, y + height], [x, y + height]]);
      });
      return { piece: cornersOf(piece, [...piece.points].map(({ x, y }) => [x, y])), outlines };
    });
    for (const [item, size] of [['sofa-3', SOFA], [undefined, LONG]]) {
      await page.ask({ item }); if (!item) await page.size(...size); await page.answered();
      const { answer, piece, headline } = calculated({ plan: planOf('visitor'), size, lang }), way = wayOf(answer, piece), stuck = answer.verdict === 'stuck', now = await page.read();
      assert.deepEqual([now.headline, Number(/\d+/.exec(now.signs[0].text)[0]), now.signs[0].wrong], [headline, Math.abs(answer.spare), stuck]);
      const [{ at }] = signsOf(answer, homeOf(planOf('visitor')));
      const pin = await page.run(() => { const { x, y } = document.querySelector('.flag i').parentElement.parentElement.getBoundingClientRect(); return [x, y]; });
      near(pin, (await onPaper([at]))[0], 'the sign');
      const tones = outlinesOf({ answer, problem: { piece } }, design.furniture.find(({ catalogId }) => catalogId === item), true).map(({ tone }) => tone);
      assert.deepEqual(await page.run(() => [...document.querySelectorAll('.flat-way rect')].map(({ className: { baseVal } }) => baseVal)), tones);
      // the piece is in the drawing only while the answer says that it gets in: on the way it is somewhere else
      const drawn = () => page.run(() => decodeURIComponent(document.querySelector('.flat-way image').getAttribute('href').split(',').slice(1).join(',')));
      const drawing = furniture => planDrawing(homeOf(visitor), { ...design, furniture }, { lang }), without = drawing(design.furniture.filter(({ catalogId }) => catalogId !== item));
      assert.equal(await drawn(), stuck ? without : drawing(design.furniture));
      await page.clickOn('.play'); await page.until(() => Number(document.querySelector('.track input')?.value) > 0.3);
      assert.equal(await drawn(), without);
      for (const second of [0, way.seconds / 3, way.seconds]) {
        await page.pull(second);
        const { x, y } = way.at(second), points = await page.run(() => [...document.querySelector('.flat-way polygon').points].map(({ x, y }) => [x, y]));
        near([0, 1].map(axis => points.reduce((sum, point) => sum + point[axis], 0) / points.length), [x, y], `second ${second}`);
        assert.equal(await page.run(() => document.querySelector('.flat-way polygon').classList.contains('wrong')), stuck && second === way.seconds);
      }
      // at its stops the piece lies exactly on the outlines, also where it stands askew
      const covered = new Set(), outlines = outlinesOf({ answer, problem: { piece } }, undefined, true);
      for (const second of way.stops) {
        await page.pull(second);
        const now = await corners();
        outlines.forEach((_, i) => { if (now.outlines[i].every(corner => now.piece.some(other => close(corner, other)))) covered.add(i); });
      }
      assert.ok(outlines.some(({ angle }) => angle % 90)); assert.equal(covered.size, outlines.length);
      await page.press('Escape'); await page.until(() => !!document.querySelector('.way') && !document.querySelector('.flat-way polygon'));
    }
    page.done(/WebGL/);
  });

  await part('getin', 'the page as one file, opened from the disk: the worker is inside, and nothing is asked from anywhere', async () => {
    const page = await trial.open('&home=visitor&item=sofa-3', { lang: 'ar', single: true });
    await page.answered();
    const { headline, signs, rows } = await page.read();
    assert.deepEqual([headline, signs.length, rows], [calculated({ plan: planOf('visitor'), size: SOFA, lang: 'ar' }).headline, 1, []]);
    await page.clickOn('.play'); await page.until(() => Number(document.querySelector('.track input')?.value) > 0.3);
    await page.press('Escape'); await page.ask({}); await page.size(...LONG); await page.answered();
    assert.ok((await page.read()).rows.length > 1, 'what could help');
    assert.ok(page.requests.every(asked => /^(file|data|blob):/.test(asked)));
    page.done();
  });

  await part('getin', 'the picture goes on while the way is calculated', async () => {
    const page = await trial.open('&home=house&item=sofa-l', { width: 1280, height: 800 });
    await page.answered();
    const { rest, busy, questions } = await page.run(async () => {
      const { view, page } = window.planner, { fps: rest } = await view.studio.measure(1500);
      // another size as soon as the last question is finished, so that the worker never rests
      let questions = 0;
      const next = setInterval(() => {
        if (document.querySelector('.way [aria-busy="true"]')) return;
        const { question } = page.getState();
        page.setState({ question: { ...question, size: { ...question.size, width: 330 + (++questions % 40) } } });
      }, 20), { fps: busy } = await view.studio.measure(4000);
      clearInterval(next);
      return { rest, busy, questions };
    });
    assert.ok(questions > 3, `${questions} questions`);
    // without a graphics chip, as at GitHub, this computer is a slow device by itself
    if (rest > 45) assert.ok(busy >= 25, `${busy} pictures a second`);
    page.done();
    return `${rest} pictures a second at rest, ${busy} while ${questions} questions are answered`;
  });

  for (const { lang, windows, larger } of [
    { lang: 'en', windows: ['1920x1080', '1024x768', '860x700', '768x1024', '844x390', '430x932', '390x664', '360x640'] },
    { lang: 'ar', windows: ['1280x720', '1024x768', '768x1024', '844x390', '390x844', '360x640'] },
    { lang: 'en', windows: ['1440x900', '390x844', '360x640'], larger: 2 }, { lang: 'ar', windows: ['1280x720', '844x390', '390x844'], larger: 2 },
  ]) await part('getin', `${lang}${larger ? ', letters twice as large' : ''}: in ${windows.join(', ')} nothing runs out of the card or the player, and everything is large enough for a finger`, async () => {
    for (const size of windows) {
      const [width, height] = size.split('x').map(Number), phone = Math.min(width, height) < 500, page = await trial.open('&home=visitor', { lang, width, height, phone });
      await page.size(...LONG); await page.answered(); await page.scene();
      if (larger) await page.enlarge(larger);
      assert.deepEqual(await page.faults(), [], `the card in ${size}`);
      if (!larger) assert.ok(await page.run(() => { const [said, card] = ['.said', '.way'].map(css => document.querySelector(css).getBoundingClientRect()); return said.top >= card.top && said.bottom <= card.bottom + 1; }), `the answer is in sight in ${size}`);
      assert.equal((await page.read()).signs.length, 1);
      await page.clickOn('.which > button'); await page.clickOn('summary');
      assert.deepEqual(await page.faults(), [], `the card in ${size}, with everything open`);
      await page.clickOn('.play'); await page.until(() => !!document.querySelector('.player')); await page.press('Space');
      if (larger) await page.enlarge(larger);
      assert.deepEqual(await page.faults(), [], `the player in ${size}`);
      page.done(); await page.close();
    }
    // the narrowest window once more: with the field for the ceiling, and while the answer is looked for
    const [width, height] = windows.at(-1).split('x').map(Number), silent = () => { Worker.prototype.postMessage = () => undefined; };
    for (const [what, wanted, before] of [['with the ceiling', '.ceiling input'], ['while it is looked for', '.wait .btn', silent]]) {
      const page = await trial.open('&home=visitor', { lang, width, height, phone: true, before });
      await page.until(() => !!document.querySelector('.three input'));
      await page.size(...SHELF); await page.until(where => !!document.querySelector(where), 10000, wanted);
      if (larger) await page.enlarge(larger);
      assert.deepEqual(await page.faults(), [], `the card in ${windows.at(-1)}, ${what}`);
      page.done(); await page.close();
    }
  });

  for (const { calm, lang, ...device } of [
    ...BOTH, ...BOTH.map(one => ({ ...one, calm: true })),
  ]) await part('getin', `${lang}${calm ? ', with less movement' : ''}: the first visit goes on from the still picture, and at the end the home is as it was`, async () => {
    const quiet = await trial.open('&home=courtyard', { lang, ...device });
    await quiet.run(() => { window.planner.page.setState({ question: null }); window.planner.view.studio.setSettings({ walls: 'low' }); });
    const { seen: untouched } = await quiet.scene();
    await quiet.close();

    const page = await trial.open('&first=hold', { lang, ...device, calm }), way = wayOf({ verdict: 'passes', ...first }, first.piece, true);
    const set = change => page.run(next => { const { page } = window.planner; page.setState({ first: { ...page.getState().first, ...next } }); }, change);
    const at = async second => {
      const { x, y, up } = way.at(second), [a, b, c] = await page.run(() => window.planner.view.studio.scene.getObjectByName('carried').position.toArray().map(v => v * 100));
      assert.ok(Math.hypot(a - x, c - y, b - up) < 1, `${[a, c, b]} is not ${[x, y, up]}`);
    };
    const home = async times => {
      await page.until(count => window.planner.page.getState().first.ended === count, 20000, times);
      assert.deepEqual((await page.scene()).seen, untouched, 'something of the film is left in the picture');
    };
    await page.until(() => window.planner.page.getState().first.shown); await page.scene();
    await at(first.from);
    const [sign] = (await page.read()).signs, { answer } = calculated({ plan: planOf('courtyard'), size: SOFA, lang });
    assert.deepEqual([sign.text, answer.spare], [plain(say(lang, 'way.spare', { n: first.spare })), first.spare]);

    const places = await follow(page), far = ([x, y], second) => Math.hypot(x - way.at(second).x, y - way.at(second).y);
    await set({ ready: true });
    if (calm) { await page.scene(); await at(first.from); assert.equal(await page.run(() => window.planner.page.getState().first.ended), 0); await set({ stopped: true }); }
    await home(1);
    const gone = await places();
    if (!calm) assert.ok(far(gone[0], first.from) < 10 && far(gone.at(-1), way.seconds) < 1 && gone.length > 60, `from ${gone[0]} to ${gone.at(-1)} in ${gone.length} pictures`);

    // once more, this time from the start, and a touch ends it
    await page.clickOn('button', say(lang, 'first.again')); await page.until(() => window.places.length > 20);
    assert.ok(far((await places())[0], 0) < 10);
    await page.clickOn('button', say(lang, 'first.stop')); await home(2);
    await page.clickOn('button', say(lang, 'first.again')); await home(3);
    const again = await places(), stops = way.stops.map(second => way.at(second));
    if (calm) assert.deepEqual(again.filter(([x, y]) => !stops.some(stop => Math.hypot(stop.x - x, stop.y - y) < 1)), [], 'with less movement it goes from stop to stop');
    else assert.ok(again.length > 100, `${again.length} pictures`);
    page.done();
  });

  for (const { lang, ...device } of BOTH) await part('getin', `${lang}, with less movement: the sofa waits in the gate, and its button shows the way from the start`, async () => {
    const page = await trial.open('&first', { lang, ...device, calm: true }), way = wayOf({ verdict: 'passes', ...first }, first.piece, true);
    await page.until(() => window.planner.page.getState().first.ready); await page.scene();
    // nothing is on its way yet, so there is nothing to stop
    const button = async () => (await page.texts('button')).at(-1);
    assert.equal(await button(), say(lang, 'first.again'));
    const places = await follow(page);
    await page.clickOn('button', say(lang, 'first.again'));
    await page.until(() => window.planner.page.getState().first.ended === 1, 20000);
    const seen = await places(), near = ([x, y], { x: right, y: down }) => Math.hypot(right - x, down - y) < 1, stops = way.stops.map(second => way.at(second));
    assert.ok(near(seen[0], stops[0]), `it starts at ${seen[0]}`);
    assert.deepEqual([stops.filter(stop => !seen.some(place => near(place, stop))), seen.filter(place => !stops.some(stop => near(place, stop)))], [[], []], 'from stop to stop, and none is left out');
    assert.equal(await button(), say(lang, 'first.again'));
    page.done();
  });

  await part('getin', 'the film of the first visit belongs to one home: in any other home nothing is shown and nothing waits for it', async () => {
    const page = await trial.open('&first=hold&home=visitor');
    await page.until(() => window.planner.page.getState().first.ended === 1);
    assert.deepEqual([await page.run(() => window.planner.page.getState().first.shown), (await page.scene()).seen.filter(thing => /carried|edges/.test(thing))], [true, []]);
    page.done();
  });

  await part('getin', 'card, film and calculation are loaded when somebody needs them, and the calculation without any text', async () => {
    const page = await trial.open('&first=hold', { lang: 'ar' }), files = () => page.requests.filter(asked => asked.endsWith('.js')).map(asked => asked.split('/').at(-1).split('-')[0]);
    await page.until(() => window.planner.page.getState().first.shown);
    assert.deepEqual(files().filter(name => /Card|worker/.test(name)), []);
    await page.run(() => window.planner.page.setState({ first: null })); await page.ask({});
    await page.until(() => !!document.querySelector('.three input'));
    assert.deepEqual(files().filter(name => /Card|worker/.test(name)), ['Card']);
    await page.size(...SOFA); await page.answered();
    // the largest file with this name is the worker itself, the other one only starts it
    const [program] = (await Promise.all(page.requests.filter(asked => /\/worker[^/]*\.js$/.test(asked)).map(async url => (await fetch(url)).text()))).sort((a, b) => b.length - a.length);
    assert.ok(program.includes('onmessage')); assert.ok(!/[\u0600-\u06ff]/.test(program), 'sentences in the worker');
    page.done();
    return `the worker: ${Math.round(gzipSync(program).length / 1024)} kB, compressed`;
  });

  for (const { lang, ...device } of BOTH) await part('getin', `${lang}: without a network the card says that it cannot be loaded, and the rest of the page goes on`, async () => {
    const page = await trial.open('&first=hold', { lang, ...device });
    await page.until(() => window.planner.page.getState().first.shown);
    await page.run(() => window.planner.page.setState({ first: null })); await page.slow({ offline: true }); await page.ask({});
    await page.until(() => !!document.querySelector('.sheet [role="alert"]'));
    assert.deepEqual(await page.texts('.sheet [role="alert"]'), [say(lang, 'way.failed')]);
    await page.clickOn('.sheet button');
    assert.equal(await page.run(() => window.planner.page.getState().question), null);
    page.done(/Failed to load resource/);
  });

  await trial.close();
}
