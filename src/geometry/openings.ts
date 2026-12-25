// Doors and windows inside a wall that is whole or cut at some height. What is cut has no upper frame.
import * as THREE from 'three';
import type { Door, Window } from '../plan/home.ts';
import { Quads, bodies, box, cyl, type Body } from './bodies.ts';
import { DOOR_FRAME, angleOf, doorLeaves, leafDirection, slidingPanels } from './doors.ts';
import { seenFrom } from './round.ts';

/** Adds a mesh under the name of a surface. `fixed`: a small part with a material of its own, such as a handle, and its colour. */
export type MakeMesh = (id: string, geometry: THREE.BufferGeometry, parent: THREE.Object3D, more?: { fixed?: string; color?: string; cast?: boolean }) => THREE.Mesh;

/** Frames stand this much above the cut through a wall, so that they can be seen from above. */
const PROUD = 0.003;

/** A group in the middle of an opening: x along the wall, z across it. */
function inWall(o: Pick<Door, 'axis' | 's0' | 's1' | 'faceA' | 'faceB'>, parent: THREE.Object3D): THREE.Group {
  const g = new THREE.Group(), s = (o.s0 + o.s1) / 2, a = (o.faceA + o.faceB) / 2;
  g.position.set(o.axis === 'x' ? s : a, 0, o.axis === 'x' ? a : s);
  g.rotation.y = o.axis === 'x' ? 0 : -Math.PI / 2;
  parent.add(g);
  return g;
}

/** Builds a door into a wall that ends at `top` and gives back what opens it (0 = closed, 1 = open). */
export function buildDoor(door: Door, top: number, make: MakeMesh, parent: THREE.Object3D): (open: number, off: boolean) => void {
  const w = door.width, t = door.faceB - door.faceA, f = DOOR_FRAME, g = inWall(door, parent);
  const whole = door.height + 0.055 <= top, h = whole ? door.height : top + PROUD, c = whole ? h + 0.055 : h;
  const casing = (z: number): Body[] => [
    box(-w / 2 - 0.0275, c / 2, z, 0.055, c, 0.014), box(w / 2 + 0.0275, c / 2, z, 0.055, c, 0.014), ...(whole ? [box(0, h + 0.0275, z, w, 0.055, 0.014)] : []),
  ];
  make(`${door.id}.frame`, bodies([
    box(-w / 2 + f / 2, h / 2, 0, f, h, t), box(w / 2 - f / 2, h / 2, 0, f, h, t), ...(whole ? [box(0, h - f / 2, 0, w - 2 * f, f, t)] : []),
    ...(door.kind === 'slide' ? [box(0, 0.006, 0, w - 2 * f, 0.012, 0.12)] : [...casing(t / 2 + 0.007), ...casing(-t / 2 - 0.007)]),
  ]), g);

  if (door.kind === 'slide') {
    // panels of glass. Two of them run one behind the other, the left one always on the same side
    const shut = slidingPanels(door, 0), middle = (door.s0 + door.s1) / 2, post = 0.045, tall = whole ? h - f - 0.015 : top - 0.012, pane = tall - (whole ? 2 : 1) * post;
    const panels = shut.map(([from, to], i) => {
      const panel = new THREE.Group(), wide = to - from;
      panel.position.set(0, 0.012, shut.length < 2 ? 0 : from < shut[1 - i][0] ? 0.026 : -0.026);
      g.add(panel);
      make(`${door.id}.frame`, bodies([
        box(-wide / 2 + post / 2, tall / 2, 0, post, tall, 0.04), box(wide / 2 - post / 2, tall / 2, 0, post, tall, 0.04), box(0, post / 2, 0, wide - 2 * post, post, 0.04),
        ...(whole ? [box(0, tall - post / 2, 0, wide - 2 * post, post, 0.04)] : []),
      ]), panel);
      make(`${door.id}.glass`, bodies([box(0, post + pane / 2, 0, wide - 2 * post, pane, 0.012)]), panel, { cast: false });
      return { panel, wide };
    });
    return (open, off) => {
      const now = slidingPanels(door, open);
      panels.forEach(({ panel, wide }, i) => { const [from, to] = now[i]; panel.position.x = (from + to) / 2 - middle; panel.scale.x = (to - from) / wide; });
      panels[panels.length - 1].panel.visible = !off;
    };
  }

  const leaves = doorLeaves(door).map(leaf => {
    const pivot = new THREE.Group(), thick = 0.04, full = h - f - 0.012, tall = whole ? full : top - 0.006, angle = angleOf(leaf.along);
    // the closed leaf lies inside the wall, flush with the side it opens to
    const into = Math.sin(angle) * leaf.into[0] + Math.cos(angle) * leaf.into[1] > 0 ? 1 : -1, middle = (-into * thick) / 2;
    pivot.position.set(leaf.hinge[0], 0.006, leaf.hinge[1]);
    parent.add(pivot);
    // the pattern stands in the middle of the whole leaf, even if only the foot of it is shown
    make(`${door.id}.leaf`, seenFrom(bodies([box(0, (tall - full) / 2, middle, leaf.width, tall, thick)]), 'front').translate(leaf.width / 2, full / 2, 0), pivot);
    if (!whole) {
      const cut = new Quads();
      cut.level([0, middle - thick / 2, leaf.width, middle + thick / 2], tall + PROUD / 3);
      make('building.top', cut.geometry(), pivot, { cast: false });
    }
    if (top > 1.05) make(`${door.id}.leaf`, bodies([1, -1].flatMap(s => {
      const z = middle + s * (thick / 2);
      return [cyl(leaf.width - 0.07, 1.02, z + s * 0.004, 0.025, 0.008, 1, [Math.PI / 2, 0, 0]), box(leaf.width - 0.07, 1.02, z + s * 0.022, 0.016, 0.016, 0.044), box(leaf.width - 0.125, 1.02, z + s * 0.045, 0.125, 0.018, 0.012)];
    })), pivot, { fixed: 'metal-brass' });
    return { pivot, leaf };
  });
  return (open, off) => leaves.forEach(({ pivot, leaf }) => { pivot.rotation.y = angleOf(leafDirection(leaf, open)); pivot.visible = !off; });
}

/** Builds a window into a wall that ends at `top`. A wall that is cut below the sill has no window. */
export function buildWindow(win: Window, top: number, make: MakeMesh, parent: THREE.Object3D): void {
  if (win.sill > top - 0.02) return;
  const w = win.width, h = Math.min(win.head, top) - win.sill, y = win.sill, f = 0.05, d = 0.06, t = win.faceB - win.faceA, g = inWall(win, parent);
  const above = win.head <= top ? f : 0, glass = h - f - above, panes = Math.max(w < 0.8 ? 1 : 2, Math.round(w / 0.9));
  const frame: Body[] = [
    box(-w / 2 + f / 2, y + h / 2, 0, f, h, d), box(w / 2 - f / 2, y + h / 2, 0, f, h, d), box(0, y + f / 2, 0, w - 2 * f, f, d), ...(above ? [box(0, y + h - f / 2, 0, w - 2 * f, f, d)] : []),
  ];
  if (y > 0.2) make(`${win.id}.frame`, bodies([box(0, y - 0.006, 0, w + 0.1, 0.03, t + 0.12)]), g, { fixed: 'paint-white', color: '#f6f2e9' });
  if (glass > 0.02) {
    for (let i = 1; i < panes; i++) frame.push(box(-w / 2 + (w / panes) * i, y + f + glass / 2, 0, 0.045, glass, d));
    make(`${win.id}.glass`, bodies([box(0, y + f + glass / 2, 0, w - 2 * f, glass, 0.008)]), g, { cast: false });
  }
  make(`${win.id}.frame`, bodies(frame), g);
}
