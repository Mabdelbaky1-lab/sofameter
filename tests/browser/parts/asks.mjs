// What the page and the film ask of the 3D picture, see src/scene/page.ts.
// Every file in this folder is one or more parts of the browser test. run.mjs hands over its tools and runs them all.
import assert from 'node:assert/strict';

export default async function ({ part, open }) {
  await part('asks', 'camera, tapes, outlines, walking and the film: everything does what it says and can be taken back', async () => {
    const page = await open(), near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} instead of ${b}`);
    // the camera: there and back, and the whole home in the free part of the picture
    const seen = await page.run(async () => {
      const s = window.planner.view.studio, insets = { left: 300, top: 40, right: 20, bottom: 60 }, [x0, y0, x1, y1] = window.planner.home.getState().home.bounds.map(v => v * 100);
      const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], to = s.cameraFor(corners, { azimuth: 28, elevation: 45 }, insets), same = await s.moveCamera(to, 0);
      await s.settled();
      const box = s.canvas.getBoundingClientRect();
      return { to, same, is: s.camera(), corners: corners.map(p => s.screenOf(p)), free: [insets.left, insets.top, box.width - insets.right, box.height - insets.bottom], shift: [(s.insets.right - s.insets.left - insets.right + insets.left) / 2, (s.insets.bottom - s.insets.top - insets.bottom + insets.top) / 2] };
    });
    assert.equal(seen.same, true);
    for (const k of ['azimuth', 'elevation']) near(seen.is[k], seen.to[k], 0.2, k);
    near(seen.is.distance, seen.to.distance, 2, 'distance'); near(seen.is.at[0], seen.to.at[0], 1, 'x'); near(seen.is.at[1], seen.to.at[1], 1, 'y');
    // the picture itself still has the insets of the page: move the corners as if it had the ones that were asked for
    for (const [x, y] of seen.corners.map(([x, y]) => [x + seen.shift[0], y + seen.shift[1]])) assert.ok(x >= seen.free[0] - 2 && x <= seen.free[2] + 2 && y >= seen.free[1] - 2 && y <= seen.free[3] + 2, `a corner lies outside: ${Math.round(x)}, ${Math.round(y)} in ${seen.free}`);
    // tapes, outlines, and what the film changes: nothing stays behind
    const undone = await page.run(async () => {
      const s = window.planner.view.studio, state = window.planner.home.getState(), things = () => { let n = 0; s.scene.traverseVisible(() => n++); return n; }, count = () => s.renderer.info.memory.geometries, open = () => [...s.shell.doors.values()].filter(d => d.open > 0.5).map(d => d.door.id).sort().join();
      await s.settled();
      const tape = { from: [0, 0], to: [200, 0], tone: 'measure' }, outline = { at: [100, 100], size: [200, 90], angle: 0, tone: 'wrong' };
      s.setTapes([tape]); s.setOutlines([outline]); await s.settled(); s.setTapes([]); s.setOutlines([]); await s.settled();
      const before = { things: things(), doors: open(), geometries: count() }, ids = state.design.furniture.slice(0, 3).map(f => f.id), doors = state.plan.doors.filter(d => d.kind === 'swing').map(d => d.id);
      let steps = 0, time = 0, drawn = 0;
      const quiet = s.onDrawn(() => drawn++);
      s.setTapes([tape]); s.setOutlines([outline]);
      const sofa = state.design.furniture[0], back = [s.add(s.piece({ ...sofa, id: 'film', size: [2.4, 0.8, 1.1] })), s.hide(ids.slice(0, 2)), s.pale(ids.slice(2)), s.open(doors.slice(0, 1)), s.cut(34), s.each(dt => { steps++; time += dt; })];
      for (let i = 0; i < 400 && (steps < 8 || drawn < 8 || time < 0.25); i++) await new Promise(next => setTimeout(next, 50));
      const during = { things: things(), doors: open(), rest: s.rest, steps, time, drawn };
      quiet();
      back.reverse().forEach(undo => undo()); s.setTapes([]); s.setOutlines([]);
      await s.settled();
      const picture = new Image(); picture.src = await s.still(640, 400, 'image/webp'); await picture.decode();
      return { before, during, still: [picture.src.slice(0, 15), picture.width, picture.height], last: drawn, first: doors[0], after: { things: things(), doors: open(), geometries: count() }, rest: s.rest };
    });
    assert.deepEqual(undone.after, undone.before); assert.equal(undone.rest, 'done');
    assert.deepEqual(undone.still, ['data:image/webp', 640, 400]);
    assert.ok(undone.during.drawn > 5 && undone.last === undone.during.drawn, 'called after every picture, and not any more after that');
    assert.equal(undone.during.doors, undone.first); assert.notEqual(undone.during.things, undone.before.things);
    assert.ok(undone.during.steps > 5 && undone.during.time > 0.2 && undone.during.rest === 'moving', JSON.stringify(undone.during));
    // walking: a button that is held, and where the walker is
    assert.equal(await page.run(() => window.planner.view.studio.walker()), null);
    await page.run(() => window.planner.view.studio.setMode('walk')); await page.settled();
    const [a, b] = await page.run(async () => {
      const s = window.planner.view.studio, a = s.walker(), way = () => Math.hypot(s.walker().at[0] - a.at[0], s.walker().at[1] - a.at[1]);
      s.hold(1); for (let i = 0; i < 400 && way() < 60; i++) await new Promise(next => setTimeout(next, 50)); s.hold(0);
      await s.settled(); return [a, s.walker()];
    });
    const way = [b.at[0] - a.at[0], b.at[1] - a.at[1]], turn = (a.look * Math.PI) / 180;
    assert.ok(Math.hypot(...way) > 40 && way[0] * Math.sin(turn) - way[1] * Math.cos(turn) > 40, JSON.stringify({ a, b }));
    await page.done();
    return `${undone.during.steps} steps, ${Math.round(Math.hypot(...way))} cm walked`;
  });
}
