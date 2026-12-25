// Builds the trial page of this folder, opens it in the browser of the test, and reads what the card says. For the checks in tests/browser/parts.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { fromPlan } from '../../src/fit/from-plan.ts';
import { solve } from '../../src/fit/solve.ts';
import { explain } from '../../src/fit/words.ts';
import { carryOf, namesOf } from '../../src/getin/question.ts';
import { homeOf } from '../../src/plan/derive.ts';
import { entryDoors } from '../../src/plan/entry.ts';
import { serve } from '../browser/driver.mjs';

const PAGE = 'tests/pages/getin.html';
/** Names stand between invisible marks, so that English and Arabic do not get mixed up. */
export const plain = text => text.replace(/[\u2066-\u2069]/g, '');

/** `kit` is what run.mjs hands to every part. Each version of the page is built when the first check asks for it. */
export function trialPage({ root, work, open }) {
  const versions = {};
  const make = async single => {
    const folder = join(work, single ? 'trial-single' : 'trial');
    const into = { outDir: folder, emptyOutDir: true, rollupOptions: { input: join(root, PAGE) } };
    await build({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'warn', mode: single ? 'single' : 'production', build: into });
    return single ? { url: `${pathToFileURL(folder).href}/`, close: () => undefined } : serve(folder);
  };
  return {
    /** `single`: the version that is one file and opens from the disk. */
    async open(query, options = {}) {
      const { url } = await (versions[options.single ? 'single' : 'web'] ??= make(options.single));
      return withCard(await open(query, options, { url: `${url}${PAGE}` }), url);
    },
    close: async () => { for (const made of Object.values(versions)) (await made).close(); },
  };
}

/** The page, and what a person can do and read in the card. */
function withCard(page, url) {
  const texts = where => page.run(selector => [...document.querySelectorAll(selector)].map(el => el.textContent.trim()), where).then(all => all.map(plain));
  const press = page.clickOn;
  return Object.assign(page, {
    /** On a phone a tap becomes a click only a moment later: this waits until the page has heard it. */
    async clickOn(selector, text) {
      await page.run(() => { window.heard = false; window.addEventListener('click', () => { window.heard = true; }, { once: true, capture: true }); });
      await press(selector, text);
      await page.until(() => window.heard);
    },
    /** Presses the button in the head of the sheet that closes it. */
    leave: () => page.clickOn('.sheet button:not(.card-body button)'),
    /** Asks about a piece in the home, by its kind, or about one from a shop, as the rest of the page does it. `plan` changes the plan first. */
    async ask({ item, room = 'living', plan }) {
      await page.run(() => window.planner.page.setState({ question: null }));
      if (plan) await page.run(next => window.planner.home.getState().setPlan(next), plan);
      await page.run((kind, to) => window.planner.ask(kind, to), item ?? null, room);
    },
    /** Types a number with real keys. */
    async fill(field, cm, i = 0) {
      await page.run((where, n) => { const input = document.querySelectorAll(where)[n]; input.scrollIntoView({ block: 'center' }); input.focus(); input.select(); }, field, i);
      await page.type(String(cm));
      await page.press('Enter');
    },
    /** Another door or another room, from the lists behind the line that says from where to where. */
    async pick(kind, id) {
      const name = await page.run((what, which) => {
        const { home } = window.planner.home.getState(), { lang } = document.documentElement;
        return (what === 'door' ? home.doorsById : home.roomsById).get(which).names[lang];
      }, kind, id);
      await page.clickOn('.which > button');
      await page.clickOn(`.which > div${kind === 'door' ? ':first-of-type' : ':last-of-type'} button`, name);
    },
    async size(...sizes) { for (const [i, cm] of sizes.entries()) await page.fill('.three input', cm, i); },
    /** Until the answer is there and everything that could help has been tried. */
    answered: () => page.until(() => !!document.querySelector('.way [role="status"] b') && !document.querySelector('.way [aria-busy="true"]'), 60000),
    texts,
    /** The answer in the card and on the signs in the picture. */
    async read() {
      const [headline] = await texts('.way [role="status"] b'), lines = await texts('.way [role="status"] span');
      return { headline, lines, ...await page.run(() => ({
        signs: [...document.querySelectorAll('.flag')].map(flag => ({ text: flag.textContent, wrong: flag.classList.contains('wrong') })),
        rows: [...document.querySelectorAll('.helps li > button')].map(row => (
          { label: row.querySelector('span').firstChild.textContent, then: row.querySelector('small')?.textContent, pressed: row.getAttribute('aria-pressed') === 'true' }
        )),
      })) };
    },
    /** Everything that stands in the card: all its words, those in the box of the answer, and the fields for doors with what is said about them. */
    card: () => page.run(() => {
      const card = document.querySelector('.way'), box = card.querySelector('[role="status"]');
      const all = where => [...card.querySelectorAll(where)], words = el => el.textContent.replace(/[\u2066-\u2069]/g, '').trim();
      return {
        text: words(card), box: words(box), red: box.classList.contains('wrong'), counted: all('.counted li').map(words), play: all('.play').map(words),
        doors: all('.leg').map(leg => ({ id: leg.dataset.door, text: words(leg) })), landings: all('.landing').length, tick: card.querySelector('.tick input').checked,
        ceilings: all('.ceiling .tip').map(words),
      };
    }),
    /** Opens the majlis for a room, as the rest of the page does it. Null: the page closes it. */
    async sit(room) {
      await page.run(to => window.planner.sit(to), room);
      await page.until(open => !!document.querySelector('.seat') === open, 5000, room !== null);
    },
    /** What the card of the majlis says, its walls as they are numbered, the signs in the picture, and where the lines under the signs end. */
    async seats() {
      const [[metres], [people], signs] = [await texts('.result b'), await texts('.result span'), await texts('.post')];
      return { metres, people, signs, ...await page.run(() => ({
        walls: [...document.querySelectorAll('.walls button')].map(wall => (
          { name: wall.getAttribute('aria-label').replace(/[\u2066-\u2069]/g, ''), pressed: wall.getAttribute('aria-pressed') === 'true', disabled: wall.disabled }
        )),
        places: [...document.querySelectorAll('.post')].map(sign => { const { x, y } = sign.parentElement.getBoundingClientRect(); return [x, y]; }),
      })) };
    },
    /** Where the film is: the second, the name of its large button, and the piece with its middle in centimetres (right, down, up) and its turn. Null: there is no film. */
    film: () => page.run(() => {
      const player = document.querySelector('.player'), slider = player?.querySelector('input'), piece = window.planner.view.studio?.scene.getObjectByName('carried');
      return player && {
        second: Number(slider?.value), last: Number(slider?.max), button: player.querySelector('.big')?.getAttribute('aria-label'),
        ...(piece && { middle: [piece.position.x, piece.position.z, piece.position.y].map(v => v * 100), turned: piece.quaternion.toArray(), stuck: piece.getObjectByName('stuck').visible }),
      };
    }),
    /** Pulls the slider of the film to a second. */
    pull: second => page.run(async wanted => {
      const slider = document.querySelector('.track input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(slider, wanted);
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      await window.planner.view.studio?.settled();
    }, second),
    /** Makes all letters larger, as people do who see badly. The boxes around them keep their sizes. */
    enlarge: times => page.run(more => {
      window.larger = more;
      const all = [...document.querySelectorAll('.sheet, .sheet *, .player, .player *, .flag b, .post')], sizes = all.map(el => parseFloat(getComputedStyle(el).fontSize));
      all.forEach((el, i) => { el.style.fontSize = `${sizes[i] * more}px`; });
    }, times),
    /** What is cut off, sticks out of the card or the player, is too small for a finger, or cannot be reached by scrolling, and signs that nobody can read. */
    faults: () => page.run(async () => {
      await window.planner.view.studio?.settled();
      const out = [], touch = navigator.maxTouchPoints > 0, sheet = document.querySelector('.sheet, .player'), scroller = document.querySelector('.card-body'), edge = sheet.getBoundingClientRect();
      if (edge.left < 0 || edge.top < 0 || edge.right > innerWidth + 0.5 || edge.bottom > innerHeight + 0.5) out.push('it does not fit into the window');
      if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the window');
      for (const el of sheet.querySelectorAll(':not(svg, svg *)')) {
        const { left, right, width } = el.getBoundingClientRect(), { display, position, overflowX } = getComputedStyle(el), name = `${el.tagName} ${el.className} "${el.textContent.trim().slice(0, 30)}"`;
        if (!width) continue;
        if (left < edge.left - 0.5 || right > edge.right + 0.5) out.push(`sticks out: ${name}`);
        // the words of an element are wider than the element itself
        const words = document.createRange(); words.selectNodeContents(el);
        const runsOver = [...words.getClientRects()].some(line => line.width && (line.left < left - 12 || line.right > right + 12));
        // the buttons on the small plan reach over its edge, because a finger needs more room than a wall has there
        if (runsOver && display !== 'inline' && overflowX !== 'auto' && position !== 'absolute' && !el.matches('.walls')) out.push(`runs over its edge: ${name}`);
        const field = el.closest('.val, .tick') ?? el, room = field.getBoundingClientRect();
        if (touch && el.matches('button, input, summary') && (room.width < 43.5 || room.height < 43.5)) out.push(`too small for a finger: ${name} ${Math.round(room.width)} x ${Math.round(room.height)}`);
        if (touch && el.matches('input:not([type="checkbox"], [type="range"])') && parseFloat(getComputedStyle(el).fontSize) < 16) out.push(`the phone would zoom in on it: ${name}`);
      }
      const signs = [...document.querySelectorAll('.flag b, .post')], sheets = [...document.querySelectorAll('.bar, .modes, .sheet, .player')].filter(el => getComputedStyle(el).visibility !== 'hidden');
      const meet = (one, other) => one.width && other.width && Math.min(one.right, other.right) - Math.max(one.left, other.left) > 0.5 && Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 0.5;
      for (const sign of signs) {
        const box = sign.getBoundingClientRect(), name = `the sign "${sign.textContent}"`;
        if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) out.push(`outside of the window: ${name}`);
        // with very large letters there may be no free place left for a sign
        const covered = window.larger ? [] : [...sheets, ...signs].filter(other => other !== sign && meet(box, other.getBoundingClientRect()));
        for (const other of covered) out.push(`${name} and ${other.className || `the sign "${other.textContent}"`} lie over each other`);
      }
      if (scroller) {
        scroller.scrollTop = scroller.scrollHeight;
        if (scroller.lastElementChild.getBoundingClientRect().bottom > edge.bottom + 0.5) out.push('its end cannot be reached');
        scroller.scrollTop = 0;
      }
      return out;
    }),
    /** Everything that can be seen in the 3D picture, one line for each thing, and how much the graphics chip keeps for it. */
    scene: () => page.run(async () => {
      const { studio } = window.planner.view, seen = [];
      await studio.settled();
      studio.scene.traverseVisible(({ type, name, geometry, material, matrixWorld }) => {
        if (!geometry && !type.endsWith('Light')) return;
        const paints = [material ?? []].flat().map(({ opacity }) => opacity), place = matrixWorld.elements.map(v => Math.round(v * 1000));
        seen.push([type, name, geometry?.attributes.position?.count, paints, place].join(' '));
      });
      return { seen: seen.sort(), kept: { ...studio.renderer.info.memory } };
    }),
    /** No error in the console besides the expected ones, and nothing asked from anywhere else. */
    done(expected = /^$/) {
      assert.deepEqual(page.problems.filter(problem => !expected.test(problem)), [], 'problems in the console');
      assert.deepEqual(page.requests.filter(asked => !asked.startsWith(url) && !/^(data|blob):/.test(asked)), [], 'requests to other places');
    },
  });
}

/** The question of the card as the calculation gets it. */
export const asked = ({ plan, size: [width, depth, height], room = 'living', door = entryDoors(plan)[0]?.id, upright = false, outside = {}, legs, leafOff = [] }) =>
  carryOf(plan, { item: null, name: null, size: { width, depth, height }, room }, { door, upright, outside, legs, leafOff });

/** What the calculation itself says to a question, without page, worker and picture. */
export function solved(plan, carry, lang) {
  const { problem, assumptions } = fromPlan(plan, carry), answer = solve(problem), names = namesOf(plan, homeOf(plan), lang);
  const said = explain(answer, problem.piece, lang, names, assumptions);
  return { problem, piece: problem.piece, answer, assumptions, names, said, headline: plain(said.headline) };
}

export const calculated = ({ lang, ...question }) => solved(question.plan, asked(question), lang);
