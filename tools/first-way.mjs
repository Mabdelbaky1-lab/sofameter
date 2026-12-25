// Calculates the way of the sofa on the first visit and writes src/getin/first.json: node tools/first-way.mjs
// To be done again whenever the first home, its sofa or the calculation has changed; src/getin/first.test.ts fails until then.
import { writeFileSync } from 'node:fs';
import { firstWay } from '../src/getin/first-way.ts';

const way = firstWay();
writeFileSync(new URL('../src/getin/first.json', import.meta.url), `${JSON.stringify(way, null, 1)}\n`);
console.log(`The sofa gets in, with ${way.spare} cm to spare. The first picture stands at second ${way.from}.`);
