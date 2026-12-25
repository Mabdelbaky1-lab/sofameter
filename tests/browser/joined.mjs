// The parts of the page are built side by side. Each one brings a check of its own, and by that this list knows that it is there. A
// step that needs a part which is still missing is left out, and the check says so. With RELEASE=1 nothing may be missing.
import { existsSync, readFileSync } from 'node:fs';

const NEEDED = {
  engine: 'the finished 3D picture', film: '"Will it get in?" and the film of the first page', seats: 'the seats of a majlis',
  drawing: 'the tools for drawing', furnishing: 'the furniture list', menus: 'the menus and the page of a shared home',
};
const CHECKS = { engine: 'stills', film: 'getin', seats: 'majlis', drawing: 'draw', furnishing: 'furnish', menus: 'menu' };
/** Two parts can be switched off: the page also runs without them. */
const SWITCHES = { film: '../../src/getin/index.ts', seats: '../../src/majlis/index.ts' };

const file = path => new URL(path, import.meta.url);
const isThere = part => existsSync(file(`parts/${CHECKS[part]}.mjs`)) && (!SWITCHES[part] || /\bON\b[^=]*= true;/.test(readFileSync(file(SWITCHES[part]), 'utf8')));

export const missing = Object.keys(NEEDED).filter(part => !isThere(part));
if (process.env.RELEASE && missing.length) throw new Error(`Not everything is there yet: ${missing.map(part => NEEDED[part]).join(', ')}`);

/** Is this part there? */
export const has = part => { if (!NEEDED[part]) throw new Error(`No such part: ${part}`); return !missing.includes(part); };
/** For the report of a check: what was left out, or nothing. */
export const leftOut = (...parts) => { const out = parts.filter(part => !has(part)); return out.length ? `left out, because it is not there yet: ${out.map(part => NEEDED[part]).join(', ')}` : ''; };
