// Reads a plan from a file. The file may be damaged, written by hand or made to do harm, so nothing in it is
// trusted: known fields are copied one by one into new objects, everything else is left out.
import type { Issue, IssueCode, Plan, PlanCheck, PlanDoor, PlanFixture, PlanRoom, PlanStart, PlanWindow, Point } from './types.ts';
import { DOOR_KINDS, FIXTURE_KINDS, LIMITS, PLAN_FORMAT, PLAN_VERSION, ROOM_USES, SIDES } from './types.ts';
import { cleanOutline, samePoint } from './outline.ts';

export interface ReadResult {
  /** The plan, or null when something in the file cannot be read. Check it with checkPlan() before using it. */
  plan: Plan | null;
  issues: Issue[];
  /** Fields that belong to other parts of the app and still have to be checked there. */
  rest: { designs?: unknown; pictures?: unknown };
}

type Obj = Record<string, unknown>;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const MAX_ISSUES = 40;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Only the object's own fields: "constructor" and friends are not fields of a file. */
const field = (o: Obj, key: string): unknown => (Object.prototype.hasOwnProperty.call(o, key) ? o[key] : undefined);
/** A value from the file, short enough to repeat in a message. */
const shown = (v: unknown): string => {
  if (typeof v === 'string') return cleanText(v, 40);
  return Array.isArray(v) ? '[…]' : typeof v === 'object' && v !== null ? '{…}' : String(v).slice(0, 40);
};

/** Plain, short, single-line text: no control characters and no characters that turn the writing direction around. */
export function cleanText(text: string, max: number = LIMITS.nameLength): string {
  const plain = text.slice(0, 4000).normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/[\u202a-\u202e\u2066-\u2069\ufeff\ufff9-\ufffb]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(plain).slice(0, max).join('').trim();
}

class Reader {
  issues: Issue[] = [];
  skipped = 0;

  add(code: IssueCode, path: string, data?: Issue['data'], level: Issue['level'] = 'error', ids: string[] = []): void {
    if (this.issues.length >= MAX_ISSUES) { this.skipped++; return; }
    this.issues.push({ code, level, ids, path, data });
  }

  whole(o: Obj, key: string, path: string, min: number, max: number, fallback?: number): number {
    const v = field(o, key), at = path ? `${path}.${key}` : key;
    if (v === undefined) {
      if (fallback !== undefined) return fallback;
      this.add('missing', at); return min;
    }
    return this.number(v, at, min, max);
  }

  number(v: unknown, path: string, min: number, max: number): number {
    if (typeof v !== 'number' || !Number.isFinite(v)) { this.add('wrong-type', path, { expected: 'number' }); return min; }
    if (!Number.isInteger(v)) { this.add('not-whole', path, { value: v }); return min; }
    if (v < min || v > max) { this.add('out-of-range', path, { value: v, min, max }); return min; }
    return v === 0 ? 0 : v; // never -0
  }

  point(v: unknown, path: string, min: number = -LIMITS.coordinate, max: number = LIMITS.coordinate): Point {
    if (!Array.isArray(v) || v.length !== 2) { this.add(v === undefined ? 'missing' : 'wrong-type', path, { expected: 'point' }); return [min, min]; }
    return [this.number(v[0], `${path}[0]`, min, max), this.number(v[1], `${path}[1]`, min, max)];
  }

  choice<T extends string>(o: Obj, key: string, path: string, choices: readonly T[], fallback?: T): T {
    const v = field(o, key);
    if (v === undefined && fallback !== undefined) return fallback;
    if (v === undefined) { this.add('missing', `${path}.${key}`); return choices[0]; }
    if (typeof v !== 'string' || !choices.includes(v as T)) {
      this.add('unknown-choice', `${path}.${key}`, { value: shown(v), choices: choices.join(', ') }); return choices[0];
    }
    return v as T;
  }

  text(o: Obj, key: string, path: string): string {
    const v = field(o, key);
    if (v === undefined || v === null) return '';
    if (typeof v !== 'string') { this.add('wrong-type', path ? `${path}.${key}` : key, { expected: 'text' }); return ''; }
    return cleanText(v);
  }

  list(o: Obj, key: string, max: number, required = false): Obj[] {
    const v = field(o, key);
    if (v === undefined && !required) return [];
    if (!Array.isArray(v)) { this.add(v === undefined ? 'missing' : 'wrong-type', key, { expected: 'list' }); return []; }
    if (v.length > max) { this.add('too-many', key, { count: v.length, max }); return []; }
    return v.filter((entry, i): entry is Obj => {
      if (isObj(entry)) return true;
      this.add('wrong-type', `${key}[${i}]`, { expected: 'object' }); return false;
    });
  }

  /** Tells people about typing mistakes such as "cieling" instead of dropping them silently. */
  known(o: Obj, path: string, keys: string[]): void {
    for (const key of Object.keys(o)) if (!keys.includes(key)) {
      this.add('unknown-field', path ? `${path}.${shown(key)}` : shown(key), undefined, 'warning');
    }
  }
}

/** Reads the text of a file, or an object that was already read from one. Never throws. */
export function readPlan(source: string | unknown): ReadResult {
  const fail = (code: IssueCode, data?: Issue['data']): ReadResult => ({ plan: null, issues: [{ code, level: 'error', ids: [], data }], rest: {} });
  let value: unknown = source;
  if (typeof source === 'string') {
    if (source.length > LIMITS.fileChars) return fail('too-big', { size: Math.round(source.length / 1e6), max: LIMITS.fileChars / 1e6 });
    try { value = JSON.parse(source.replace(/^\ufeff/, '')); } catch { return fail('not-json'); }
  }
  if (!isObj(value) || field(value, 'format') !== PLAN_FORMAT) return fail('not-a-plan');
  const version = field(value, 'version');
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return fail('no-version');
  if (version > PLAN_VERSION) return fail('newer-version', { found: version, known: PLAN_VERSION });
  // A future version 2 would turn older files into the current shape here, step by step.

  const r = new Reader();
  const unit = field(value, 'unit');
  if (unit !== undefined && unit !== 'cm') r.add('unknown-choice', 'unit', { value: shown(unit), choices: 'cm' });
  r.known(value, '', ['format', 'version', 'unit', 'name', 'ceiling', 'walls', 'rooms', 'doors', 'windows', 'fixtures', 'checks', 'start', 'designs', 'pictures']);

  let walls = field(value, 'walls');
  if (walls !== undefined && !isObj(walls)) { r.add('wrong-type', 'walls', { expected: 'object' }); walls = undefined; }
  const w = (walls ?? {}) as Obj;
  r.known(w, 'walls', ['outer', 'inner']);

  const plan: Plan = {
    name: r.text(value, 'name', ''),
    ceiling: r.whole(value, 'ceiling', '', LIMITS.ceiling[0], LIMITS.ceiling[1], 270),
    walls: {
      outer: r.whole(w, 'outer', 'walls', LIMITS.wall[0], LIMITS.wall[1], 20),
      inner: r.whole(w, 'inner', 'walls', LIMITS.wall[0], LIMITS.wall[1], 10),
    },
    rooms: r.list(value, 'rooms', LIMITS.rooms, true).map((o, i) => readRoom(r, o, `rooms[${i}]`)),
    doors: r.list(value, 'doors', LIMITS.openings).map((o, i) => readDoor(r, o, `doors[${i}]`)),
    windows: r.list(value, 'windows', LIMITS.openings).map((o, i) => readWindow(r, o, `windows[${i}]`)),
    fixtures: r.list(value, 'fixtures', LIMITS.fixtures).map((o, i) => readFixture(r, o, `fixtures[${i}]`)),
  };
  const checks = readChecks(r, field(value, 'checks'));
  if (checks.length) plan.checks = checks;
  const corners = plan.rooms.reduce((sum, room) => sum + room.corners.length, 0);
  if (corners > LIMITS.allCorners) r.add('too-many', 'rooms[].corners', { count: corners, max: LIMITS.allCorners });
  const start = field(value, 'start');
  if (start !== undefined) {
    if (isObj(start)) plan.start = readStart(r, start);
    else r.add('wrong-type', 'start', { expected: 'object' });
  }
  giveIds(r, plan);
  if (r.skipped > 0) r.issues.push({ code: 'more-problems', level: 'warning', ids: [], data: { count: r.skipped } });

  const broken = r.issues.some(i => i.level === 'error');
  return { plan: broken ? null : plan, issues: r.issues, rest: broken ? {} : { designs: field(value, 'designs'), pictures: field(value, 'pictures') } };
}

function readRoom(r: Reader, o: Obj, path: string): PlanRoom {
  r.known(o, path, ['id', 'name', 'use', 'corners', 'ceiling', 'typed']);
  const room: PlanRoom = { id: readId(r, o, path), use: r.choice(o, 'use', path, ROOM_USES, 'other'), corners: [] };
  const name = r.text(o, 'name', path);
  if (name) room.name = name;
  if (field(o, 'ceiling') !== undefined) room.ceiling = r.whole(o, 'ceiling', path, LIMITS.ceiling[0], LIMITS.ceiling[1]);
  const corners = field(o, 'corners');
  if (!Array.isArray(corners)) r.add(corners === undefined ? 'missing' : 'wrong-type', `${path}.corners`, { expected: 'list' });
  else if (corners.length > LIMITS.corners) r.add('too-many', `${path}.corners`, { count: corners.length, max: LIMITS.corners });
  else {
    const drawn = corners.map((c, i) => r.point(c, `${path}.corners[${i}]`));
    room.corners = cleanOutline(drawn);
    const typed = readTyped(field(o, 'typed'), drawn, room.corners);
    if (typed.sides.length) room.typed = typed.sides;
    if (typed.lost) r.add('typed-lost', `${path}.typed`, undefined, 'warning');
  }
  return room;
}

/** The marks count sides, so they only hold as long as the outline is the one in the file. */
function readTyped(v: unknown, drawn: Point[], clean: Point[]): { sides: number[]; lost: boolean } {
  if (v === undefined) return { sides: [], lost: false };
  if (!Array.isArray(v) || drawn.length !== clean.length || !drawn.every((c, i) => samePoint(c, clean[i]))) return { sides: [], lost: true };
  const sides = [...new Set(v)].filter((i): i is number => Number.isInteger(i) && i >= 0 && i < clean.length).sort((a, b) => a - b);
  return { sides, lost: sides.length !== v.length };
}

/** Is this a whole number between these two? For values that are left out when they are wrong, so that the plan still opens. */
const isWhole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** Long sizes only check a plan. One that cannot be read is left out, and the plan opens without it. */
function readChecks(r: Reader, v: unknown): PlanCheck[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > LIMITS.checks) { r.add('check-off', 'checks', undefined, 'warning'); return []; }
  const isPoint = (p: unknown): p is Point => Array.isArray(p) && p.length === 2 && p.every(n => isWhole(n, -LIMITS.coordinate, LIMITS.coordinate));
  return v.flatMap((o: unknown, i): PlanCheck[] => {
    const path = `checks[${i}]`;
    if (isObj(o)) {
      const from = field(o, 'from'), to = field(o, 'to'), cm = field(o, 'cm');
      if (isPoint(from) && isPoint(to) && isWhole(cm, LIMITS.checkLength[0], LIMITS.checkLength[1])) {
        r.known(o, path, ['id', 'from', 'to', 'cm']);
        return [{ id: readId(r, o, path), from: [from[0], from[1]], to: [to[0], to[1]], cm }];
      }
    }
    r.add('check-off', path, undefined, 'warning');
    return [];
  });
}

/** What the tape measure said at the open door. A number that cannot be true is left out, and the plan opens without it. */
function readClear(r: Reader, o: Obj, path: string, width: number): Pick<PlanDoor, 'clearWidth'> {
  const v = field(o, 'clearWidth');
  if (v === undefined) return {};
  if (isWhole(v, LIMITS.clearWidth[0], Math.min(LIMITS.clearWidth[1], width))) return { clearWidth: v };
  r.add('clear-lost', `${path}.clearWidth`, undefined, 'warning');
  return {};
}

function readDoor(r: Reader, o: Obj, path: string): PlanDoor {
  r.known(o, path, ['id', 'kind', 'from', 'to', 'height', 'hinge', 'opens', 'clearWidth']);
  const from = r.point(field(o, 'from'), `${path}.from`), to = r.point(field(o, 'to'), `${path}.to`);
  return {
    id: readId(r, o, path),
    kind: r.choice(o, 'kind', path, DOOR_KINDS, 'swing'),
    from, to,
    height: r.whole(o, 'height', path, LIMITS.doorHeight[0], LIMITS.doorHeight[1], 210),
    hinge: r.choice(o, 'hinge', path, ['from', 'to'] as const, 'from'),
    // a side that fits the wall; checkPlan says so when the file names one that does not
    opens: r.choice(o, 'opens', path, SIDES, from[0] === to[0] ? 'west' : 'north'),
    ...readClear(r, o, path, Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1])),
  };
}

function readWindow(r: Reader, o: Obj, path: string): PlanWindow {
  r.known(o, path, ['id', 'from', 'to', 'sill', 'top']);
  return {
    id: readId(r, o, path),
    from: r.point(field(o, 'from'), `${path}.from`),
    to: r.point(field(o, 'to'), `${path}.to`),
    sill: r.whole(o, 'sill', path, 0, LIMITS.ceiling[1], 90),
    top: r.whole(o, 'top', path, 0, LIMITS.ceiling[1], 210),
  };
}

function readFixture(r: Reader, o: Obj, path: string): PlanFixture {
  r.known(o, path, ['id', 'kind', 'corner', 'size', 'back']);
  return {
    id: readId(r, o, path),
    kind: r.choice(o, 'kind', path, FIXTURE_KINDS),
    corner: r.point(field(o, 'corner'), `${path}.corner`),
    size: r.point(field(o, 'size'), `${path}.size`, LIMITS.fixtureSide[0], LIMITS.fixtureSide[1]),
    back: r.choice(o, 'back', path, SIDES, 'north'),
  };
}

function readStart(r: Reader, o: Obj): PlanStart {
  r.known(o, 'start', ['at', 'look']);
  return { at: r.point(field(o, 'at'), 'start.at'), look: r.whole(o, 'look', 'start', 0, 359, 0) };
}

/** An id is optional in the file. An empty one is filled in by giveIds. */
function readId(r: Reader, o: Obj, path: string): string {
  const v = field(o, 'id');
  if (v === undefined) return '';
  // names that every JavaScript object has, such as "constructor", are not safe as keys
  if (typeof v !== 'string' || !ID.test(v) || v in {}) { r.add('bad-id', `${path}.id`, { value: shown(v) }); return ''; }
  return v;
}

function giveIds(r: Reader, plan: Plan): void {
  const seen = new Set<string>();
  const groups: [string, { id: string }[]][] = [['room', plan.rooms], ['door', plan.doors], ['window', plan.windows], ['fixture', plan.fixtures], ['check', plan.checks ?? []]];
  for (const [, list] of groups) for (const thing of list) {
    if (!thing.id) continue;
    if (seen.has(thing.id)) r.add('duplicate-id', '', { id: thing.id }, 'error', [thing.id]);
    seen.add(thing.id);
  }
  for (const [prefix, list] of groups) for (const thing of list) if (!thing.id) thing.id = freeId(seen, prefix);
}

/** "room-1", "room-2" …: the first one that is not taken. Adds it to the set. */
export function freeId(taken: Set<string>, prefix: string): string {
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n++;
  taken.add(`${prefix}-${n}`);
  return `${prefix}-${n}`;
}
