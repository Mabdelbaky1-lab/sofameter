import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { FIRST, placeFirst } from './first.ts';
import { NO_INSETS, View, fit, towards, type Insets, type Size } from './view.ts';

/** As much of a canvas as the controls ask for. */
const page = { addEventListener() {}, removeEventListener() {} };
const canvas = { ...page, style: {}, getRootNode: () => page } as unknown as HTMLElement;
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} instead of ${b}`);

// a home of 8.4 by 7.8 m with two high walls, and something in front of it
const points = [[0, 0, 0], [8.4, 0, 0], [8.4, 0, 7.8], [0, 0, 7.8], [0, 3, 0], [8.4, 3, 0], [0, 3, 7.8], [9.7, 0.9, 8.8]].map(p => new THREE.Vector3(...(p as [number, number, number]))), ground: [number, number, number, number] = [0, 0, 8.4, 7.8];
const open = (size: Size, insets: Insets = NO_INSETS) => { const view = new View(canvas, () => {}); view.cover(size, insets, 0); view.frame(points, ground); return view; };
const seen = (view: View, camera: THREE.Camera = view.eye, { width, height }: Size = view.size, all: readonly THREE.Vector3[] = points) => all.map(p => { camera.updateMatrixWorld(); const v = p.clone().project(camera); return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height]; });
const inside = (all: number[][], size: Size, i: Insets, what: string) => {
  const [l, r, t, b] = [Math.min(...all.map(p => p[0])), Math.max(...all.map(p => p[0])), Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[1]))].map(v => Math.round(v * 100) / 100), [L, R, T, B] = [i.left, size.width - i.right, i.top, size.height - i.bottom];
  assert.ok(l >= L - 0.5 && r <= R + 0.5 && t >= T - 0.5 && b <= B + 0.5, `${what}: ${[l, t, r, b]} is not in ${[L, T, R, B]}`);
  // as large as it can be, and in the middle
  assert.ok(Math.min(Math.abs(l - L), Math.abs(t - T)) < 1, `${what}: ${[l, t, r, b]} could be larger in ${[L, T, R, B]}`);
  near(l - L, R - r, 1, `${what}, left and right`); near(t - T, B - b, 1, `${what}, above and below`);
};

test('a camera sees all points, as large as they can be, in the middle, and turns around a point of the floor', () => {
  for (const azimuth of [0, 28, 150, -62]) for (const elevation of [20, 45, 89]) {
    const size = { width: 960, height: 808 }, length = 1874, { target, distance } = fit(points, { azimuth, elevation }, size, length), camera = new THREE.PerspectiveCamera((2 * Math.atan(404 / length) * 180) / Math.PI, 960 / 808, 0.1, 500);
    camera.position.copy(target).addScaledVector(towards(azimuth, elevation), distance); camera.lookAt(target); camera.updateProjectionMatrix();
    near(target.y, 0, 1e-9, 'the floor');
    inside(seen({} as View, camera, size), size, NO_INSETS, `${azimuth} ${elevation}`);
  }
});

test('the live picture of the first visit lies exactly on the still one in every window', () => {
  for (const lang of ['en', 'ar'] as const) for (const [width, height] of [[1440, 900], [1280, 720], [1920, 1080], [2560, 1440], [1024, 768], [900, 1000], [390, 844], [360, 640], [430, 932], [320, 568]]) {
    const { still, left, top, scale, insets } = placeFirst(width, height, lang), first = FIRST[still], made = seen(open({ width: first.width, height: first.height }, first.insets)), live = seen(open({ width, height }, insets));
    made.forEach(([x, y], i) => { near(live[i][0], left + x * scale, 0.05, `${lang} ${width} x ${height}, x of point ${i}`); near(live[i][1], top + y * scale, 0.05, `${lang} ${width} x ${height}, y of point ${i}`); });
  }
});

test('a panel moves the home aside with the lens; the camera itself stays where it is', () => {
  const size = { width: 1440, height: 900 }, view = open(size, { left: 446, top: 40, right: 34, bottom: 52 }), before = view.eye.position.clone();
  for (const insets of [{ left: 90, top: 80, right: 420, bottom: 30 }, { left: 20, top: 20, right: 20, bottom: 20 }, { left: 700, top: 20, right: 20, bottom: 20 }]) {
    view.cover(size, insets, 0); view.frame(points, ground);
    near(view.eye.position.distanceTo(before), 0, 1e-6, 'the camera');
    inside(seen(view), size, insets, JSON.stringify(insets));
  }
});

test('after somebody has turned the home, a panel keeps the same piece of it in the free part, and closing it brings the old picture back', () => {
  const size = { width: 1440, height: 900 }, view = open(size, { left: 20, top: 20, right: 20, bottom: 20 });
  void view.move('orbit', { azimuth: 70, distance: 1500 }, 0);
  const [before, scale] = [seen(view), view.planScale];
  view.cover(size, { left: 20, top: 20, right: 760, bottom: 20 }, 0);
  assert.ok(seen(view).some(([x], i) => Math.abs(x - before[i][0]) > 100));
  view.cover(size, { left: 20, top: 20, right: 20, bottom: 20 }, 0);
  seen(view).forEach(([x, y], i) => { near(x, before[i][0], 0.01, 'x'); near(y, before[i][1], 0.01, 'y'); });
  near(view.planScale, scale, 1e-9, 'scale of the drawing');
});

test('the home glides aside and arrives exactly', () => {
  const size = { width: 1440, height: 900 }, from = { left: 20, top: 20, right: 20, bottom: 20 }, to = { left: 460, top: 20, right: 20, bottom: 20 }, view = open(size, from), [start] = seen(view), goal = seen(open(size, to));
  view.cover(size, to, 0.25); view.frame(points, ground, 0.25);
  near(seen(view)[0][0], start[0], 0.01, 'nothing jumps');
  assert.equal(view.update('orbit', 0.1), true);
  const [middle] = seen(view);
  assert.ok(middle[0] > start[0] + 5 && middle[0] < goal[0][0] - 5, `${start[0]} ${middle[0]} ${goal[0][0]}`);
  view.update('orbit', 0.15);
  seen(view).forEach(([x, y], i) => { near(x, goal[i][0], 0.01, 'x'); near(y, goal[i][1], 0.01, 'y'); });
  assert.equal(view.update('orbit', 0.1), false);
});

test('whoever turns the phone while a panel is still pushing the home aside sees the same as after it', () => {
  const upright = { width: 390, height: 844 }, sideways = { width: 844, height: 390 }, panel: Insets = { left: 330, top: 50, right: 0, bottom: 0 };
  const turned = (wait: boolean) => {
    const view = open(upright, { left: 0, top: 100, right: 0, bottom: 60 });
    void view.move('plan', { at: [300, 200] }, 0);
    view.cover(upright, panel, 0.25); view.update('plan', STEP); while (wait && view.update('plan', STEP));
    view.cover(sideways, panel, 0); view.update('plan', STEP);
    return [view.planScale, view.eye.fov];
  };
  turned(true).forEach((v, i) => near(turned(false)[i], v, 1e-6, ['scale of the drawing', 'lens'][i]));
});

test('a camera is given and taken in the same words, in 3D and on the drawing', async () => {
  const view = open({ width: 1200, height: 800 });
  for (const to of [{ at: [310, 220], azimuth: 130, elevation: 35, distance: 1400 }, { at: [0, 700], azimuth: -90, elevation: 80, distance: 2600 }] as const) {
    assert.equal(await view.move('orbit', { ...to, at: [...to.at] }, 0), true);
    const now = view.camera('orbit');
    near(now.at[0], to.at[0], 0.01, 'x'); near(now.at[1], to.at[1], 0.01, 'y'); near(now.azimuth, to.azimuth, 0.01, 'azimuth'); near(now.elevation, to.elevation, 0.01, 'elevation'); near(now.distance, to.distance, 0.01, 'distance');
  }
  await view.move('plan', { at: [100, 200], distance: 1000 }, 0);
  const now = view.camera('plan');
  assert.deepEqual([now.at, now.azimuth, now.elevation, Math.round(now.distance)], [[100, 200], 0, 90, 1000]);
  await view.move('plan', { distance: 500 }, 0);
  near(view.planScale, (view.camera('plan').distance / 1000) * 4 * view.planScale * 0.5, 1e-6, 'twice as near is twice as large');
});

test('a room fills the free part, and so does a room with its walls when their height is given', async () => {
  const room: [number, number][] = [[410, 20], [845, 20], [845, 430], [410, 430]], view = open(size, free);
  const corners = (height: number) => room.map(([x, y]) => new THREE.Vector3(x / 100, height / 100, y / 100));
  await view.move('orbit', view.cameraFor(room, { azimuth: 30, elevation: 44 }, free), 0);
  inside(seen(view, view.eye, size, corners(0)), size, free, 'the floor');
  assert.ok(seen(view, view.eye, size, corners(260)).some(([, y]) => y < 0), 'the wall behind it is cut off');
  await view.move('orbit', view.cameraFor(room, { azimuth: 30, elevation: 44, height: 260 }, free), 0);
  inside(seen(view, view.eye, size, [...corners(0), ...corners(260)]), size, free, 'the room');
});

test('a flight takes the short way around, takes its time, and says when somebody took hold of the picture', async () => {
  const view = open({ width: 1200, height: 800 });
  await view.move('orbit', { azimuth: 170 }, 0);
  let arrived: boolean | null = null;
  void view.move('orbit', { azimuth: -170 }, 1).then(ok => { arrived = ok; });
  view.update('orbit', 0.5);
  near(Math.abs(view.camera('orbit').azimuth), 180, 0.01, 'half of the way');
  await Promise.resolve();
  assert.equal(arrived, null);
  view.update('orbit', 0.5); await Promise.resolve();
  assert.equal(arrived, true); near(view.camera('orbit').azimuth, -170, 0.01, 'the end');
  void view.move('orbit', { azimuth: 0 }, 1).then(ok => { arrived = ok; });
  view.update('orbit', 0.3); view.orbit.dispatchEvent({ type: 'start' } as never); await Promise.resolve();
  assert.equal(arrived, false);
  const stopped = view.camera('orbit').azimuth;
  view.update('orbit', 0.3);
  near(view.camera('orbit').azimuth, stopped, 0.01, 'where it was taken');
});

test('whoever turns the home and turns it back sees it whole again: a panel then fits it anew', async () => {
  const view = open({ width: 1200, height: 800 }), { azimuth, distance } = view.camera('orbit');
  const turn = async (to: number) => { const there = view.move('orbit', { azimuth: to }, 1); while (view.update('orbit', 0.25)); assert.equal(await there, true); };
  await turn(azimuth + 8);
  assert.ok(!view.framed, 'turned away');
  await turn(azimuth);
  assert.ok(view.framed, 'and back');
  await view.move('orbit', { distance: distance * 1.1 }, 0);
  assert.ok(!view.framed, 'further away');
  await view.move('orbit', { distance }, 0);
  assert.ok(view.framed, 'and back at once');
});

test('a saved picture of any size shows all that stands in the free part', () => {
  const view = open({ width: 1440, height: 900 }, { left: 446, top: 40, right: 34, bottom: 52 });
  for (const size of [{ width: 2400, height: 1500 }, { width: 600, height: 900 }, { width: 1200, height: 630 }]) for (const [x, y] of seen(view, view.lensFor('orbit', size), size)) assert.ok(x > 0 && x < size.width && y > 0 && y < size.height, `${x} ${y} in ${size.width} x ${size.height}`);
  const same = seen(view, view.lensFor('orbit', view.size, view.insets));
  seen(view).forEach(([x, y], i) => { near(same[i][0], x, 0.001, 'x'); near(same[i][1], y, 0.001, 'y'); });
});

test('nobody gets below 20 degrees, nearer than 2.5 m across, or loses the home', () => {
  const view = open({ width: 1440, height: 900 }); view.keepTo(ground);
  near(90 - (view.orbit.maxPolarAngle * 180) / Math.PI, 20, 0.1, 'lowest view');
  view.eye.position.set(3, 1, 3.5); view.orbit.target.set(3, 0, 3); view.update('orbit', 0.1);
  near((view.orbit.getDistance() * 1440) / ((450 / Math.tan((view.eye.fov * Math.PI) / 360))), 2.5, 0.01, 'metres across');
  view.orbit.target.x += 500; view.eye.position.x += 500; view.update('orbit', 0.1);
  assert.ok(view.orbit.target.x < 8.4 + 4.01, `${view.orbit.target.x}`);
});

// ways between the ways of looking
const size: Size = { width: 1440, height: 900 }, free: Insets = { left: 60, top: 40, right: 340, bottom: 52 }, STEP = 1 / 60;
const farthest = (a: number[][], b: number[][]) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));
const walkTo = (view: View) => { view.eyes.position.set(6, 1.6, 6); view.eyes.rotation.set(0, -2.6, 0, 'YXZ'); };

test('from the model to the drawing and back the camera tilts: it begins and ends exactly where the two pictures are, and nothing jumps', () => {
  for (const [from, to] of [['orbit', 'plan'], ['plan', 'orbit']] as const) {
    const view = open(size, free), corners = () => seen(view, view.lensOf(to)), start = seen(view, view.lensOf(from)), end = corners();
    view.cross(from, to, 0.6);
    let last = start, most = 0, pictures = 0;
    for (let on = true; on; pictures++) { on = view.update(to, STEP); const now = corners(); most = Math.max(most, farthest(now, last)); if (!pictures) near(farthest(now, start), 0, 12, `${from} to ${to}, first picture`); if (!on) near(farthest(now, end), 0, 0.01, 'the end'); last = now; }
    assert.ok(pictures >= 36 && pictures <= 38, `${pictures} pictures in 0.6 seconds`);
    // 36 pictures for this way: a soft start and end take twice as long as the middle
    assert.ok(most < (farthest(start, end) / 36) * 3, `${from} to ${to}: ${most} pixels from one picture to the next`);
  }
});

test('a walker is reached from above: the camera comes down where somebody stands, and looks where he looks', () => {
  for (const [from, to] of [['orbit', 'walk'], ['walk', 'orbit'], ['plan', 'walk'], ['walk', 'plan']] as const) {
    const view = open(size, free); walkTo(view);
    view.cross(from, to, 1.2);
    for (let on = true; on;) {
      on = view.update(to, STEP);
      const camera = view.lensOf(to), { position } = camera, aside = Math.hypot(position.x - 6, position.z - 6);
      // walls are up to 3 metres high: below that it has to be in the room already
      if (position.y < 3.1) assert.ok(aside < 0.5, `${from} to ${to}: ${aside} metres beside the walker at a height of ${position.y}`);
      // and nobody loses the home on the way
      else assert.ok(seen(view, camera).some(([x, y]) => x > 0 && y > 0 && x < size.width && y < size.height), `${from} to ${to}: only the mat is in the picture`);
    }
    near(farthest(seen(view, view.lensOf(to)), seen(view, { walk: view.eyes, orbit: view.eye, plan: view.top }[to])), 0, 0.01, 'the end');
  }
});

test('whoever takes hold of the picture, or asks for less motion, is there at once', () => {
  const view = open(size, free);
  view.cross('plan', 'orbit', 0.6); view.update('orbit', STEP); assert.ok(view.crossing); assert.notEqual(view.lensOf('orbit'), view.eye);
  view.orbit.dispatchEvent({ type: 'start' }); assert.ok(!view.crossing); assert.equal(view.lensOf('orbit'), view.eye);
  view.cross('orbit', 'plan', 0); assert.ok(!view.crossing); assert.equal(view.lensOf('plan'), view.top);
});

test('a thing is brought out from behind a panel for the place where the picture comes to rest, also while the camera is still on its way', () => {
  const bed = new THREE.Box3(new THREE.Vector3(6.4, 0, 1), new THREE.Vector3(8, 0.6, 3)), beside: Insets = { left: 60, top: 40, right: 640, bottom: 52 };
  for (const mode of ['orbit', 'plan'] as const) {
    const show = (way: boolean) => {
      const view = open(size, { left: 60, top: 40, right: 60, bottom: 52 });
      if (way) view.cross(mode === 'orbit' ? 'plan' : 'orbit', mode, 0.6);
      view.cover(size, beside, way ? 0.25 : 0); view.show(mode, bed, beside, true);
      while (view.update(mode, STEP));
      return seen(view, view.lensOf(mode));
    };
    near(farthest(show(true), show(false)), 0, 0.5, mode);
  }
});

test('after the drawing was zoomed with the wheel, a thing is still brought out to the right place, and a panel keeps the zoom', () => {
  const view = open(size, { left: 60, top: 40, right: 60, bottom: 52 }), chair = new THREE.Box3(new THREE.Vector3(7.4, 0, 1), new THREE.Vector3(7.9, 0.8, 1.5)), beside: Insets = { left: 60, top: 40, right: 640, bottom: 52 };
  view.top.zoom *= 2; view.top.updateProjectionMatrix(); view.pan.dispatchEvent({ type: 'change' });
  const zoomed = view.planScale;
  view.show('plan', chair, beside, true);
  near(view.planScale, zoomed, 1e-9, 'the zoom');
  view.top.updateMatrixWorld();
  const [x] = [chair.max.clone().project(view.top)].map(p => ((p.x + 1) / 2) * size.width);
  near(x, size.width - 640 - 16, 0.5, 'the chair stands beside the panel');
  view.cover(size, beside, 0.25); view.cover(size, { left: 60, top: 40, right: 60, bottom: 52 }, 0);
  near(view.planScale, zoomed, 1e-6, 'the zoom after a panel came and went');
});

test('the view knows whether a home that has grown still stands in the free part, also while a panel is pushing it aside', () => {
  const insets: Insets = { left: 60, top: 40, right: 60, bottom: 52 }, flat = [[0, 0], [8.4, 0], [8.4, 7.8], [0, 7.8]].map(([x, z]) => new THREE.Vector3(x, 0, z));
  for (const mode of ['orbit', 'plan'] as const) {
    const view = open(size, insets), home = mode === 'orbit' ? points : flat, more = (by: number) => [...home, new THREE.Vector3(8.4 + by, 0, 4)];
    assert.ok(view.holds(mode, home), mode); assert.ok(view.holds(mode, more(0.2)), `${mode}: a little over the edge is no reason to move`); assert.ok(!view.holds(mode, more(6)), `${mode}: new rooms`);
    view.cover(size, { ...insets, right: 640 }, 0.25);
    assert.ok(view.holds(mode, home), `${mode}: it comes to rest beside the panel`);
  }
});

test('to show a home whole again the camera steps back without turning, and only if it has to', () => {
  const insets: Insets = { left: 60, top: 40, right: 60, bottom: 52 }, corners = [[0, 0], [8.4, 0], [8.4, 7.8], [0, 7.8]].map(([x, z]) => new THREE.Vector3(x, 0, z));
  for (const mode of ['orbit', 'plan'] as const) for (const seconds of [0, 0.25]) {
    const view = open(size, insets), what = `${mode} in ${seconds} s`;
    if (mode === 'orbit') void view.move(mode, { azimuth: 120, elevation: 60 }, 0);
    view.stepBack(mode, corners, 0);
    const at = view.camera(mode).at; assert.ok(view.holds(mode, corners, 1), what);
    view.stepBack(mode, corners, 0); assert.deepEqual(view.camera(mode).at, at, `${what}: nothing to do`);
    void view.move(mode, { at: [at[0] - 90, at[1] + 60] }, 0); assert.ok(!view.holds(mode, corners, 1), what);
    // a panel opens at the same time
    view.cover(size, { ...insets, right: 500 }, seconds); view.stepBack(mode, corners, seconds);
    if (seconds) { const before = view.planScale; view.update(mode, 0.001); near(view.planScale, before, 0.1, `${what}: nothing jumps`); while (view.update(mode, STEP)); }
    assert.ok(view.holds(mode, corners, 1), `${what}: it is whole`);
    if (mode === 'orbit') { const { azimuth, elevation } = view.camera(mode); near(azimuth, 120, 1e-6, 'azimuth'); near(elevation, 60, 1e-6, 'elevation'); }
  }
});
