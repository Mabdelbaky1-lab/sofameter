// A whole home as one file: the plan, the ways to furnish it, and the person's own pictures and models.
//
// The plan part is read strictly (see plan/read.ts). Furniture and paint are read more kindly: what cannot be used is
// left out and named, and the home still opens. In both parts nothing from the file is used without a check.
import type { Issue, IssueCode, Plan } from '../plan/types.ts';
import { LIMITS } from '../plan/types.ts';
import type { Home } from '../plan/home.ts';
import { checkPlan, hasErrors } from '../plan/check.ts';
import { homeOf, roomAt } from '../plan/derive.ts';
import { writePlan } from '../plan/format.ts';
import { cleanText, readPlan } from '../plan/read.ts';
import { catalogById, partsOf, type CatalogItem } from '../furniture/catalog.ts';
import { surfacesOf } from '../geometry/surfaces.ts';
import { contentId, newId } from '../ids.ts';
import { materialsById } from '../materials/library.ts';
import { DESIGN_LIMITS, LIGHTING, emptyDesign, tidyItem, type Design, type FurnitureItem, type Lighting, type SurfaceAssignment, type TimeOfDay, type Vec3 } from './types.ts';

/** Data URLs by content name. */
export type Pictures = Record<string, string>;
export interface HomeFile { plan: Plan; designs: Design[]; pictures: Pictures }

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const own = (o: Obj, key: string): unknown => (Object.prototype.hasOwnProperty.call(o, key) ? o[key] : undefined);
const TIMES: TimeOfDay[] = ['day', 'evening', 'night'];
const PATTERNS = ['grid', 'brick', 'herringbone', 'planks'] as const;

// ---------- reading ----------

/**
 * Reads the text of a file, or an object that was read from one. Never throws. `file` is null when the home cannot
 * be shown; `issues` says why. Otherwise the issues are only warnings.
 */
export function readHome(source: string | unknown): { file: HomeFile | null; issues: Issue[]; plan: Plan | null } {
  const { plan, issues, rest } = readPlan(source);
  if (!plan) return { file: null, issues, plan: null };
  const found = [...issues, ...checkPlan(plan)];
  if (hasErrors(found)) return { file: null, issues: found, plan };
  const r = readDesigns(rest, homeOf(plan));
  return { file: { plan, designs: r.designs, pictures: r.pictures }, issues: [...found, ...r.issues], plan };
}

class Notes {
  issues: Issue[] = [];
  private more = 0;
  private said = new Set<string>();
  add(code: IssueCode, path: string, value?: unknown, data?: Issue['data']): undefined {
    const text = value === undefined ? undefined : cleanText(typeof value === 'string' ? value : typeof value === 'object' ? '…' : String(value), 40);
    const key = `${code}|${text ?? path}`;
    // twenty chairs of an unknown kind are one problem
    if (this.said.has(key)) return undefined;
    this.said.add(key);
    if (this.issues.length >= 20) this.more++;
    else this.issues.push({ code, level: 'warning', ids: [], path, data: { ...data, ...(text !== undefined ? { value: text } : {}) } });
    return undefined;
  }
  all(): Issue[] { return this.more ? [...this.issues, { code: 'more-problems', level: 'warning', ids: [], data: { count: this.more } }] : this.issues; }
}

/** The designs and pictures of a file, checked against the home they belong to. There is always at least one design. */
export function readDesigns(rest: { designs?: unknown; pictures?: unknown }, home: Home): { designs: Design[]; pictures: Pictures; issues: Issue[] } {
  const notes = new Notes(), names = new Map<string, string>(), pictures = readPictures(rest.pictures, notes, names);
  const list = Array.isArray(rest.designs) ? rest.designs : [];
  if (rest.designs !== undefined && !Array.isArray(rest.designs)) notes.add('left-out', 'designs');
  if (list.length > DESIGN_LIMITS.designs) notes.add('too-many', 'designs', undefined, { count: list.length, max: DESIGN_LIMITS.designs });
  const designs = list.slice(0, DESIGN_LIMITS.designs).flatMap((d, i) => (isObj(d) ? [readDesign(d, `designs[${i}]`, home, notes, names)] : (notes.add('left-out', `designs[${i}]`), [])));
  if (!designs.length) designs.push(emptyDesign(newId('d'), ''));
  // pictures that nothing uses are not kept
  const used = usedPictures(designs);
  return { designs, pictures: Object.fromEntries(Object.entries(pictures).filter(([id]) => used.has(id))), issues: notes.all() };
}

function readPictures(value: unknown, notes: Notes, names: Map<string, string>): Pictures {
  const out: Pictures = {};
  if (value === undefined) return out;
  if (!isObj(value)) { notes.add('left-out', 'pictures'); return out; }
  const entries = Object.entries(value);
  if (entries.length > DESIGN_LIMITS.pictures) notes.add('too-many', 'pictures', undefined, { count: entries.length, max: DESIGN_LIMITS.pictures });
  for (const [name, url] of entries.slice(0, DESIGN_LIMITS.pictures)) {
    if (typeof url !== 'string' || !isPicture(url)) { notes.add('bad-picture', `pictures.${cleanText(name, 40)}`, name, { max: Math.floor((DESIGN_LIMITS.pictureChars * 0.75) / 1e6) }); continue; }
    const id = contentId('p-', url);
    names.set(name, id);
    out[id] = url;
  }
  return out;
}

const KINDS: [string, string][] = [['data:image/png;base64,', 'iVBORw0KGgo'], ['data:image/jpeg;base64,', '/9j/'], ['data:image/webp;base64,', 'UklGR'], ['data:model/gltf-binary;base64,', 'Z2xUR']];
/** Only pictures and models that carry their data with them. No SVG: that could hold scripts and addresses. */
export function isPicture(url: string): boolean {
  if (url.length > DESIGN_LIMITS.pictureChars) return false;
  const kind = KINDS.find(([head]) => url.startsWith(head));
  if (!kind || !url.startsWith(kind[1], kind[0].length)) return false;
  let end = url.length;
  while (end > url.length - 2 && url[end - 1] === '=') end--;
  for (let i = kind[0].length; i < end; i++) {
    const c = url.charCodeAt(i);
    if (!((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 47 && c <= 57) || c === 43)) return false;
  }
  return true;
}
export const isModel = (url: string): boolean => url.startsWith('data:model/');

function readDesign(o: Obj, path: string, home: Home, notes: Notes, pictures: Map<string, string>): Design {
  const design = emptyDesign(newId('d'), text(own(o, 'name')));
  design.lighting = readLight(own(o, 'light'), `${path}.light`, notes);
  const doors = own(o, 'openDoors');
  if (Array.isArray(doors)) design.openDoors = [...new Set(doors.filter((id): id is string => typeof id === 'string' && (home.doorsById.get(id)?.kind ?? 'open') !== 'open'))];
  const currency = own(o, 'currency');
  if (typeof currency === 'string' && /^[A-Z]{3}$/.test(currency)) design.currency = currency;
  const known = surfacesOf(home);
  design.surfaces = readPaint(own(o, 'paint'), `${path}.paint`, notes, pictures, key => known.get(key)?.editable === true);
  const furniture = own(o, 'furniture');
  if (furniture !== undefined && !Array.isArray(furniture)) notes.add('left-out', `${path}.furniture`);
  if (Array.isArray(furniture)) {
    if (furniture.length > DESIGN_LIMITS.furniture) notes.add('too-many', `${path}.furniture`, undefined, { count: furniture.length, max: DESIGN_LIMITS.furniture });
    design.furniture = furniture.slice(0, DESIGN_LIMITS.furniture).flatMap((f, i) => readItem(f, `${path}.furniture[${i}]`, home, notes, pictures) ?? []);
  }
  return design;
}

const text = (v: unknown, max: number = LIMITS.nameLength): string => (typeof v === 'string' ? cleanText(v, max) : '');
const within = (v: unknown, min: number, max: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v || 0 : undefined);
const colour = (v: unknown): string | undefined => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : undefined);

function readLight(v: unknown, path: string, notes: Notes): Lighting {
  const time = (typeof v === 'string' ? v : isObj(v) ? own(v, 'time') ?? 'day' : v ?? 'day') as TimeOfDay;
  if (!TIMES.includes(time)) { notes.add('left-out', path); return { ...LIGHTING.day }; }
  const light = { ...LIGHTING[time] };
  if (!isObj(v)) return light;
  light.exposure = within(own(v, 'exposure'), 0.2, 3) ?? light.exposure;
  light.sunFrom = within(own(v, 'sunFrom'), 0, 360) ?? light.sunFrom;
  light.sunElevation = within(own(v, 'sunHeight'), 0, 90) ?? light.sunElevation;
  light.sunIntensity = within(own(v, 'sun'), 0, 8) ?? light.sunIntensity;
  light.skyIntensity = within(own(v, 'sky'), 0, 4) ?? light.skyIntensity;
  light.lampLevel = within(own(v, 'lampLevel'), 0, 3) ?? light.lampLevel;
  const lamps = own(v, 'lamps');
  if (typeof lamps === 'boolean') light.lamps = lamps;
  return light;
}

function readPaint(v: unknown, path: string, notes: Notes, pictures: Map<string, string>, known: (key: string) => boolean): Record<string, SurfaceAssignment> {
  const out: Record<string, SurfaceAssignment> = {};
  if (v === undefined) return out;
  if (!isObj(v)) { notes.add('left-out', path); return out; }
  let count = 0;
  for (const [key, value] of Object.entries(v)) {
    if (++count > DESIGN_LIMITS.paint) { notes.add('too-many', path, undefined, { count: Object.keys(v).length, max: DESIGN_LIMITS.paint }); break; }
    if (!known(key)) { notes.add('unknown-surface', path, key); continue; }
    const paint = readAssignment(value, `${path}.${key}`, notes, pictures);
    if (paint) out[key] = paint;
  }
  return out;
}

function readAssignment(v: unknown, path: string, notes: Notes, pictures: Map<string, string>): SurfaceAssignment | undefined {
  const id = typeof v === 'string' ? v : isObj(v) ? own(v, 'material') : undefined;
  if (typeof id !== 'string') return notes.add('left-out', path);
  if (!materialsById.has(id)) return notes.add('unknown-material', path, id);
  const paint: SurfaceAssignment = { materialId: id };
  if (!isObj(v)) return paint;
  const set = <K extends keyof SurfaceAssignment>(key: K, value: SurfaceAssignment[K] | undefined) => { if (value !== undefined) paint[key] = value; };
  const metres = (value: number | undefined) => (value === undefined ? undefined : Math.round(value * 100) / 1e4);
  set('color', colour(own(v, 'color')));
  set('roughness', within(own(v, 'roughness'), 0, 1));
  set('metalness', within(own(v, 'metalness'), 0, 1));
  set('normalIntensity', within(own(v, 'relief'), 0, 3));
  set('opacity', within(own(v, 'opacity'), 0.05, 1));
  set('scale', metres(within(own(v, 'size'), 2, 400)));
  set('rotation', within(own(v, 'turn'), -360, 360));
  set('groutWidth', metres(within(own(v, 'joint'), 0, 5)));
  set('groutColor', colour(own(v, 'jointColor')));
  const pattern = own(v, 'pattern');
  set('pattern', PATTERNS.find(p => p === pattern));
  const picture = own(v, 'picture');
  if (typeof picture === 'string' && pictures.has(picture)) {
    set('textureAssetId', pictures.get(picture));
    set('textureSize', metres(within(own(v, 'pictureWidth'), 5, 1200)));
  }
  return paint;
}

function readItem(v: unknown, path: string, home: Home, notes: Notes, pictures: Map<string, string>): FurnitureItem | undefined {
  if (!isObj(v)) return notes.add('left-out', path);
  const id = own(v, 'item'), def = typeof id === 'string' ? catalogById.get(id) : undefined;
  if (!def) return typeof id === 'string' ? notes.add('unknown-item', path, id) : notes.add('left-out', path);
  const at = own(v, 'at'), x = Array.isArray(at) ? within(at[0], -LIMITS.coordinate, LIMITS.coordinate) : undefined, y = Array.isArray(at) ? within(at[1], -LIMITS.coordinate, LIMITS.coordinate) : undefined;
  if (x === undefined || y === undefined) return notes.add('left-out', path);
  const sides = own(v, 'size'), [least, most] = DESIGN_LIMITS.side;
  let size: Vec3 = [...def.size];
  if (sides !== undefined) {
    const list = Array.isArray(sides) && sides.length === 3 ? sides.map(s => within(s, least, most)) : [];
    if (list.length === 3 && list.every(s => s !== undefined)) size = list.map(s => s! / 100) as Vec3;
    else notes.add('left-out', `${path}.size`);
  }
  const { floor, ceiling } = levels(home, x / 100, y / 100);
  const up = within(own(v, 'up'), DESIGN_LIMITS.up[0], DESIGN_LIMITS.up[1]);
  const item: FurnitureItem = {
    id: newId('f'), catalogId: def.id, position: [x / 100, def.stand === 'ceiling' ? ceiling : floor + (up !== undefined ? up / 100 : def.stand === 'wall' ? def.mount ?? 1 : 0), y / 100],
    rotationY: within(own(v, 'turn'), -360, 360) ?? 0, size,
  };
  const name = text(own(v, 'name')), notesText = text(own(v, 'notes'), DESIGN_LIMITS.notes), price = within(own(v, 'price'), 0, 1e9);
  if (name) item.name = name;
  if (notesText) item.notes = notesText;
  if (price !== undefined) item.price = Math.round(price * 100) / 100;
  if (own(v, 'locked') === true) item.locked = true;
  if (own(v, 'paint') !== undefined) {
    const parts = partsOf(def), paint = readPaint(own(v, 'paint'), `${path}.paint`, notes, pictures, key => parts.includes(key));
    if (Object.keys(paint).length) item.materials = paint;
  }
  const lamp = own(v, 'lamp');
  if (def.light && lamp === false) item.light = { on: false, intensity: def.light.intensity, kelvin: def.light.kelvin };
  if (def.light && isObj(lamp)) item.light = { on: own(lamp, 'on') !== false, intensity: within(own(lamp, 'power'), 0, 5) ?? def.light.intensity, kelvin: within(own(lamp, 'kelvin'), 1500, 9000) ?? def.light.kelvin };
  const model = own(v, 'model');
  if (def.id === 'own-model' && typeof model === 'string' && pictures.has(model)) item.modelId = pictures.get(model);
  return tidyItem(item, def.stand === 'ceiling' ? ceiling : floor);
}

/** Height of the floor and of the ceiling at a point of the plan. */
export function levels(home: Home, x: number, y: number): { floor: number; ceiling: number } {
  const room = roomAt(home, x, y);
  return { floor: room?.floorLevel ?? 0, ceiling: room?.ceiling ?? home.ceiling };
}

// ---------- writing ----------

/** The whole text of a file. */
export function writeHome({ plan, designs, pictures }: HomeFile): string {
  const home = homeOf(plan), used = usedPictures(designs), kept = Object.fromEntries(Object.entries(pictures).filter(([id]) => used.has(id)));
  return writePlan(plan, { designs: designs.map(d => designFields(d, home)), ...(Object.keys(kept).length ? { pictures: kept } : {}) });
}

/** The names of all pictures and models that some design uses. */
export function usedPictures(designs: readonly Design[]): Set<string> {
  const ids = new Set<string>(), look = (paint: Record<string, SurfaceAssignment> | undefined) => { for (const a of Object.values(paint ?? {})) if (a.textureAssetId) ids.add(a.textureAssetId); };
  for (const d of designs) { look(d.surfaces); for (const f of d.furniture) { look(f.materials); if (f.modelId) ids.add(f.modelId); } }
  return ids;
}

const cm = (metres: number): number => Math.round(metres * 100) || 0;
const short = (v: number): number => Math.round(v * 1000) / 1000 || 0;

function designFields(d: Design, home: Home): Record<string, unknown> {
  return {
    ...(d.name ? { name: d.name } : {}),
    light: lightField(d.lighting),
    ...(d.openDoors.length ? { openDoors: d.openDoors } : {}),
    ...(Object.keys(d.surfaces).length ? { paint: paintField(d.surfaces) } : {}),
    furniture: d.furniture.flatMap(f => { const def = catalogById.get(f.catalogId); return def ? [itemFields(f, def, home)] : []; }),
    ...(d.currency !== 'SAR' ? { currency: d.currency } : {}),
  };
}

function lightField(l: Lighting): unknown {
  const usual = LIGHTING[l.time];
  if ((Object.keys(usual) as (keyof Lighting)[]).every(k => usual[k] === l[k])) return l.time;
  return { time: l.time, exposure: short(l.exposure), sunFrom: short(l.sunFrom), sunHeight: short(l.sunElevation), sun: short(l.sunIntensity), sky: short(l.skyIntensity), lamps: l.lamps, lampLevel: short(l.lampLevel) };
}

const paintField = (paint: Record<string, SurfaceAssignment>): Record<string, unknown> => Object.fromEntries(Object.entries(paint).map(([key, a]) => {
  const size = (v: number | undefined) => (v === undefined ? undefined : Math.round(v * 1e4) / 100);
  const group = {
    material: a.materialId, color: a.color, roughness: a.roughness, metalness: a.metalness, relief: a.normalIntensity, opacity: a.opacity, size: size(a.scale), turn: a.rotation,
    joint: size(a.groutWidth), jointColor: a.groutColor, pattern: a.pattern, picture: a.textureAssetId, pictureWidth: size(a.textureSize),
  };
  return [key, Object.values(group).filter(v => v !== undefined).length === 1 ? a.materialId : group];
}));

function itemFields(f: FurnitureItem, def: CatalogItem, home: Home): Record<string, unknown> {
  const up = cm(f.position[1] - levels(home, f.position[0], f.position[2]).floor), usual = def.stand === 'wall' ? cm(def.mount ?? 1) : 0;
  const light = f.light, plain = def.light;
  return {
    item: f.catalogId, at: [cm(f.position[0]), cm(f.position[2])],
    ...(f.rotationY ? { turn: Math.round(f.rotationY) } : {}),
    ...(def.stand !== 'ceiling' && up !== usual ? { up: Math.max(0, up) } : {}),
    ...(f.size.some((v, i) => cm(v) !== cm(def.size[i])) ? { size: f.size.map(cm) } : {}),
    ...(f.name ? { name: f.name } : {}),
    ...(f.price !== undefined ? { price: f.price } : {}),
    ...(f.notes ? { notes: f.notes } : {}),
    ...(f.locked ? { locked: true } : {}),
    ...(f.materials && Object.keys(f.materials).length ? { paint: paintField(f.materials) } : {}),
    ...(light && plain && (!light.on || light.intensity !== plain.intensity || light.kelvin !== plain.kelvin)
      ? { lamp: !light.on && light.intensity === plain.intensity && light.kelvin === plain.kelvin ? false : { on: light.on, power: short(light.intensity), kelvin: Math.round(light.kelvin) } } : {}),
    ...(f.modelId ? { model: f.modelId } : {}),
  };
}
