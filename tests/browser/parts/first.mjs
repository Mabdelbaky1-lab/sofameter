// The first page when its program is there: the sofa that is carried in, the line about the majlis, and the hint that the home can be turned.
import assert from 'node:assert/strict';
import { say } from '../../../src/page/texts.ts';
import { has, leftOut } from '../joined.mjs';

/** Runs in the page: in every picture that is drawn it writes down where the carried sofa is, in centimetres. */
function follow() {
  window.places = [];
  requestAnimationFrame(function wait() {
    const studio = window.planner?.view.studio;
    if (!studio) { requestAnimationFrame(wait); return; }
    studio.onDrawn(() => {
      const sofa = studio.scene.getObjectByName('carried'), last = window.places.at(-1), place = sofa && [sofa.position.x * 100, sofa.position.z * 100];
      if (place && !(last && Math.hypot(place[0] - last[0], place[1] - last[1]) < 0.5)) window.places.push(place);
    });
  });
}
const isLive = () => window.planner?.page.getState().still === 'gone';
const isCarried = () => !!window.planner.view.studio.scene.getObjectByName('carried');
const goesOn = async page => { const count = await page.run(() => window.places.length); await page.until(before => window.places.length > before + 5, 10000, count); };
/** All places since the last question. */
const places = page => page.run(() => window.places.splice(0));
const apart = ([x0, y0], [x1, y1]) => Math.hypot(x1 - x0, y1 - y0);

export default async function ({ part, open, DEVICES }) {
  await part('first-film', 'the sofa goes in once by itself, any touch and any key puts it in its place, and the button shows the whole way', async () => {
    if (!has('film')) return leftOut('film');
    for (const [device, lang] of [['desktop', 'en'], ['phone', 'ar'], ['phone-sideways', 'ar']]) {
      const page = await open('', { ...DEVICES[device], lang, before: follow }), name = `${device} ${lang}`, button = () => page.run(() => document.querySelector('.again').textContent);
      const again = say(lang, 'first.again'), stop = say(lang, 'first.stop'), rooms = () => page.run(() => { const { plan, design } = window.planner.home.getState(); return JSON.stringify([plan, design.furniture]); });
      const ends = async why => { await page.until(() => !window.planner.view.studio.scene.getObjectByName('carried'), 20000); assert.equal(await button(), again, `${name}: ${why}`); };

      await page.until(isLive, 20000); const before = await rooms();
      await goesOn(page); assert.equal(await button(), stop, `${name}: while the sofa is on its way it can be stopped`);
      await page.tidy(`${name}, while the sofa is on its way`);
      await ends('at the end'); await page.settled();
      const first = await places(page), whole = apart(first[0], first.at(-1));
      assert.ok(whole > 200, `${name}: it goes from the gate into the living room, and not only ${whole} cm`);
      assert.deepEqual(await places(page), [], `${name}: and that only once`);

      await page.clickOn('.again'); await goesOn(page); assert.equal(await button(), stop);
      /** The film ends by itself, too. Whoever stops it sees the sofa in its place at once, and not going the rest of its way. */
      const stopped = async why => { await ends(why); const way = await places(page), rest = apart(way.at(-1), first.at(-1)); assert.ok(rest > whole / 2, `${name}: ${why}, but it went on until ${Math.round(rest)} cm were left`); return way; };
      await page.clickOn('.again'); const [from] = await stopped('the button stops it');
      assert.ok(apart(from, first.at(-1)) > whole + 50, `${name}: the button begins farther outside: ${from} and ${first[0]}`);

      const canvas = await page.run(() => { const { studio } = window.planner.view, [x, y] = studio.screenOf([500, 300]); return [x, y]; });
      const TOUCHES = { 'a key': () => page.press('KeyA', 'a'), 'a touch on the picture': () => (DEVICES[device].phone ? page.tap(...canvas) : page.click(...canvas)), 'the button for the light': () => page.clickOn('.slip-free button') };
      for (const [what, touch] of Object.entries(TOUCHES)) { await page.clickOn('.again'); await goesOn(page); await touch(); await stopped(`${what} stops it`); }

      // whoever wants to walk does not wait for the sofa
      await page.clickOn('.again'); await goesOn(page);
      await page.clickOn('button', say(lang, 'first.walk')); await page.until(() => window.planner.view.studio.mode === 'walk');
      assert.equal(await page.run(isCarried), false, `${name}: the sofa stands in its place before somebody walks`);
      assert.equal(await rooms(), before, `${name}: the film changes nothing in the home`);
      await page.done();
    }
  });

  await part('calm-film', 'with less movement the sofa waits in the gate, and the button shows the way in single pictures', async () => {
    if (!has('film')) return leftOut('film');
    for (const [device, lang] of [['desktop', 'ar'], ['phone', 'en']]) {
      const page = await open('', { ...DEVICES[device], lang, calm: true, before: follow }), button = () => page.run(() => document.querySelector('.again').textContent);
      await page.until(isLive, 20000); await page.settled();
      assert.equal(await page.run(isCarried), true); assert.equal((await places(page)).length, 1, 'nothing moves by itself');
      assert.equal(await button(), say(lang, 'first.again'), 'nothing is on its way, so there is nothing to stop');
      await page.clickOn('.again'); await page.until(() => !window.planner.view.studio.scene.getObjectByName('carried'), 20000);
      const stops = await places(page);
      assert.ok(stops.length > 2 && stops.length < 15, `${stops.length} pictures`);
      assert.equal(await button(), say(lang, 'first.again'));
      await page.done();
    }
  });

  await part('first-seats', 'the line about the majlis opens a home that has one, and asks at once how many people sit in it', async () => {
    if (!has('seats')) return leftOut('seats');
    for (const device of ['desktop', 'phone']) {
      const page = await open('', { ...DEVICES[device], lang: 'ar', calm: true });
      await page.until(isLive, 20000); await page.clickOn('button', say('ar', 'first.majlis'));
      await page.until(() => !!document.querySelector('.majlis .result')); await page.settled();
      const { place, majlisRoom, use } = await page.run(() => { const { place, majlisRoom } = window.planner.page.getState(); return { place, majlisRoom, use: window.planner.home.getState().plan.rooms.find(({ id }) => id === majlisRoom)?.use }; });
      assert.deepEqual([place, use], ['furnish', 'guest'], majlisRoom);
      await page.done();
    }
    const page = await open('', { lang: 'en' }); assert.ok(!(await page.run(() => document.body.innerText)).includes(say('en', 'first.majlis'))); await page.done();
  });

  await part('turned', 'the hint that the home can be turned goes as soon as somebody has turned it', async () => {
    for (const lang of ['en', 'ar']) {
      const page = await open('', { lang }), hint = () => page.run(words => document.querySelector('.turn')?.innerText.includes(words) ?? false, say(lang, 'first.turn'));
      await page.until(isLive, 20000); assert.equal(await hint(), true);
      const [x, y] = await page.run(() => { const { studio } = window.planner.view; return studio.screenOf([500, 300]); }), before = await page.run(() => window.planner.view.studio.camera().azimuth);
      await page.drag([x, y], [x + 160, y], 12); await page.settled();
      assert.ok(Math.abs(await page.run(() => window.planner.view.studio.camera().azimuth) - before) > 9);
      assert.equal(await hint(), false); await page.done();
    }
  });
}
