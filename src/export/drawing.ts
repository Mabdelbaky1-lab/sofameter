// The plan as a drawing (SVG): for printing, for a picture with sizes, and as a small preview of a home.
// Pure text, tested in Node. Every name from a file is escaped.
import type { Fixture, Home, Vec2 } from '../plan/home.ts';
import type { Rect } from '../plan/types.ts';
import type { Design, FurnitureItem } from '../design/types.ts';
import type { Lang } from '../plan/words.ts';
import { catalogById } from '../furniture/catalog.ts';
import { doorLeaves, leafDirection } from '../geometry/doors.ts';
import { fixtureFrame } from '../geometry/fixtures.ts';
import { metres, roomSize, squareMetres } from '../units.ts';

const COLOURS = { paper: '#ffffff', floor: '#fbfcfa', outdoor: '#edf2ee', wall: '#16302b', line: '#778c83', thing: '#dfe8e2', edge: '#778c83', text: '#16302b', soft: '#4a625b' };
type Colours = typeof COLOURS;

/** `sizes`: how long everything is, and a scale. `colours`: others than on paper, such as the ones of the page in the evening. */
export interface DrawingOptions { lang: Lang; names?: boolean; sizes?: boolean; furniture?: boolean; colours?: Partial<Colours> }

export const escapeXml = (text: string): string => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Drawing units are centimetres. */
const c = (v: number): number => Math.round(v * 1000) / 10 || 0;
const path = (corners: readonly Vec2[]): string => `M${corners.map(([x, y]) => `${c(x)} ${c(y)}`).join('L')}Z`;
const rect = ([x0, y0, x1, y1]: Rect, more: string): string => `<rect x="${c(x0)}" y="${c(y0)}" width="${c(x1 - x0)}" height="${c(y1 - y0)}" ${more}/>`;

/** About how wide a letter is, compared with its size, and the smallest letters that can be read on paper (centimetres in the home). */
const LETTER = 0.58, SMALLEST = 11;

export function planDrawing(home: Home, design: Design | null, { lang, names = true, sizes = false, furniture = true, colours }: DrawingOptions): string {
  const look = { ...COLOURS, ...colours }, [x0, y0, x1, y1] = home.bounds, [left, top, right, bottom] = withDoors(home);
  // on paper a large home is drawn smaller, but its letters have to be read as well
  const letters = Math.max(1, (x1 - x0) / 9), scale = sizes ? 0.35 + 0.2 * letters : 0, m = 0.15, n = sizes ? 0.35 + 0.4 * letters : m;
  const sheet: Rect = [Math.min(left - m, x0 - n), Math.min(top - m, y0 - n), right + m, bottom + m + scale];
  const out: string[] = [rect(sheet, `fill="${look.paper}"`)];
  for (const r of home.rooms) out.push(`<path d="${path(r.polygon)}" fill="${r.outdoor ? look.outdoor : look.floor}"/>`);
  for (const b of home.structure.blocks) if (b.kind === 'threshold') out.push(rect(b.rect, `fill="${look.floor}"`));
  for (const f of home.fixtures) out.push(drawFixture(f, look));
  if (design && furniture) {
    const isFlat = (f: FurnitureItem) => f.size[1] < 0.03, items = [...design.furniture].sort((a, b) => Number(isFlat(b)) - Number(isFlat(a)) || a.position[1] - b.position[1] || b.size[0] * b.size[2] - a.size[0] * a.size[2]);
    for (const f of items) {
      const def = catalogById.get(f.catalogId);
      if (!def || def.stand === 'ceiling') continue;
      const [w, , d] = f.size, z = def.stand === 'wall' ? 0 : -d / 2;
      const shape = def.round ? `<ellipse cx="0" cy="${c(z + d / 2)}" rx="${c(w / 2)}" ry="${c(d / 2)}"` : `<rect x="${c(-w / 2)}" y="${c(z)}" width="${c(w)}" height="${c(d)}" rx="${def.solid ? 3 : 0}"`;
      out.push(`${shape} transform="translate(${c(f.position[0])} ${c(f.position[2])}) rotate(${-f.rotationY})" fill="${isFlat(f) ? 'none' : look.thing}" stroke="${look.edge}"/>`);
    }
  }
  for (const r of home.rooms) for (const l of r.rails) if (l.visible) out.push(rect(l.rect, `fill="none" stroke="${look.wall}"`));
  for (const wall of home.structure.yard) out.push(rect(wall, `fill="${look.wall}" stroke="${look.wall}" stroke-width="0.5"`));
  for (const ring of home.structure.rings) out.push(`<path d="${path(ring.exterior)}${ring.holes.map(path).join('')}" fill="${look.wall}" fill-rule="evenodd"/>`);

  const across = (o: { axis: 'x' | 'y'; s0: number; s1: number }, a: number, b: number): Rect => (o.axis === 'x' ? [o.s0, a, o.s1, b] : [a, o.s0, b, o.s1]);
  for (const w of home.windows) {
    const mid = (w.faceA + w.faceB) / 2;
    out.push(rect(across(w, w.faceA, w.faceB), `fill="${look.paper}" stroke="${look.wall}"`), rect(across(w, mid - 0.02, mid + 0.02), `fill="none" stroke="${look.wall}"`));
  }
  for (const d of home.doors) {
    const mid = (d.faceA + d.faceB) / 2, half = (d.s0 + d.s1) / 2, panel = (s0: number, s1: number, at: number) => rect(across({ ...d, s0, s1 }, at, at + 0.04), `fill="${look.paper}" stroke="${look.wall}"`);
    if (d.kind === 'slide') out.push(...(d.leaves === 2 ? [panel(d.s0, half + 0.03, mid), panel(half - 0.03, d.s1, mid - 0.04)] : [panel(d.s0, d.s1, mid - 0.02)]));
    for (const leaf of doorLeaves(d)) {
      const [hx, hy] = leaf.hinge, open = leafDirection(leaf, 1), r = leaf.width, turn = leaf.along[0] * leaf.into[1] - leaf.along[1] * leaf.into[0] > 0 ? 1 : 0;
      const from = [hx + leaf.along[0] * r, hy + leaf.along[1] * r], to = [hx + open[0] * r, hy + open[1] * r];
      out.push(`<path d="M${c(from[0])} ${c(from[1])}A${c(r)} ${c(r)} 0 0 ${turn} ${c(to[0])} ${c(to[1])}" fill="none" stroke="${look.line}" stroke-dasharray="4 4"/>`, `<path d="M${c(hx)} ${c(hy)}L${c(to[0])} ${c(to[1])}" stroke="${look.wall}" stroke-width="3"/>`);
    }
  }

  const write = (x: number, y: number, size: number, words: string, more = ''): string => `<text x="${c(x)}" y="${c(y)}" font-size="${Math.round(size * 10) / 10}" ${more}>${escapeXml(words)}</text>`;
  // a thin white edge keeps names readable on top of furniture
  const edge = `stroke="${look.paper}" stroke-width="4" stroke-linejoin="round" paint-order="stroke"`;
  if (names) for (const r of home.rooms) {
    const [a, b, d, e] = r.labelRect.map(c), width = (d - a) * 0.92, [x, y] = r.labelPos, name = [...r.names[lang]], more = sizes ? roomSize(r, lang) : squareMetres(r.area, lang);
    // as large as the room allows; where two lines would be too small to read, the name alone
    const size = Math.min(20 * letters, width / (name.length * LETTER), width / (more.length * LETTER * 0.8), (e - b) / 2.6);
    if (size >= SMALLEST) { out.push(write(x, y - 0.02, size, name.join(''), `font-weight="600" ${edge}`), write(x, y + (size * 1.1) / 100, size * 0.8, more, `fill="${look.soft}" ${edge}`)); continue; }
    const one = Math.max(SMALLEST, Math.min(16, width / (name.length * LETTER), (e - b) / 1.4)), fits = Math.max(2, Math.floor(width / (one * LETTER)));
    out.push(write(x, y + (one * 0.35) / 100, one, name.length > fits ? `${name.slice(0, fits - 1).join('')}…` : name.join(''), `font-weight="600" ${edge}`));
  }
  if (sizes) {
    const y = y0 - 0.3, x = x0 - 0.3, tick = 0.07, line = `stroke="${look.line}"`;
    out.push(`<path d="M${c(x0)} ${c(y)}H${c(x1)}M${c(x0)} ${c(y - tick)}V${c(y + tick)}M${c(x1)} ${c(y - tick)}V${c(y + tick)}M${c(x)} ${c(y0)}V${c(y1)}M${c(x - tick)} ${c(y0)}H${c(x + tick)}M${c(x - tick)} ${c(y1)}H${c(x + tick)}" ${line}/>`,
      write((x0 + x1) / 2, y - 0.1, 18 * letters, metres(x1 - x0, lang)), write(x - 0.1, (y0 + y1) / 2, 18 * letters, metres(y1 - y0, lang), `transform="rotate(-90 ${c(x - 0.1)} ${c((y0 + y1) / 2)})"`));
  }
  if (sizes) out.push(...scaleOf(x0, bottom + 0.2, x1 - x0, letters, lang, look));
  const [a, b, d, e] = sheet.map(c);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${a} ${b} ${d - a} ${e - b}" width="${d - a}" height="${e - b}" fill="${look.text}" text-anchor="middle" direction="${lang === 'ar' ? 'rtl' : 'ltr'}" font-family="system-ui, 'Segoe UI', Tahoma, Arial, sans-serif">${out.join('')}</svg>`;
}

/** The home with all doors open: the gate of a courtyard swings out over the edge of the plan. */
function withDoors(home: Home): Rect {
  let [x0, y0, x1, y1] = home.bounds;
  for (const { hinge: [x, y], width, along, into } of home.doors.flatMap(doorLeaves)) for (const way of [along, into]) {
    x0 = Math.min(x0, x + way[0] * width); x1 = Math.max(x1, x + way[0] * width); y0 = Math.min(y0, y + way[1] * width); y1 = Math.max(y1, y + way[1] * width);
  }
  return [x0, y0, x1, y1];
}

/** The scale: a piece of tape measure with a mark every ten centimetres. */
function scaleOf(x: number, y: number, width: number, letters: number, lang: Lang, look: Colours): string[] {
  const length = [5, 3, 2, 1].find(l => l <= width / 3) ?? 1, high = 0.2 * letters, marks = Array.from({ length: length * 10 - 1 }, (_, i) => `M${c(x + (i + 1) / 10)} ${c(y)}v${c((i + 1) % 10 ? ((i + 1) % 5 ? 0.25 : 0.4) * high : high)}`);
  const said = `<text x="${c(x + length + high)}" y="${c(y + high * 0.75)}" font-size="${c(high * 0.72)}" font-weight="600">${length} ${lang === 'ar' ? 'م' : 'm'}</text>`;
  return [rect([x, y, x + length, y + high], 'fill="#ffc629"'), `<path d="${marks.join('')}" stroke="${look.wall}"/>`, said];
}

/** Simple signs in the frame of the fixture: x along the wall, y into the room. */
function drawFixture(f: Fixture, colours: Colours): string {
  const { back, width, depth, rotationY } = fixtureFrame(f), w = c(width), d = c(depth), look = `fill="${colours.thing}" stroke="${colours.edge}"`;
  const base = `<rect x="${-w / 2}" y="0" width="${w}" height="${d}" ${look}/>`, bowl = (cy: number, rx: number, ry: number) => `<ellipse cx="0" cy="${cy}" rx="${rx}" ry="${ry}" ${look}/>`;
  const shape = {
    toilet: `<rect x="${-w / 2}" y="0" width="${w}" height="${d * 0.28}" ${look}/>${bowl(d * 0.64, w * 0.4, d * 0.35)}`,
    basin: base + bowl(d * 0.55, w * 0.34, d * 0.3),
    'kitchen-sink': `${base}<rect x="${-Math.min(w * 0.4, 24)}" y="${d * 0.22}" width="${Math.min(w * 0.8, 48)}" height="${d * 0.56}" rx="4" ${look}/>`,
    shower: `${base}<path d="M${-w / 2} 0L${w / 2} ${d}M${w / 2} 0L${-w / 2} ${d}" stroke="${colours.edge}"/>`,
    bathtub: `${base}<rect x="${-w / 2 + 7}" y="7" width="${w - 14}" height="${d - 14}" rx="14" ${look}/>`,
  }[f.kind];
  return `<g transform="translate(${c(back[0])} ${c(back[1])}) rotate(${-rotationY})">${shape}</g>`;
}
