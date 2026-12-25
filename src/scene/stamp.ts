// Nobody sees from outside that a still picture is older than the home it shows. So a stamp lies beside the pictures, made from what
// they show, and a test compares it with the one of today. Only tools/stills.mjs and that test use this file, never the page.
import { existsSync, readFileSync } from 'node:fs';
import { motifOf } from '../furniture/build.ts';
import { CATALOG, catalogById } from '../furniture/catalog.ts';
import { softShape } from '../furniture/shapes.ts';
import { MATERIALS } from '../materials/library.ts';
import type { Vec3 } from '../design/types.ts';
import { openSample, SAMPLES } from '../samples/index.ts';
import { FIRST } from './first.ts';
import * as look from './look.ts';

/** The way of the sofa in the film of the first visit: the picture shows it at the gate. */
const WAY = new URL('../getin/first.json', import.meta.url);

/** A short number that changes with every one of these numbers. */
function sum(numbers: Iterable<number>): string {
  let sum = 0x811c9dc5;
  for (const n of numbers) sum = Math.imul(sum ^ n, 0x01000193);
  return (sum >>> 0).toString(16).padStart(8, '0');
}
const ofValue = (value: unknown): string => sum([...JSON.stringify(value)].map(c => c.codePointAt(0)!));

/** The form of a piece, to a tenth of a millimetre, and what it is made of. */
function form(id: string, size: Vec3, motif = 0): string {
  const parts = softShape(id, size, motif);
  if (!parts) return ofValue(catalogById.get(id)!.build(size));
  return ofValue(parts.map(({ geometry, ...stuff }) => [stuff, sum(Array.from(geometry.getAttribute('position').array, n => Math.round(n * 10_000)))]));
}

export const stampOfPieces = (): { shapes: string; look: string } => ({
  shapes: ofValue(CATALOG.map(c => form(c.id, c.size))),
  look: ofValue([look.LIGHT.day.model, look.CUT_TOP, MATERIALS]),
});

export function stampOfStills(): { home: string; camera: string; look: string; way: string | null } {
  const [design] = openSample(SAMPLES[0].id).designs;
  return {
    home: ofValue([SAMPLES[0].data, design.furniture.map(f => form(f.catalogId, f.size, motifOf(f, design.furniture)))]),
    camera: ofValue(FIRST),
    look: ofValue([look, MATERIALS]),
    way: existsSync(WAY) ? ofValue(JSON.parse(readFileSync(WAY, 'utf8'))) : null,
  };
}
