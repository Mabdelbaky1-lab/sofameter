// Toilets, basins, bathtubs, showers and kitchen sinks. Their backs stand against the wall they belong to.
import * as THREE from 'three';
import type { Fixture, Home, Vec2 } from '../plan/home.ts';
import { bodies, box, cyl, soft, type Body } from './bodies.ts';
import { joined, pipe, put, roundBlock, turnedBody } from './round.ts';
import { SCREEN_HEIGHT, fixtureFrame, pipeOf, pointsInWalls, showerScreens } from './fixtures.ts';
import { softShape } from '../furniture/shapes.ts';
import type { MakeMesh } from './openings.ts';

/** Fits a fixture to the walls around it, whose heights it can ask for. */
export type Fit = (heightAt: (point: Vec2) => number) => void;

/** The pipe of a shower ends at 2.10 m. It begins at 1 m, so nothing holds it when its wall is cut lower. */
const SHOWER_HEIGHT = 2.1, PIPE = 1, TRAY = 0.03;
/** A basin that is as wide as this stands on a cabinet. */
const WIDE_BASIN = 0.6;

/** A plain tap: a post, a spout and a handle. */
const tap = (z: number, y: number): Body[] => [cyl(0, y + 0.1, z, 0.013, 0.2), box(0, y + 0.19, z + 0.07, 0.022, 0.018, 0.16), box(0.045, y + 0.03, z, 0.06, 0.014, 0.014)];

export function buildFixture(f: Fixture, home: Home, make: MakeMesh, parent: THREE.Object3D): Fit | null {
  const { back, width: w, depth: d, rotationY } = fixtureFrame(f), h = f.height, g = new THREE.Group();
  g.position.set(back[0], home.roomsById.get(f.room)?.floorLevel ?? 0, back[1]);
  g.rotation.y = THREE.MathUtils.degToRad(rotationY);
  parent.add(g);
  const add = (part: string, list: Body[], fixed?: string, color?: string) => make(`${f.id}.${part}`, bodies(list), g, { fixed, color });
  /** The soft shape of a piece of furniture. The parts in `painted` get the paint of this surface, all others keep their look and
   *  are given back. */
  const shape = (id: string, tall: number, surface: string, painted: readonly string[], variant?: number): THREE.Mesh[] =>
    softShape(id, [w, tall, d], variant)!.flatMap(({ part, mat, color, own, geometry }) => {
      const keeps = own || !painted.includes(part), mesh = make(`${f.id}.${surface}`, geometry.translate(0, 0, d / 2), g, keeps ? { fixed: mat, color } : {});
      return keeps ? [mesh] : [];
    });
  switch (f.kind) {
    case 'toilet':
      // the plan gives the height of the seat, the cistern reaches above it
      shape('toilet', h + 0.38, 'body', ['body']);
      return null;
    case 'basin':
      if (w >= WIDE_BASIN) { shape('vanity', h, 'body', ['top', 'basin']); return null; }
      add('body', [soft(0, h - 0.07, d / 2, w, 0.14, d, 0.03), cyl(0, (h - 0.14) / 2, d * 0.42, Math.min(0.11, w * 0.25), h - 0.14, 1.15)]);
      add('body', [{ ...cyl(0, h + 0.001, d * 0.56, w * 0.36, 0.004), d: d * 0.58 }], 'paint-warm-grey');
      add('body', tap(d * 0.14, h), 'metal-brass');
      return null;
    case 'bathtub': {
      const rim = 0.07, deep = h - 0.12;
      add('body', [box(0, h / 2, rim / 2, w, h, rim), box(0, h / 2, d - rim / 2, w, h, rim), box(-w / 2 + rim / 2, h / 2, d / 2, rim, h, d - 2 * rim), box(w / 2 - rim / 2, h / 2, d / 2, rim, h, d - 2 * rim), box(0, h - deep, d / 2, w - 2 * rim, 0.06, d - 2 * rim)]);
      add('body', tap(rim / 2, h), 'metal-brass');
      return null;
    }
    case 'shower': {
      const hung = pipeOf(home, f), around = pointsInWalls(home, f), pipe = shape('shower', SHOWER_HEIGHT, 'tray', ['tray'], hung.place).find(m => m.userData.fixed === 'metal-brass')!;
      const screens = showerScreens(home, f).map(([x0, y0, x1, y1]) => box((x0 + x1) / 2, 0.5, (y0 + y1) / 2, x1 - x0, 1, y1 - y0));
      const glass = screens.length ? make(`${f.id}.glass`, bodies(screens), parent, { cast: false }) : null;
      return heightAt => {
        pipe.visible = heightAt(hung.point) > PIPE;
        if (glass) { glass.position.y = TRAY; glass.scale.y = Math.min(SCREEN_HEIGHT, ...around.map(heightAt)) - TRAY; }
      };
    }
    case 'kitchen-sink': {
      const n = Math.max(1, Math.round(w / 0.5)), dw = w / n, low = 0.1, top = h - 0.036, deep = 0.17, under = h - deep - 0.01;
      const bw = Math.min(w - 0.12, 0.5), bz0 = 0.13, bz1 = d - 0.08, bm = (bz0 + bz1) / 2, beside = (w - bw) / 2, y = h - 0.018;
      const middles = Array.from({ length: n }, (_, i) => -w / 2 + dw * (i + 0.5));
      // the cabinet is open above the bowl, and the worktop goes around it
      add('cabinet', [
        box(0, (low + under) / 2, (d - 0.04) / 2, w, under - low, d - 0.04), box(0, (under + top) / 2, 0.01, w, top - under, 0.02),
        ...[-1, 1].map(x => box(x * (w / 2 - 0.01), (under + top) / 2, (d - 0.04) / 2, 0.02, top - under, d - 0.04)),
        ...middles.map(x => box(x, low + (top - low) / 2, d - 0.03, dw - 0.006, top - low - 0.012, 0.02)),
      ]);
      add('cabinet', [box(0, low / 2, d / 2 - 0.05, w - 0.02, low, d - 0.1)], 'paint-charcoal');
      add('counter', [box(0, y, bz0 / 2, w, 0.036, bz0), box(0, y, (bz1 + d) / 2, w, 0.036, d - bz1), ...[-1, 1].map(x => box((x * (w + bw)) / 4, y, bm, beside, 0.036, bz1 - bz0))]);
      const bowl = h - deep / 2;
      add('counter', [box(0, h - deep, bm, bw, 0.01, bz1 - bz0), ...[-1, 1].map(x => box((x * bw) / 2, bowl, bm, 0.008, deep, bz1 - bz0)), ...[bz0, bz1].map(z => box(0, bowl, z, bw, deep, 0.008))], 'ceramic-plain', '#77807e');
      const metal = joined([...middles.map(x => put(roundBlock(0.13, 0.012, 0.018, 0.005, 1), x, h - 0.12, d - 0.012)), pipe([[0, h, bz0 / 2], [0, h + 0.26, bz0 / 2], [0, h + 0.33, bz0 / 2 + 0.08], [0, h + 0.24, bz0 / 2 + 0.17]], 0.011)]);
      make(`${f.id}.counter`, metal, g, { fixed: 'metal-brass' });
      if (beside >= 0.24) {
        // a board to cut on and two jars
        make(`${f.id}.counter`, put(roundBlock(0.2, 0.02, 0.28, 0.008), -(w + bw) / 4, h + 0.01, bm + 0.04, [0, 0.12, 0]), g, { fixed: 'oak' });
        for (const [x, tall, color] of [[0.08, 0.2, '#efe6d6'], [0.19, 0.15, '#b96a45']] as const) make(`${f.id}.counter`, put(turnedBody([[0, 0], [0.045, 0], [0.052, 0.02], [0.05, tall * 0.8], [0.03, tall], [0, tall]], 24), x - w / 2, h, 0.08), g, { fixed: 'ceramic-plain', color });
      }
      return null;
    }
  }
}
