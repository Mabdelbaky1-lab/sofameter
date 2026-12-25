// The open home: its plan, its designs, what is selected, and undo. Everything that changes a home goes through the
// actions here. No React and no browser features, so that Node can test it.
//
// Values are never changed in place. A plan, a design or a piece of furniture that is still the same object has not
// changed; the 3D scene and the saving rely on that.
import { createStore } from 'zustand/vanilla';
import type { Issue, Plan } from '../plan/types.ts';
import type { Home } from '../plan/home.ts';
import { checkPlan, hasErrors } from '../plan/check.ts';
import { homeOf } from '../plan/derive.ts';
import type { Edit } from '../plan/edit.ts';
import { bringInside, carryPaint, settle } from '../plan/settle.ts';
import { emptyDesign, tidyItem, type Design, type FurnitureItem, type Lighting, type SurfaceAssignment, type TimeOfDay, LIGHTING } from '../design/types.ts';
import { levels, type HomeFile, type Pictures } from '../design/file.ts';
import { placeItem, strays } from '../design/place.ts';
import { STYLES, stylePaint } from '../design/styles.ts';
import { catalogById, standOf } from '../furniture/catalog.ts';
import { surfacesOf } from '../geometry/surfaces.ts';
import { contentId, homeId, newId } from '../ids.ts';

/** What undo can bring back. */
export interface Snapshot { plan: Plan; designs: Design[]; active: string }
/** The kinds of steps, for a text such as "Undo: move furniture". */
export type StepName = 'plan' | 'furniture-add' | 'furniture-move' | 'furniture-change' | 'furniture-remove' | 'furniture-inside' | 'paint' | 'style' | 'light' | 'design-add' | 'design-switch' | 'design-remove' | 'design-name';
interface Step { name: StepName; gesture?: string; snapshot: Snapshot }

export type Selected = { kind: 'furniture'; id: string; part?: string } | { kind: 'surface'; id: string };

export interface StepOptions {
  /** All changes with the same gesture are one step for undo: a wall or a sofa that is dragged. Get one from newGesture(). */
  gesture?: string;
}

export interface PlanChange {
  /** false: the plan has errors and was not taken over. `issues` says why. */
  ok: boolean;
  /** Errors when the plan was refused, otherwise only warnings. */
  issues: Issue[];
  /** Furniture of the shown design that moved along with the walls. */
  moved: string[];
  /** Furniture of the shown design that stands in no room or in a wall now. It is not removed; see bringInside(). */
  misfits: string[];
}

export interface OpenHome {
  /** Names the home in the browser's storage. */
  id: string;
  /** Set as long as this is an unchanged sample home. */
  sample?: string;
  /** The home came in a link and is only looked at: doors, lamps and the light work, nothing else changes it, and nothing is saved.
   *  To keep it, open homeFile() again without this mark. */
  link?: boolean;
}

export interface State extends Snapshot {
  open: OpenHome;
  pictures: Pictures;
  /** Worked out from the plan; never saved. */
  home: Home;
  /** The design that is shown. */
  design: Design;
  /** Warnings about the plan. */
  issues: Issue[];
  /** Furniture of the shown design that stands in no room or in a wall. */
  misfits: string[];
  selection: Selected | null;
  past: Step[];
  future: Step[];
  /** Counts up with every change that has to be saved. */
  revision: number;

  // homes
  openHome(file: HomeFile, open?: Partial<OpenHome> & { active?: number }): void;
  homeFile(): HomeFile;

  // plan
  /** Takes over a changed plan, unless it has errors. Furniture and paint follow in all designs. */
  setPlan(next: Plan, options?: StepOptions): PlanChange;
  /** The same for the result of a function in plan/edit.ts. null (nothing to do) is fine. */
  editPlan(edit: Edit | null, options?: StepOptions): PlanChange;
  /** Moves misplaced furniture into the nearest room with space for it, and what hangs to the nearest wall. Without ids: all of it. Returns what still does not fit. */
  bringInside(ids?: string[]): string[];

  // furniture
  /** Several pieces with the same gesture are one step for undo, for example the seats along the walls. */
  addFurniture(item: Omit<FurnitureItem, 'id'>, options?: StepOptions): string;
  changeFurniture(id: string, patch: Partial<Omit<FurnitureItem, 'id'>>, options?: StepOptions): void;
  copyFurniture(id: string): string | null;
  removeFurniture(ids: string[]): void;
  /** null = back to the usual material. */
  paintPart(id: string, part: string, paint: SurfaceAssignment | null, options?: StepOptions): void;

  // surfaces, light, doors
  paintSurfaces(ids: string[], paint: SurfaceAssignment | null, options?: StepOptions): void;
  applyStyle(style: string): void;
  setLight(patch: Partial<Lighting> | TimeOfDay, options?: StepOptions): void;
  /** Doors are moved while walking; that is no step for undo. */
  toggleDoor(id: string): void;
  setDoors(open: boolean): void;
  /** Switches one lamp. When all lamps are off, it switches the light on first. */
  toggleLamp(id: string): void;

  // designs
  addDesign(name: string, copy: boolean): void;
  switchDesign(id: string): void;
  nameDesign(id: string, name: string): void;
  removeDesign(id: string): void;

  /** Keeps a picture or model and returns its name for textureAssetId or modelId. */
  addPicture(dataUrl: string): string;
  select(target: Selected | null): void;
  undo(): StepName | null;
  redo(): StepName | null;
}

const MAX_STEPS = 200;
export const newGesture = (): string => newId('gesture');

const shown = (s: Snapshot): Design => s.designs.find(d => d.id === s.active) ?? s.designs[0];

export function createHomeStore(first: HomeFile, open: Partial<OpenHome> = {}) {
  return createStore<State>()((set, get) => {
    const snapshot = (): Snapshot => { const { plan, designs, active } = get(); return { plan, designs, active }; };

    /** Everything that follows from a snapshot. */
    const settled = (s: Snapshot): Pick<State, 'plan' | 'designs' | 'active' | 'home' | 'design' | 'issues' | 'misfits' | 'selection'> => {
      const old = get() as State | undefined, home = homeOf(s.plan), design = shown(s), picked = old?.selection ?? null;
      const there = picked && (picked.kind === 'surface' ? surfacesOf(home).has(picked.id) : design.furniture.some(f => f.id === picked.id));
      return {
        ...s, active: design.id, home, design, selection: there ? picked : null,
        issues: old?.plan === s.plan ? old.issues : checkPlan(s.plan),
        misfits: old?.home === home && old.design?.furniture === design.furniture ? old.misfits : strays(design.furniture, home),
      };
    };

    const commit = (name: StepName, next: Snapshot, { gesture }: StepOptions = {}): void => {
      const { past, revision, open: from } = get(), last = past[past.length - 1];
      if (from.link) return;
      const same = gesture !== undefined && last?.gesture === gesture;
      set({
        ...settled(next), revision: revision + 1, open: from.sample ? { id: from.id } : from, future: [],
        past: same ? past : [...past.slice(1 - MAX_STEPS), { name, gesture, snapshot: snapshot() }],
      });
    };

    const changeDesign = (name: StepName, change: (d: Design) => Design, options?: StepOptions): void => {
      const s = snapshot(), now = shown(s), next = change(now);
      if (next !== now) commit(name, { ...s, designs: s.designs.map(d => (d === now ? next : d)) }, options);
    };
    /** A change that is saved but is no step for undo. */
    const quietly = (change: (d: Design) => Design): void => {
      const s = snapshot(), now = shown(s), next = change(now);
      if (next !== now) set({ ...settled({ ...s, designs: s.designs.map(d => (d === now ? next : d)) }), revision: get().revision + 1 });
    };

    const travel = (from: 'past' | 'future', to: 'past' | 'future'): StepName | null => {
      const steps = get()[from], step = steps[steps.length - 1];
      if (!step) return null;
      // doors stay as they are now, because opening one is no step; one that comes back is as it was
      const now = new Map(get().designs.map(d => [d.id, d.openDoors])), here = get().home.doorsById, there = homeOf(step.snapshot.plan).doorsById;
      const designs = step.snapshot.designs.map(d => {
        const open = now.get(d.id) ?? d.openDoors, doors = [...new Set([...d.openDoors, ...open])].filter(id => there.has(id) && (open.includes(id) || !here.has(id)));
        return doors.join() === d.openDoors.join() ? d : { ...d, openDoors: doors };
      });
      set({ ...settled({ ...step.snapshot, designs }), [from]: steps.slice(0, -1), [to]: [...get()[to], { name: step.name, snapshot: snapshot() }], revision: get().revision + 1 } as Partial<State>);
      return step.name;
    };

    const floorAt = (item: Pick<FurnitureItem, 'catalogId' | 'position'>): number => { const l = levels(get().home, item.position[0], item.position[2]); return standOf(item) === 'ceiling' ? l.ceiling : l.floor; };
    const paintOf = (paint: Record<string, SurfaceAssignment>, ids: string[], value: SurfaceAssignment | null): Record<string, SurfaceAssignment> => {
      const next = { ...paint };
      for (const id of ids) if (value) next[id] = value; else delete next[id];
      return next;
    };

    const start: Snapshot = { plan: first.plan, designs: first.designs.length ? first.designs : [emptyDesign(newId('d'), '')], active: '' };
    return {
      ...start, open: { id: open.id ?? homeId(), sample: open.sample, link: open.link }, pictures: first.pictures,
      home: homeOf(start.plan), design: shown(start), active: shown(start).id, issues: checkPlan(start.plan), misfits: strays(shown(start).furniture, homeOf(start.plan)),
      selection: null, past: [], future: [], revision: 0,

      openHome: (file, from = {}) => {
        const designs = file.designs.length ? file.designs : [emptyDesign(newId('d'), '')];
        set({
          ...settled({ plan: file.plan, designs, active: designs[from.active ?? 0]?.id ?? designs[0].id }),
          selection: null, past: [], future: [], pictures: file.pictures, open: { id: from.id ?? homeId(), sample: from.sample, link: from.link }, revision: 0,
        });
      },
      homeFile: () => { const { plan, designs, pictures } = get(); return { plan, designs, pictures }; },

      setPlan: (next, options = {}) => {
        const now = get(), issues = next === now.plan ? now.issues : checkPlan(next);
        if (now.open.link) return { ok: false, issues: [], moved: [], misfits: [] };
        if (hasErrors(issues)) return { ok: false, issues, moved: [], misfits: [] };
        // during a gesture everything is worked out anew from where it began, so that furniture that was pushed
        // aside comes back when the wall goes back
        const last = now.past[now.past.length - 1], from = options.gesture !== undefined && last?.gesture === options.gesture ? last.snapshot : snapshot();
        const before = homeOf(from.plan), after = homeOf(next);
        let moved: string[] = [];
        const designs = from.designs.map(d => {
          const s = settle(d.furniture, before, after, standOf);
          if (d.id === from.active) moved = s.moved;
          const doors = d.openDoors.filter(id => after.doorsById.has(id));
          return { ...d, furniture: s.moved.length ? s.items : d.furniture, surfaces: carryPaint(d.surfaces, before, after), openDoors: doors.length === d.openDoors.length ? d.openDoors : doors };
        });
        if (next !== now.plan) commit('plan', { plan: next, designs, active: from.active }, options);
        return { ok: true, issues, moved, misfits: get().misfits };
      },
      editPlan: (edit, options) => (edit ? get().setPlan(edit.plan, options) : { ok: true, issues: get().issues, moved: [], misfits: [] }),
      bringInside: ids => {
        const { home, misfits } = get(), which = new Set(ids ?? misfits);
        changeDesign('furniture-inside', d => {
          const furniture = bringInside(d.furniture, home, standOf, which).map((f, i) => {
            const old = d.furniture[i], next = !which.has(f.id) ? old : standOf(f) === 'wall' ? placeItem(f, f.position[0], f.position[2], home) : tidyItem(f, floorAt(f));
            return JSON.stringify(next) === JSON.stringify(old) ? old : next;
          });
          return furniture.every((f, i) => f === d.furniture[i]) ? d : { ...d, furniture };
        });
        return get().misfits;
      },

      addFurniture: (item, options) => {
        const id = newId('f');
        changeDesign('furniture-add', d => ({ ...d, furniture: [...d.furniture, tidyItem({ ...item, id }, floorAt(item))] }), options);
        set({ selection: { kind: 'furniture', id } });
        return id;
      },
      changeFurniture: (id, patch, options) => {
        const moves = Object.keys(patch).every(k => k === 'position' || k === 'rotationY');
        changeDesign(moves ? 'furniture-move' : 'furniture-change', d => {
          const old = d.furniture.find(f => f.id === id);
          if (!old || (old.locked && moves)) return d;
          const next = tidyItem({ ...old, ...patch }, floorAt({ ...old, ...patch }));
          for (const k of Object.keys(next) as (keyof FurnitureItem)[]) if (next[k] === undefined) delete next[k];
          return JSON.stringify(next) === JSON.stringify(old) ? d : { ...d, furniture: d.furniture.map(f => (f === old ? next : f)) };
        }, options);
      },
      copyFurniture: id => {
        const old = get().design.furniture.find(f => f.id === id);
        if (!old) return null;
        const { locked: _, ...copy } = old, by = Math.min(0.4, old.size[0] / 2);
        return get().addFurniture({ ...copy, position: [old.position[0] + by, old.position[1], old.position[2] + (standOf(old) === 'wall' ? 0 : by)] });
      },
      removeFurniture: ids => changeDesign('furniture-remove', d => { const rest = d.furniture.filter(f => !ids.includes(f.id)); return rest.length === d.furniture.length ? d : { ...d, furniture: rest }; }),
      paintPart: (id, part, paint, options) => changeDesign('paint', d => ({
        ...d, furniture: d.furniture.map(f => {
          if (f.id !== id) return f;
          const materials = paintOf(f.materials ?? {}, [part], paint), { materials: _, ...rest } = f;
          return Object.keys(materials).length ? { ...f, materials } : rest;
        }),
      }), options),

      paintSurfaces: (ids, paint, options) => { const known = surfacesOf(get().home), real = ids.filter(id => known.get(id)?.editable); if (real.length) changeDesign('paint', d => ({ ...d, surfaces: paintOf(d.surfaces, real, paint) }), options); },
      applyStyle: id => { const style = STYLES.find(s => s.id === id); if (style) changeDesign('style', d => ({ ...d, surfaces: { ...d.surfaces, ...stylePaint(get().home, style) } })); },
      setLight: (patch, options) => {
        const change = (d: Design): Design => ({ ...d, lighting: typeof patch === 'string' ? { ...LIGHTING[patch] } : { ...d.lighting, ...patch } });
        // a sample home that is only looked at in the evening is still the sample, and not a home of one's own
        if (get().open.link || get().open.sample) quietly(change); else changeDesign('light', change, options);
      },
      toggleDoor: id => { if ((get().home.doorsById.get(id)?.kind ?? 'open') !== 'open') quietly(d => ({ ...d, openDoors: d.openDoors.includes(id) ? d.openDoors.filter(o => o !== id) : [...d.openDoors, id] })); },
      toggleLamp: id => quietly(d => {
        const item = d.furniture.find(f => f.id === id), usual = item && catalogById.get(item.catalogId)?.light;
        if (!item || !usual) return d;
        if (!d.lighting.lamps) return { ...d, lighting: { ...d.lighting, lamps: true } };
        const light = { kelvin: item.light?.kelvin ?? usual.kelvin, intensity: item.light?.intensity ?? usual.intensity, on: !(item.light?.on ?? true) };
        return { ...d, furniture: d.furniture.map(f => (f === item ? { ...item, light } : f)) };
      }),
      setDoors: value => quietly(d => ({ ...d, openDoors: value ? get().home.doors.filter(o => o.kind !== 'open').map(o => o.id) : [] })),

      addDesign: (name, copy) => {
        const s = snapshot(), now = shown(s), id = newId('d');
        const design: Design = copy ? { ...now, id, name, furniture: now.furniture.map(f => ({ ...f, id: newId('f') })) } : { ...emptyDesign(id, name), currency: now.currency };
        commit('design-add', { ...s, designs: [...s.designs, design], active: id });
      },
      switchDesign: id => { const s = snapshot(); if (id !== s.active && s.designs.some(d => d.id === id)) commit('design-switch', { ...s, active: id }); },
      nameDesign: (id, name) => { const s = snapshot(); if (s.designs.some(d => d.id === id && d.name !== name)) commit('design-name', { ...s, designs: s.designs.map(d => (d.id === id ? { ...d, name } : d)) }); },
      removeDesign: id => { const s = snapshot(), rest = s.designs.filter(d => d.id !== id); if (rest.length && rest.length < s.designs.length) commit('design-remove', { ...s, designs: rest, active: id === s.active ? rest[0].id : s.active }); },

      addPicture: dataUrl => { const id = contentId('p-', dataUrl); set({ pictures: { ...get().pictures, [id]: dataUrl } }); return id; },
      select: selection => set({ selection }),
      undo: () => travel('past', 'future'),
      redo: () => travel('future', 'past'),
    };
  });
}

/** A new piece from the catalogue, before it has a place. */
export const freshItem = (catalogId: string): FurnitureItem | null => {
  const def = catalogById.get(catalogId);
  return def ? { id: '', catalogId, position: [0, def.mount ?? 0, 0], rotationY: 0, size: [...def.size] } : null;
};
