// The toilet, the basin and the others belong to the plan and not to the furniture, but people look for them in the same list. For it
// they get names as in a shop, and bodies for the small drawing.
import type { CatalogItem, Prim } from '../../furniture/catalog.ts';
import { FIXTURE_SIZES } from '../../plan/edit.ts';
import { FIXTURE_KINDS, type FixtureKind } from '../../plan/types.ts';
import { fixtureNames, type Lang } from '../../plan/words.ts';

export const isFixture = (id: string): id is FixtureKind => (FIXTURE_KINDS as readonly string[]).includes(id);

/** "Washbasin" and not "washbasin", and in Arabic without the article. */
export function fixtureName(kind: FixtureKind, lang: Lang): string {
  const name = fixtureNames[lang][kind];
  return lang === 'ar' ? name.replace(/^\u0627\u0644/, '') : name[0].toUpperCase() + name.slice(1);
}

type Body = [type: Prim['type'], mat: string, x: number, y: number, z: number, w: number, h: number, d: number, r?: number];

/** The height, and the bodies from the floor up. Metres. */
const SHAPES: Record<FixtureKind, { height: number; bodies: Body[] }> = {
  toilet: { height: 0.8, bodies: [['soft', 'ceramic-plain', 0, 0.62, -0.24, 0.38, 0.36, 0.18, 0.03], ['soft', 'ceramic-plain', 0, 0.2, 0.08, 0.28, 0.4, 0.5, 0.1], ['soft', 'ceramic-plain', 0, 0.42, 0.08, 0.38, 0.06, 0.5, 0.03], ['cyl', 'metal-brass', 0, 0.805, -0.24, 0.06, 0.02, 0.06]] },
  basin: { height: 1.08, bodies: [['box', 'ceramic-plain', 0, 0.35, 0, 0.18, 0.7, 0.18], ['soft', 'ceramic-plain', 0, 0.78, 0, 0.6, 0.16, 0.48, 0.07], ['cyl', 'metal-brass', 0, 0.96, -0.16, 0.035, 0.2, 0.035], ['box', 'metal-brass', 0, 1.05, -0.1, 0.035, 0.035, 0.16]] },
  'kitchen-sink': { height: 1.2, bodies: [['box', 'paint-charcoal', 0, 0.05, 0, 0.76, 0.1, 0.5], ['box', 'oak', -0.2, 0.48, 0, 0.39, 0.74, 0.58], ['box', 'oak', 0.2, 0.48, 0, 0.39, 0.74, 0.58], ['box', 'marble-carrara', 0, 0.88, 0, 0.8, 0.05, 0.6], ['cyl', 'metal-brushed', 0, 1.04, -0.16, 0.035, 0.28, 0.035], ['box', 'metal-brushed', 0.07, 1.17, -0.1, 0.17, 0.035, 0.035]] },
  shower: { height: 2.1, bodies: [['box', 'ceramic-plain', 0, 0.04, 0, 0.9, 0.08, 0.9], ['cyl', 'metal-brushed', 0.24, 1.25, -0.4, 0.03, 1.6, 0.03], ['box', 'metal-brushed', 0.12, 2.03, -0.3, 0.27, 0.03, 0.03], ['cyl', 'metal-brushed', 0, 1.99, -0.2, 0.24, 0.03, 0.24], ['box', 'glass-clear', -0.2, 1.08, 0.44, 0.5, 2, 0.02], ['box', 'glass-clear', 0, 0.09, 0.44, 0.9, 0.02, 0.02]] },
  bathtub: { height: 0.86, bodies: [['box', 'ceramic-plain', 0, 0.05, 0, 1.44, 0.1, 0.6], ['soft', 'ceramic-plain', 0, 0.32, 0, 1.6, 0.5, 0.7, 0.16], ['soft', 'ceramic-plain', 0, 0.56, 0, 1.7, 0.08, 0.75, 0.04], ['cyl', 'metal-brass', 0.5, 0.7, -0.3, 0.035, 0.24, 0.035], ['box', 'metal-brass', 0.42, 0.82, -0.3, 0.2, 0.035, 0.035]] },
};

/** What the small drawing of a piece asks for. */
export function shapeOf(kind: FixtureKind): CatalogItem {
  const { height, bodies } = SHAPES[kind], [width, depth] = FIXTURE_SIZES[kind];
  return {
    id: kind, names: { en: fixtureName(kind, 'en'), ar: fixtureName(kind, 'ar') }, category: 'bathroom', stand: 'floor', solid: true, resizable: false, size: [width / 100, height, depth / 100],
    build: () => bodies.map(([type, mat, x, y, z, w, h, d, r]) => ({ type, part: 'body', mat, x, y, z, w, h, d, r })),
  };
}
