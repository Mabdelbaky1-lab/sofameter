// Ten homes as people in Riyadh have them, with yards, gates, two entrances and narrow bathrooms: the picture and the walker have to be
// right in all of them, not only in the four that the page comes with.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readHome } from '../../../src/design/file.ts';
import { pushWalker, shootAtWalls, useDoors } from '../inside.mjs';

const HOMES = ['hall-with-corner', 'light-shaft', 'long-corridor', 'maids-room', 'majlis-own-entrance', 'mud-house', 'open-kitchen', 'roof-annex', 'villa-two-entrances', 'yard-and-gate'];

export default async function ({ part, open, root }) {
  for (const name of HOMES) await part('homes', `${name}: walls, windows and doors are where the plan has them, and the walker passes every open door and nothing else`, async () => {
    const page = await open(), { file } = readHome(await readFile(join(root, `tests/homes/${name}.home.json`), 'utf8'));
    await page.run(async file => {
      const { home, view: { studio } } = window.planner;
      home.getState().openHome(file);
      await studio.settled();
      // the rays test every wall up to the ceiling, and the page may tell once more how it is set
      studio.setSettings({ labels: false, walls: 'full' }); studio.setSettings = () => {};
      await studio.settled();
    }, file);
    const said = [];
    for (const [check, ...how] of [[shootAtWalls], [useDoors], [pushWalker, 60, 7]]) { const { count, wrong } = await page.run(check, ...how); assert.deepEqual(wrong, []); said.push(typeof count === 'number' ? `${count} times through a door` : Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', ')); }
    await page.done();
    return said.join('\n        ');
  });
}
