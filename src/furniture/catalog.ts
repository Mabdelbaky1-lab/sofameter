// The furniture. Every piece is built from simple bodies for the size it has right now, so it can be made wider
// without looking stretched. Pure data: no three.js, no browser.
import type { Names } from '../plan/home.ts';
import type { Stand } from '../plan/settle.ts';
import type { Body } from '../geometry/bodies.ts';

/** A body that belongs to a part of a piece of furniture. */
export interface Prim extends Body {
  part: string;
  /** Usual material. */
  mat: string;
  /** Glows in this colour when the lamp is on. */
  glow?: string;
}

export type FurnitureCategory = 'seating' | 'tables' | 'beds' | 'storage' | 'kitchen' | 'bathroom' | 'light' | 'decor' | 'outdoor' | 'own';

export interface CatalogItem {
  id: string;
  names: Names;
  category: FurnitureCategory;
  /** Width, height, depth in metres. */
  size: [number, number, number];
  stand: Stand;
  /** Does it stop the walker, and is it reported when it stands inside something else? */
  solid: boolean;
  resizable: boolean;
  /** Usual height of the lower edge above the floor, for things on a wall. */
  mount?: number;
  /** May stand on a table. */
  onTop?: boolean;
  /** Has a level top on which small things can stand. */
  tableTop?: boolean;
  /** Seen from above it is a circle. */
  round?: boolean;
  /** A chair that is pushed under a table is not in its way. */
  tucks?: boolean;
  /** `y` and `z`: where its light comes from, in metres above and in front of its place. `reach`: metres. `glow`: how bright its shade is,
   *  or the bulb of a lamp that shows it. */
  light?: { kelvin: number; intensity: number; y: number; z?: number; reach: number; glow?: number };
  build: (size: [number, number, number]) => Prim[];
}

export const furnitureCategories: Record<FurnitureCategory, Names> = {
  seating: { en: 'Seating', ar: 'جلوس' },
  tables: { en: 'Tables', ar: 'طاولات' },
  beds: { en: 'Beds', ar: 'أسرّة' },
  storage: { en: 'Storage', ar: 'خزائن وأرفف' },
  kitchen: { en: 'Kitchen', ar: 'مطبخ' },
  bathroom: { en: 'Bathroom', ar: 'دورة مياه' },
  light: { en: 'Lamps', ar: 'إضاءة' },
  decor: { en: 'Decoration', ar: 'ديكور' },
  outdoor: { en: 'Balcony and garden', ar: 'شرفة وحديقة' },
  own: { en: 'Your models', ar: 'مجسّماتك' },
};

/** Names of the parts that can be painted. */
export const partNames: Record<string, Names> = {
  frame: { en: 'Frame', ar: 'الهيكل' }, back: { en: 'Back', ar: 'الظهر' }, arms: { en: 'Arms', ar: 'الذراعان' },
  cushions: { en: 'Cushions', ar: 'الوسائد' }, legs: { en: 'Legs', ar: 'الأرجل' }, seat: { en: 'Seat', ar: 'المقعد' },
  base: { en: 'Base', ar: 'القاعدة' }, top: { en: 'Top', ar: 'السطح' }, drawer: { en: 'Drawer', ar: 'الدرج' },
  mattress: { en: 'Mattress', ar: 'المرتبة' }, headboard: { en: 'Headboard', ar: 'ظهر السرير' }, pillows: { en: 'Pillows', ar: 'المخدات' },
  cover: { en: 'Bed cover', ar: 'الغطاء' }, body: { en: 'Body', ar: 'الجسم' }, doors: { en: 'Doors', ar: 'الأبواب' },
  handles: { en: 'Handles', ar: 'المقابض' }, shelves: { en: 'Shelves', ar: 'الأرفف' }, books: { en: 'Books', ar: 'الكتب' },
  screen: { en: 'Screen', ar: 'الشاشة' }, splashback: { en: 'Splashback', ar: 'خلفية المغسلة' }, oven: { en: 'Oven', ar: 'الفرن' },
  basin: { en: 'Basin', ar: 'الحوض' }, glass: { en: 'Glass', ar: 'الزجاج' }, rail: { en: 'Rail', ar: 'الحامل' },
  shade: { en: 'Shade', ar: 'الغطاء' }, cord: { en: 'Cord', ar: 'السلك' }, rug: { en: 'Rug', ar: 'السجادة' },
  border: { en: 'Border', ar: 'الإطار' }, curtain: { en: 'Curtain', ar: 'الستارة' }, pot: { en: 'Pot', ar: 'الأصيص' },
  leaves: { en: 'Leaves', ar: 'الأوراق' }, soil: { en: 'Soil', ar: 'التربة' }, picture: { en: 'Picture', ar: 'اللوحة' },
};

type Size = [number, number, number];
const box = (part: string, mat: string, x: number, y: number, z: number, w: number, h: number, d: number): Prim => ({ type: 'box', part, mat, x, y, z, w, h, d });
const soft = (part: string, mat: string, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.05): Prim => ({ type: 'soft', part, mat, x, y, z, w, h, d, r });
const cyl = (part: string, mat: string, x: number, y: number, z: number, radius: number, h: number, taper = 1): Prim => ({ type: 'cyl', part, mat, x, y, z, w: radius * 2, h, d: radius * 2, r: taper });
const ball = (part: string, mat: string, x: number, y: number, z: number, w: number, h: number, d: number, turn?: Prim['turn']): Prim => ({ type: 'ball', part, mat, x, y, z, w, h, d, turn });

function legs(part: string, mat: string, w: number, d: number, h: number, inset = 0.05, t = 0.05): Prim[] {
  return [-1, 1].flatMap(sx => [-1, 1].map(sz => box(part, mat, sx * (w / 2 - inset - t / 2), h / 2, sz * (d / 2 - inset - t / 2), t, h, t)));
}

function sofa([w, h, d]: Size, armLeft = true, armRight = true, mat = 'fabric-linen'): Prim[] {
  const foot = 0.1, base = h * 0.3, seat = h * 0.52, arm = 0.17, back = 0.22;
  const inner = w - (armLeft ? arm : 0) - (armRight ? arm : 0), x0 = -w / 2 + (armLeft ? arm : 0);
  const n = Math.max(1, Math.round(inner / 0.72)), cw = inner / n;
  const out: Prim[] = [
    soft('frame', mat, 0, foot + base / 2, 0, w, base, d, 0.04),
    soft('back', mat, 0, (foot + h) / 2, -d / 2 + back / 2, w, h - foot, back, 0.07),
    ...legs('legs', 'oak', w, d, foot, 0.07, 0.045),
  ];
  if (armLeft) out.push(soft('arms', mat, -w / 2 + arm / 2, foot + (h * 0.68 - foot) / 2, 0, arm, h * 0.68 - foot, d, 0.06));
  if (armRight) out.push(soft('arms', mat, w / 2 - arm / 2, foot + (h * 0.68 - foot) / 2, 0, arm, h * 0.68 - foot, d, 0.06));
  for (let i = 0; i < n; i++) {
    const x = x0 + cw * (i + 0.5);
    out.push(soft('cushions', mat, x, (foot + base + seat) / 2 + 0.01, back / 2 + 0.01, cw - 0.012, seat - foot - base + 0.04, d - back, 0.05));
    out.push({ ...soft('cushions', mat, x, seat + (h - seat) * 0.52, -d / 2 + back + 0.06, cw - 0.03, h - seat + 0.02, 0.16, 0.07), turn: [-0.16, 0, 0] });
  }
  return out;
}

function bed([w, h, d]: Size): Prim[] {
  const base = 0.3, top = base + 0.2, n = w > 1.2 ? 2 : 1, pw = Math.min(0.72, (w - 0.12) / n);
  const out: Prim[] = [
    box('base', 'oak', 0, 0.09 + (base - 0.09) / 2, 0.03, w, base - 0.09, d - 0.06),
    soft('headboard', 'fabric-linen', 0, h / 2, -d / 2 + 0.04, w + 0.04, h, 0.08, 0.02),
    soft('mattress', 'fabric-linen', 0, base + 0.1, 0.05, w - 0.05, 0.2, d - 0.14, 0.05),
    soft('cover', 'fabric-linen', 0, top - 0.055, d * 0.16, w + 0.03, 0.18, d * 0.66, 0.06),
    ...legs('legs', 'oak', w, d - 0.06, 0.1, 0.05, 0.06),
  ];
  for (let i = 0; i < n; i++) out.push({ ...soft('pillows', 'fabric-linen', (i - (n - 1) / 2) * (w / n), top + 0.05, -d / 2 + 0.33, pw, 0.13, 0.42, 0.06), turn: [0.18, 0, 0] });
  return out;
}

function cabinet([w, h, d]: Size, mat: string, lift = 0.06, handle: string | null = 'metal-black', base = 'paint-charcoal'): Prim[] {
  const n = Math.max(1, Math.round(w / 0.55)), dw = w / n;
  const out: Prim[] = [box('body', mat, 0, lift + (h - lift) / 2, -0.01, w, h - lift, d - 0.02), box('base', base, 0, lift / 2, -0.03, w - 0.04, lift, d - 0.08)];
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + dw * (i + 0.5);
    out.push(box('doors', mat, x, lift + (h - lift) / 2, d / 2 - 0.01, dw - 0.006, h - lift - 0.012, 0.02));
    if (handle) {
      const side = n === 1 || i % 2 === 0 ? 1 : -1, tall = Math.min(0.4, (h - lift) * 0.4);
      out.push(box('handles', handle, x + side * (dw / 2 - 0.045), h > 1.4 ? 1.05 : h - 0.06 - tall / 2, d / 2 + 0.012, 0.012, tall, 0.018));
    }
  }
  return out;
}

const table = ([w, h, d]: Size, mat: string): Prim[] => [box('top', mat, 0, h - 0.018, 0, w, 0.036, d), box('frame', mat, 0, h - 0.07, 0, w - 0.16, 0.07, d - 0.16), ...legs('legs', mat, w, d, h - 0.036, 0.04, 0.055)];

/** Leaves that lean outwards from one point, in rings, and never reach beyond the size of the plant. The same plant every time. */
function foliage(y: number, spread: number, height: number, count: number): Prim[] {
  return Array.from({ length: count }, (_, i) => {
    const ring = i % 3, angle = i * 2.399, wide = spread * 0.26, long = height * (1 - ring * 0.2);
    // a round plant in a square: the tip of the leaf and half its width stay inside
    const lean = Math.asin(Math.min(0.95, ((spread / 2 - wide / 2) * [0.35, 0.75, 1][ring]) / long)), r = Math.sin(lean) * long * 0.5;
    return { ...ball('leaves', i % 2 ? 'leaf-green' : 'leaf-dark', Math.sin(angle) * r, y + Math.cos(lean) * long * 0.5, Math.cos(angle) * r, wide, long, 0.03), turn: [lean, angle, 0] as [number, number, number] };
  });
}

type Def = Omit<CatalogItem, 'id' | 'names' | 'category' | 'size' | 'build' | 'stand' | 'solid' | 'resizable'> & Partial<Pick<CatalogItem, 'stand' | 'solid' | 'resizable'>>;
const item = (id: string, en: string, ar: string, category: FurnitureCategory, size: Size, build: CatalogItem['build'], more: Def = {}): CatalogItem =>
  ({ id, names: { en, ar }, category, size, build, stand: 'floor', solid: true, resizable: true, ...more });
const onWall = (mount: number): Def => ({ stand: 'wall', solid: false, mount });
const fixed: Def = { resizable: false };

export const CATALOG: CatalogItem[] = [
  item('sofa-3', 'Sofa, 3 seats', 'كنبة ثلاثية', 'seating', [2.2, 0.82, 0.95], s => sofa(s)),
  item('sofa-2', 'Sofa, 2 seats', 'كنبة ثنائية', 'seating', [1.65, 0.82, 0.92], s => sofa(s)),
  item('sofa-l', 'Corner sofa', 'كنبة زاوية', 'seating', [2.7, 0.82, 1.75], ([w, h, d]) => {
    const deep = 0.95, wide = 0.95;
    const main = sofa([w - wide, h, deep], true, false).map(p => ({ ...p, x: p.x - wide / 2, z: p.z - (d - deep) / 2 }));
    const long: Prim[] = [
      soft('frame', 'fabric-linen', w / 2 - wide / 2, 0.1 + h * 0.15, 0, wide, h * 0.3, d, 0.04),
      soft('back', 'fabric-linen', w / 2 - wide / 2, (0.1 + h) / 2, -d / 2 + 0.11, wide, h - 0.1, 0.22, 0.07),
      soft('arms', 'fabric-linen', w / 2 - 0.085, 0.1 + (h * 0.68 - 0.1) / 2, -d / 2 + deep / 2, 0.17, h * 0.68 - 0.1, deep, 0.06),
      soft('cushions', 'fabric-linen', w / 2 - wide / 2 - 0.085, (0.1 + h * 0.82) / 2 + 0.01, 0.11, wide - 0.18, h * 0.22 - 0.06, d - 0.22, 0.05),
      { ...soft('cushions', 'fabric-linen', w / 2 - wide / 2 - 0.085, h * 0.77, -d / 2 + 0.28, wide - 0.2, h * 0.5, 0.16, 0.07), turn: [-0.16, 0, 0] },
      ...legs('legs', 'oak', wide, d, 0.1, 0.07, 0.045).map(p => ({ ...p, x: p.x + w / 2 - wide / 2 })),
    ];
    return [...main, ...long];
  }),
  item('armchair', 'Armchair', 'كنبة مفردة', 'seating', [0.82, 0.82, 0.85], s => sofa(s)),
  item('majlis', 'Floor seating', 'جلسة أرضية', 'seating', [2.4, 0.62, 0.85], ([w, h, d]) => {
    const n = Math.max(1, Math.round(w / 0.8)), cw = w / n, seat = h * 0.42, out: Prim[] = [box('base', 'walnut-dark', 0, 0.03, 0, w - 0.02, 0.06, d - 0.02), soft('frame', 'fabric-linen', 0, 0.06 + (seat - 0.06) / 2, 0, w, seat - 0.06, d, 0.05)];
    for (let i = 0; i < n; i++) out.push({ ...soft('cushions', 'fabric-sadu', -w / 2 + cw * (i + 0.5), seat + (h - seat) / 2 - 0.01, -d / 2 + 0.14, cw - 0.02, h - seat + 0.02, 0.2, 0.07), turn: [-0.14, 0, 0] });
    for (let i = 1; i < n; i++) out.push(soft('arms', 'fabric-linen', -w / 2 + cw * i, seat + 0.09, 0.06, 0.2, 0.2, 0.42, 0.06));
    return out;
  }),
  item('dining-chair', 'Dining chair', 'كرسي طعام', 'seating', [0.46, 0.84, 0.52], ([w, h, d]) => [
    soft('seat', 'fabric-linen', 0, 0.455, 0.01, w - 0.02, 0.06, d - 0.05, 0.025), { ...soft('back', 'oak', 0, 0.7, -d / 2 + 0.045, w - 0.03, h - 0.56, 0.025, 0.012), turn: [-0.12, 0, 0] },
    box('frame', 'oak', 0, 0.41, 0, w - 0.05, 0.035, d - 0.07), ...legs('legs', 'oak', w, d - 0.02, 0.42, 0.015, 0.034),
    box('legs', 'oak', -w / 2 + 0.035, 0.56, -d / 2 + 0.035, 0.03, 0.3, 0.03), box('legs', 'oak', w / 2 - 0.035, 0.56, -d / 2 + 0.035, 0.03, 0.3, 0.03)], fixed),
  item('office-chair', 'Office chair', 'كرسي مكتب', 'seating', [0.62, 1.02, 0.62], ([w, h, d]) => [
    soft('seat', 'fabric-charcoal', 0, 0.48, 0.02, w * 0.8, 0.08, d * 0.78, 0.035), { ...soft('back', 'fabric-charcoal', 0, 0.56 + (h - 0.56) / 2, -d / 2 + 0.09, w * 0.74, h - 0.58, 0.06, 0.028), turn: [-0.1, 0, 0] },
    cyl('base', 'metal-black', 0, 0.26, 0, 0.028, 0.38), box('base', 'metal-black', 0, 0.06, 0, w * 0.94, 0.03, 0.05), box('base', 'metal-black', 0, 0.06, 0, 0.05, 0.03, d * 0.94),
    ...[[-1, 0], [1, 0], [0, -1], [0, 1]].map(([x, z]) => ball('base', 'metal-black', x * w * 0.45, 0.03, z * d * 0.45, 0.06, 0.06, 0.06))], fixed),
  item('stool', 'Bar stool', 'كرسي بار', 'seating', [0.4, 0.68, 0.4], ([w, h]) => [cyl('seat', 'oak', 0, h - 0.025, 0, w / 2, 0.05), cyl('legs', 'metal-black', 0, h / 2, 0, 0.022, h - 0.05), cyl('legs', 'metal-black', 0, 0.012, 0, w / 2 - 0.02, 0.024), cyl('legs', 'metal-black', 0, 0.24, 0, w / 2 - 0.07, 0.014)], { ...fixed, round: true }),

  item('coffee-table', 'Coffee table', 'طاولة وسط', 'tables', [1.1, 0.38, 0.6], ([w, h, d]) => [box('top', 'walnut', 0, h - 0.02, 0, w, 0.04, d), box('shelves', 'walnut', 0, 0.12, 0, w - 0.12, 0.02, d - 0.12), ...legs('legs', 'walnut', w, d, h - 0.04, 0.03, 0.045)]),
  item('coffee-table-round', 'Round coffee table', 'طاولة وسط دائرية', 'tables', [0.85, 0.36, 0.85], ([w, h, d]) => {
    // the small one is the brass tray of a majlis, the large one a block of stone
    const [top, legs] = Math.min(w, d) < 0.7 ? ['metal-brass', 'walnut'] : ['stone-travertine', 'stone-travertine'];
    return [cyl('top', top, 0, h - 0.015, 0, Math.min(w, d) / 2, 0.03), cyl('legs', legs, 0, h / 2 - 0.015, 0, Math.min(w, d) * 0.3, h - 0.03, 0.75)];
  }, { round: true }),
  item('dining-table', 'Dining table', 'طاولة طعام', 'tables', [1.6, 0.75, 0.9], s => table(s, 'oak')),
  item('dining-table-round', 'Round dining table', 'طاولة طعام دائرية', 'tables', [1.1, 0.75, 1.1], ([w, h, d]) => { const r = Math.min(w, d) / 2; return [cyl('top', 'oak', 0, h - 0.018, 0, r, 0.036), cyl('legs', 'oak', 0, h / 2, 0, r * 0.13, h - 0.04), cyl('legs', 'oak', 0, 0.015, 0, r * 0.55, 0.03)]; }, { round: true }),
  item('desk', 'Desk', 'طاولة مكتب', 'tables', [1.4, 0.74, 0.65], ([w, h, d]) => [box('top', 'oak', 0, h - 0.018, 0, w, 0.036, d), box('legs', 'oak', -w / 2 + 0.03, h / 2 - 0.018, 0, 0.035, h - 0.036, d - 0.08), box('legs', 'oak', w / 2 - 0.03, h / 2 - 0.018, 0, 0.035, h - 0.036, d - 0.08), box('drawer', 'oak', w / 2 - 0.27, h - 0.1, -0.02, 0.42, 0.13, d - 0.12)]),
  item('side-table', 'Side table', 'طاولة جانبية', 'tables', [0.45, 0.5, 0.45], ([w, h]) => [cyl('top', 'oak', 0, h - 0.012, 0, w / 2, 0.024), cyl('legs', 'metal-black', 0, h / 2, 0, 0.016, h - 0.024), cyl('legs', 'metal-black', 0, 0.008, 0, w / 2 - 0.06, 0.016)], { round: true }),

  item('bed-single', 'Single bed', 'سرير مفرد', 'beds', [0.95, 1.0, 2.05], bed),
  item('bed-double', 'Double bed', 'سرير مزدوج', 'beds', [1.6, 1.05, 2.1], bed),
  item('bed-king', 'King-size bed', 'سرير كينج', 'beds', [1.85, 1.1, 2.15], bed),
  item('nightstand', 'Bedside table', 'كومودينو', 'beds', [0.48, 0.5, 0.4], ([w, h, d]) => [box('body', 'oak', 0, 0.12 + (h - 0.12) / 2, 0, w, h - 0.12, d - 0.02), box('doors', 'oak', 0, 0.12 + (h - 0.12) * 0.27, d / 2 - 0.005, w - 0.03, (h - 0.12) * 0.44, 0.015), box('doors', 'oak', 0, 0.12 + (h - 0.12) * 0.74, d / 2 - 0.005, w - 0.03, (h - 0.12) * 0.44, 0.015), ...legs('legs', 'oak', w, d, 0.12, 0.03, 0.035)]),
  item('cot', 'Child’s cot', 'سرير أطفال', 'beds', [0.7, 0.95, 1.3], ([w, h, d]) => {
    const out: Prim[] = [soft('mattress', 'paint-white', 0, 0.42, 0, w - 0.08, 0.12, d - 0.08, 0.04), box('base', 'paint-white', 0, 0.34, 0, w - 0.04, 0.04, d - 0.04), ...legs('legs', 'paint-white', w, d, h, 0, 0.04)];
    for (const x of [-1, 1]) { out.push(box('frame', 'paint-white', x * (w / 2 - 0.02), h - 0.02, 0, 0.03, 0.04, d - 0.06)); const n = Math.round(d / 0.1); for (let i = 1; i < n; i++) out.push(box('frame', 'paint-white', x * (w / 2 - 0.02), (0.36 + h) / 2, -d / 2 + (d / n) * i, 0.015, h - 0.38, 0.015)); }
    for (const z of [-1, 1]) out.push(box('headboard', 'paint-white', 0, (0.36 + h) / 2, z * (d / 2 - 0.02), w - 0.06, h - 0.36, 0.02));
    return out;
  }),

  item('wardrobe-2', 'Wardrobe', 'دولاب', 'storage', [1.2, 2.2, 0.6], s => cabinet(s, 'paint-white', 0.06, 'oak', 'paint-white')),
  item('wardrobe-3', 'Large wardrobe', 'دولاب كبير', 'storage', [2.4, 2.3, 0.6], s => cabinet(s, 'paint-white', 0.06, 'oak', 'paint-white')),
  item('chest', 'Chest of drawers', 'خزانة أدراج', 'storage', [1.0, 0.82, 0.48], ([w, h, d]) => { const n = Math.max(2, Math.round((h - 0.1) / 0.24)), dh = (h - 0.1) / n; return [box('body', 'oak', 0, 0.1 + (h - 0.1) / 2, -0.01, w, h - 0.1, d - 0.02), ...legs('legs', 'oak', w, d, 0.1, 0.03, 0.04), ...Array.from({ length: n }, (_, i) => box('doors', 'oak', 0, 0.1 + dh * (i + 0.5), d / 2 - 0.01, w - 0.03, dh - 0.015, 0.02)), ...Array.from({ length: n }, (_, i) => box('handles', 'metal-brass', 0, 0.1 + dh * (i + 0.5), d / 2 + 0.012, 0.14, 0.012, 0.018))]; }),
  item('bookshelf', 'Bookcase', 'مكتبة كتب', 'storage', [0.9, 1.95, 0.32], ([w, h, d]) => {
    const out: Prim[] = [box('frame', 'oak', -w / 2 + 0.012, h / 2, 0, 0.024, h, d), box('frame', 'oak', w / 2 - 0.012, h / 2, 0, 0.024, h, d), box('frame', 'oak', 0, h / 2, -d / 2 + 0.006, w - 0.03, h, 0.012)];
    const n = Math.max(2, Math.round(h / 0.36)), step = (h - 0.024) / n;
    for (let i = 0; i <= n; i++) out.push(box('shelves', 'oak', 0, 0.012 + step * i, 0, w - 0.04, 0.024, d - 0.01));
    for (let i = 0; i < n; i++) { let x = -w / 2 + 0.05 + (i % 3) * 0.09; for (let k = 0; x < w / 2 - 0.12 - ((i + 1) % 3) * 0.16; k++) { const t = 0.022 + ((i * 7 + k * 5) % 4) * 0.009, tall = Math.min(step - 0.06, 0.19 + ((i * 3 + k * 11) % 5) * 0.018); out.push(box('books', 'paint-white', x + t / 2, 0.024 + step * i + tall / 2, 0.01, t - 0.002, tall, d * 0.62)); x += t; } }
    return out;
  }),
  item('sideboard', 'Sideboard', 'بوفيه', 'storage', [1.6, 0.75, 0.42], s => cabinet(s, 'walnut', 0.12, null)),
  item('tv-unit', 'TV unit', 'طاولة تلفزيون', 'storage', [1.8, 1.3, 0.4], ([w, h, d]) => { const low = 0.42, tw = Math.min(w * 0.82, (h - low - 0.06) * 1.78); return [...cabinet([w, low, d], 'oak', 0.08, null, 'oak'), box('screen', 'metal-black', 0, low + 0.03, -0.04, 0.4, 0.02, 0.2), box('screen', 'metal-black', 0, low + 0.06 + (h - low - 0.06) / 2, -0.04, tw, h - low - 0.06, 0.035)]; }),
  item('wall-shelf', 'Wall shelf', 'رف جداري', 'storage', [0.9, 0.03, 0.22], ([w, h, d]) => [box('shelves', 'oak', 0, h / 2, d / 2, w, h, d)], onWall(1.45)),
  item('shoe-cabinet', 'Shoe cabinet', 'خزانة أحذية', 'storage', [0.9, 1.05, 0.28], s => cabinet(s, 'oak')),
  item('coat-rack', 'Coat hooks', 'علّاقة ملابس', 'storage', [0.8, 0.12, 0.08], ([w, h, d]) => [box('rail', 'oak', 0, h / 2, 0.01, w, h, 0.02), ...Array.from({ length: Math.max(3, Math.round(w / 0.17)) }, (_, i, n = Math.max(3, Math.round(w / 0.17))) => box('handles', 'metal-black', -w / 2 + (w / n) * (i + 0.5), h * 0.4, d / 2, 0.015, 0.015, d))], onWall(1.65)),

  item('base-cabinet', 'Kitchen cabinet', 'خزانة مطبخ سفلية', 'kitchen', [0.6, 0.9, 0.62], ([w, h, d]) => [...cabinet([w, h - 0.035, d - 0.02], 'paint-white', 0.1, 'metal-brass'), box('top', 'marble-carrara', 0, h - 0.018, 0, w, 0.036, d)]),
  item('base-cabinet-wide', 'Kitchen counter', 'وحدة مطبخ سفلية', 'kitchen', [1.8, 0.9, 0.62], ([w, h, d]) => [...cabinet([w, h - 0.035, d - 0.02], 'paint-white', 0.1, 'metal-brass'), box('top', 'marble-carrara', 0, h - 0.018, 0, w, 0.036, d), box('splashback', 'ceramic-subway', 0, h + 0.28, -d / 2 + 0.006, w, 0.56, 0.012)]),
  item('island', 'Kitchen island', 'جزيرة مطبخ', 'kitchen', [1.6, 0.92, 0.85], ([w, h, d]) => [...cabinet([w - 0.1, h - 0.045, d - 0.25], 'paint-sage', 0.1, 'metal-brass').map(p => ({ ...p, z: p.z - 0.08 })), box('top', 'marble-carrara', 0, h - 0.022, 0, w, 0.044, d)]),
  item('wall-cabinet', 'Upper cabinet', 'خزانة مطبخ علوية', 'kitchen', [1.2, 0.7, 0.34], ([w, h, d]) => cabinet([w, h, d], 'paint-white', 0.001, null).map(p => ({ ...p, z: p.z + d / 2 })), onWall(1.48)),
  item('tall-cabinet', 'Tall cabinet', 'خزانة مطبخ طويلة', 'kitchen', [0.6, 2.15, 0.62], s => cabinet(s, 'paint-white', 0.1, 'metal-brass')),
  item('fridge', 'Fridge', 'ثلاجة', 'kitchen', [0.7, 1.85, 0.7], ([w, h, d]) => [box('body', 'ceramic-plain', 0, h / 2, -0.015, w, h, d - 0.03), box('doors', 'ceramic-plain', 0, h * 0.68, d / 2 - 0.015, w - 0.01, h * 0.62, 0.03), box('doors', 'ceramic-plain', 0, h * 0.185, d / 2 - 0.015, w - 0.01, h * 0.35, 0.03), box('handles', 'metal-brass', w / 2 - 0.06, h * 0.62, d / 2 + 0.012, 0.018, h * 0.3, 0.022), box('handles', 'metal-brass', w / 2 - 0.06, h * 0.26, d / 2 + 0.012, 0.018, h * 0.14, 0.022)], fixed),
  item('cooker', 'Cooker', 'فرن مع موقد', 'kitchen', [0.6, 0.9, 0.62], ([w, h, d]) => [box('body', 'metal-brushed', 0, h / 2, -0.01, w, h - 0.01, d - 0.02), box('oven', 'metal-black', 0, h * 0.42, d / 2 - 0.005, w - 0.06, h * 0.5, 0.012), box('handles', 'metal-brushed', 0, h * 0.7, d / 2 + 0.02, w - 0.12, 0.018, 0.02), box('top', 'metal-black', 0, h, 0, w - 0.02, 0.012, d - 0.03), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => cyl('oven', 'metal-black', x * w * 0.23, h + 0.012, z * d * 0.22, 0.075, 0.014))], fixed),
  item('range-hood', 'Cooker hood', 'شفاط مطبخ', 'kitchen', [0.6, 0.7, 0.45], ([w, h, d]) => [box('body', 'metal-brushed', 0, 0.04, d / 2, w, 0.08, d), box('body', 'metal-brushed', 0, 0.08 + (h - 0.08) / 2, 0.14, 0.26, h - 0.08, 0.26)], { ...onWall(1.6), resizable: false }),
  item('washing-machine', 'Washing machine', 'غسالة', 'kitchen', [0.6, 0.85, 0.6], ([w, h, d]) => [box('body', 'ceramic-plain', 0, h / 2, 0, w, h, d), { ...cyl('doors', 'metal-black', 0, h * 0.46, d / 2 + 0.005, 0.19, 0.03), turn: [Math.PI / 2, 0, 0] }, { ...cyl('glass', 'glass-smoked', 0, h * 0.46, d / 2 + 0.014, 0.15, 0.03), turn: [Math.PI / 2, 0, 0] }, box('handles', 'metal-black', w * 0.2, h - 0.07, d / 2 + 0.002, 0.18, 0.05, 0.004)], fixed),

  item('vanity', 'Basin with cabinet', 'مغسلة بخزانة', 'bathroom', [0.8, 0.86, 0.48], ([w, h, d]) => [...cabinet([w, h - 0.16, d], 'oak', 0.12, null), box('top', 'ceramic-plain', 0, h - 0.13, 0, w, 0.05, d), cyl('basin', 'ceramic-plain', 0, h - 0.05, 0.03, Math.min(0.21, d * 0.38), 0.11, 1.15), cyl('handles', 'metal-brass', 0, h + 0.02, -d / 2 + 0.07, 0.012, 0.26), box('handles', 'metal-brass', 0, h + 0.14, -d / 2 + 0.12, 0.02, 0.016, 0.12)]),
  item('mirror', 'Mirror', 'مرآة', 'bathroom', [0.7, 0.9, 0.03], ([w, h, d]) => [box('frame', 'metal-brass', 0, h / 2, d / 2, w, h, d), box('glass', 'mirror', 0, h / 2, d + 0.001, w - 0.03, h - 0.03, 0.004)], onWall(1.1)),
  item('towel-rail', 'Towel rail', 'حامل مناشف', 'bathroom', [0.6, 0.45, 0.1], ([w, h, d]) => [box('rail', 'metal-brushed', 0, h - 0.012, d - 0.012, w, 0.022, 0.022), box('rail', 'metal-brushed', -w / 2 + 0.015, h - 0.012, d / 2, 0.02, 0.02, d), box('rail', 'metal-brushed', w / 2 - 0.015, h - 0.012, d / 2, 0.02, 0.02, d), soft('curtain', 'carpet-cream', -w * 0.08, h * 0.52, d - 0.012, w * 0.55, h * 0.92, 0.03, 0.012)], { ...onWall(0.85), resizable: false }),

  item('floor-lamp', 'Floor lamp', 'أباجورة أرضية', 'light', [0.42, 1.6, 0.42], ([w, h]) => [cyl('base', 'metal-black', 0, 0.012, 0, w * 0.36, 0.024), cyl('base', 'metal-black', 0, h * 0.42, 0, 0.011, h * 0.82), { ...cyl('shade', 'fabric-linen', 0, h - 0.15, 0, w / 2, 0.3, 0.78), glow: '#ffdca8' }], { ...fixed, round: true, light: { kelvin: 2900, intensity: 1.04, y: 1.48, reach: 5.2 } }),
  item('pendant', 'Pendant lamp', 'مصباح معلّق', 'light', [0.42, 0.9, 0.42], ([w, h]) => [cyl('cord', 'metal-black', 0, -(h - 0.22) / 2, 0, 0.004, h - 0.22), cyl('cord', 'metal-black', 0, -0.012, 0, 0.05, 0.024), { ...cyl('shade', 'fabric-linen', 0, -h + 0.12, 0, w / 2, 0.22, 0.35), glow: '#ffcf8a' }], { round: true, stand: 'ceiling', solid: false, resizable: false, light: { kelvin: 2900, intensity: 0.9, y: -1.1, reach: 5, glow: 6 } }),
  item('ceiling-light', 'Ceiling light', 'مصباح سقف', 'light', [0.45, 0.08, 0.45], ([w, h]) => [{ ...cyl('shade', 'ceramic-plain', 0, -h / 2, 0, w / 2, h), glow: '#ffeed2' }], { round: true, stand: 'ceiling', solid: false, resizable: false, light: { kelvin: 3000, intensity: 1, y: -0.22, reach: 5 } }),
  item('wall-light', 'Wall lamp', 'مصباح جداري', 'light', [0.16, 0.26, 0.14], ([w, h, d]) => [box('base', 'metal-brass', 0, h / 2, 0.01, w * 0.5, h * 0.5, 0.02), { ...cyl('shade', 'ceramic-plain', 0, h / 2, d / 2 + 0.01, w / 2 - 0.01, h, 0.8), glow: '#ffdca8' }], { ...onWall(1.6), resizable: false, light: { kelvin: 2900, intensity: 0.42, y: 0.13, z: 0.2, reach: 3.4 } }),
  item('table-lamp', 'Table lamp', 'أباجورة طاولة', 'light', [0.28, 0.46, 0.28], ([w, h]) => [cyl('base', 'ceramic-plain', 0, h * 0.24, 0, w * 0.24, h * 0.46, 0.55), { ...cyl('shade', 'fabric-linen', 0, h * 0.74, 0, w / 2, h * 0.52, 0.72), glow: '#ffdca8' }], { round: true, solid: false, resizable: false, onTop: true, light: { kelvin: 2900, intensity: 0.42, y: 0.34, reach: 3.4 } }),

  item('rug', 'Rug', 'سجادة', 'decor', [2.0, 0.01, 1.4], ([w, h, d]) => [box('rug', 'carpet-cream', 0, h / 2, 0, w, h, d), ...[-1, 1].flatMap(s => [box('border', 'carpet-grey', 0, h / 2 + 0.001, s * (d / 2 - 0.09), w - 0.12, h, 0.03), box('border', 'carpet-grey', s * (w / 2 - 0.09), h / 2 + 0.001, 0, 0.03, h, d - 0.12)])], { solid: false }),
  item('curtain', 'Curtains', 'ستارة', 'decor', [1.8, 2.4, 0.12], ([w, h, d]) => {
    const out: Prim[] = [cyl('rail', 'metal-black', 0, h - 0.015, d / 2, 0.012, w + 0.08)];
    out[0].turn = [0, 0, Math.PI / 2];
    // drawn back to both sides, so the window stays free
    const wide = w * 0.24, n = Math.max(3, Math.round(wide / 0.07));
    for (const side of [-1, 1]) for (let i = 0; i < n; i++) out.push(soft('curtain', 'fabric-linen', side * (w / 2 - (i + 0.5) * (wide / n)), (h - 0.03) / 2 + 0.01, d / 2 + (i % 2 ? 0.018 : -0.018), wide / n + 0.012, h - 0.05, 0.045, 0.018));
    return out;
  }, onWall(0.02)),
  item('art-frame', 'Picture', 'لوحة', 'decor', [0.7, 0.9, 0.03], ([w, h, d]) => [box('frame', 'oak', 0, h / 2, d / 2, w, h, d), box('border', 'ceramic-plain', 0, h / 2, d, w - 0.04, h - 0.04, 0.004), box('picture', 'paint-terracotta', -w * 0.08, h * 0.44, d + 0.003, w * 0.42, h * 0.42, 0.002), box('picture', 'paint-terracotta', w * 0.12, h * 0.6, d + 0.004, w * 0.36, h * 0.36, 0.002)], onWall(1.2)),
  item('plant', 'Plant', 'نبتة', 'decor', [0.7, 1.25, 0.7], ([w, h]) => [cyl('pot', 'ceramic-plain', 0, 0.17, 0, w * 0.2, 0.34, 1.25), cyl('soil', 'paint-charcoal', 0, 0.335, 0, w * 0.23, 0.01), ...foliage(0.3, w, h - 0.3, 18)], { ...fixed, round: true }),
  item('plant-small', 'Small plant', 'نبتة صغيرة', 'decor', [0.24, 0.36, 0.24], ([w, h]) => [cyl('pot', 'paint-terracotta', 0, 0.06, 0, w * 0.25, 0.12, 1.25), ...foliage(0.1, w, h - 0.1, 10)], { ...fixed, round: true, solid: false, onTop: true }),

  item('outdoor-chair', 'Outdoor chair', 'كرسي خارجي', 'outdoor', [0.58, 0.78, 0.62], ([w, h, d]) => [soft('seat', 'fabric-linen', 0, 0.4, 0.02, w - 0.08, 0.07, d - 0.1, 0.03), { ...soft('back', 'fabric-linen', 0, 0.44 + (h - 0.44) / 2, -d / 2 + 0.08, w - 0.08, h - 0.44, 0.06, 0.028), turn: [-0.18, 0, 0] }, ...legs('legs', 'metal-black', w, d, 0.36, 0.01, 0.022), box('arms', 'metal-black', -w / 2 + 0.02, 0.58, 0, 0.022, 0.022, d - 0.04), box('arms', 'metal-black', w / 2 - 0.02, 0.58, 0, 0.022, 0.022, d - 0.04), ...legs('arms', 'metal-black', w, d, 0.58, 0.01, 0.02)], fixed),
  item('outdoor-table', 'Outdoor table', 'طاولة خارجية', 'outdoor', [0.65, 0.7, 0.65], ([w, h]) => [cyl('top', 'metal-black', 0, h - 0.012, 0, w / 2, 0.024), cyl('legs', 'metal-black', 0, h / 2, 0, 0.018, h - 0.024), cyl('legs', 'metal-black', 0, 0.01, 0, w / 2 - 0.09, 0.02)], { round: true }),
  item('planter', 'Plant box', 'حوض زرع', 'outdoor', [0.9, 0.75, 0.32], ([w, h, d]) => { const n = Math.max(2, Math.round(w / 0.28)), pot = Math.min(0.42, h * 0.55); return [box('pot', 'paint-terracotta', 0, pot / 2, 0, w, pot, d), box('soil', 'paint-charcoal', 0, pot, 0, w - 0.04, 0.01, d - 0.04), ...Array.from({ length: n }, (_, i) => foliage(pot, d, h - pot, 7).map(p => ({ ...p, x: p.x - w / 2 + (w / n) * (i + 0.5) }))).flat()]; }),

  item('own-model', 'Your 3D model', 'مجسّمك ثلاثي الأبعاد', 'own', [1, 1, 1], ([w, h, d]) => [box('body', 'paint-warm-grey', 0, h / 2, 0, w, h, d)]),
];

for (const c of CATALOG) if (/chair$|^stool$/.test(c.id) && c.id !== 'armchair') c.tucks = true;
for (const c of CATALOG) if (/table|^desk|^nightstand|^chest|^sideboard|^shoe-cabinet|^base-cabinet|^island/.test(c.id) && c.id !== 'table-lamp') c.tableTop = true;

export const catalogById = new Map(CATALOG.map(c => [c.id, c]));
/** Where a piece stands. Unknown pieces stand on the floor. */
export const standOf = (thing: { catalogId: string }): Stand => catalogById.get(thing.catalogId)?.stand ?? 'floor';
/** The parts of a piece that can be painted, in the order they are built. */
export const partsOf = (def: CatalogItem): string[] => [...new Set(def.build(def.size).map(p => p.part))];
