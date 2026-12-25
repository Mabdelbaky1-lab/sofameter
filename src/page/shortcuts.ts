// The keys that work in every place. This table lies at the bottom: a place, a card or a window is asked first.
import type { CameraState } from '../scene/page.ts';
import type { Studio } from '../scene/studio.ts';
import { bringNear, placeOf } from './camera.ts';
import type { Keys } from './keys.ts';
import { home, page, redo, undo, view } from './state.ts';

/** For one press: degrees, share of the distance, and pixels of the drawing. */
const STEP = { turn: 5, closer: 0.85, along: 40 };
/** The camera looks from straight above, or from this many degrees over the floor, and never from below. */
const LOWEST = 20;

/** Moves the picture while it has the keyboard and nobody walks. Otherwise the key is not ours. */
function look(change: (now: CameraState, studio: Studio) => Partial<CameraState>): void | false {
  const { studio } = view;
  if (!studio || studio.mode === 'walk' || document.activeElement !== studio.canvas) return false;
  void studio.moveCamera(change(studio.camera(), studio), 0);
}

/** One walks around the home, or along the drawing, which always has the north on top. */
const arrow = (x: number, y: number) => () => look(({ at, azimuth, elevation }, { mode, planScale }) => {
  if (mode !== 'plan') return { azimuth: azimuth + x * STEP.turn, elevation: Math.min(90, Math.max(LOWEST, elevation - y * STEP.turn)) };
  const cm = (STEP.along / planScale) * 100;
  return { at: [at[0] + x * cm, at[1] + y * cm] };
});
const zoom = (by: number) => () => look(({ distance }) => ({ distance: distance * by }));

function show(all: boolean): void | false {
  const { studio } = view, state = home.getState(), { place } = page.getState();
  if (!studio || studio.mode === 'walk' || place === 'first') return false;
  const rect = !all && state.selection ? placeOf(state.selection, state) : null;
  if (rect) bringNear(studio, rect); else studio.frame();
}

function save(): void {
  // the sample of the first page and a home from a link belong to somebody else
  if (page.getState().place !== 'first' && !home.getState().open.link) page.setState({ open: 'save' });
}

export const shortcuts: Keys = {
  'mod+KeyZ': shift => { if (shift) redo(); else undo(); },
  'mod+KeyY': redo,
  'mod+KeyS': save,
  Escape: () => { const { selection, select } = home.getState(); if (!selection) return false; select(null); },
  KeyF: () => show(false),
  KeyL: () => { const { design, setLight } = home.getState(); setLight({ lamps: !design.lighting.lamps }); },
  ArrowLeft: arrow(-1, 0), ArrowRight: arrow(1, 0), ArrowUp: arrow(0, -1), ArrowDown: arrow(0, 1),
  Equal: zoom(STEP.closer), Minus: zoom(1 / STEP.closer),
  Digit0: () => (document.activeElement === view.studio?.canvas ? show(true) : false),
};
