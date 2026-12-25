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
      s.setInsets(insets); await s.settled();
      const box = s.canvas.getBoundingClientRect();
      return { to, same, is: s.camera(), corners: corners.map(p => s.screenOf(p)), free: [insets.left, insets.top, box.width - insets.right, box.height - insets.bottom] };
    });
    assert.equal(seen.same, true);
    for (const k of ['azimuth', 'elevation']) near(seen.is[k], seen.to[k], 0.2, k);
    near(seen.is.distance, seen.to.distance, 2, 'distance'); near(seen.is.at[0], seen.to.at[0], 1, 'x'); near(seen.is.at[1], seen.to.at[1], 1, 'y');
    for (const [x, y] of seen.corners) assert.ok(x >= seen.free[0] - 2 && x <= seen.free[2] + 2 && y >= seen.free[1] - 2 && y <= seen.free[3] + 2, `a corner lies outside: ${Math.round(x)}, ${Math.round(y)} in ${seen.free}`);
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
  await part('film', 'the film opens doors to a right angle and takes leaves out, cuts the walls that could hide the way, and lays outlines on the floor or on the mat; the small picture can be switched on and off; nothing stays behind', async () => {
    const page = await open('&home=courtyard');
    const seen = await page.run(async () => {
      const s = window.planner.view.studio, state = window.planner.home.getState(), sofa = state.design.furniture.find(f => f.catalogId === 'sofa-3');
      s.setSettings({ labels: false, walls: 'low' }); s.setSettings = () => {};
      // the doors of the bedroom and the bathroom stand open in this home, the one to the courtyard is shut now: the film changes all three
      state.toggleDoor('d-yard');
      const V = s.eye.position.constructor, shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
      /** How far each door is open, in degrees or as a share, as its leaf really stands in the picture. */
      const doors = () => Object.fromEntries(state.home.doors.map(d => {
        const leaves = []; s.shell.group.traverse(o => { if (shown(o) && o.userData.id === (d.kind === 'slide' ? `${d.id}.glass` : `${d.id}.leaf`)) leaves.push(o); });
        if (!leaves.length) return [d.id, 'none'];
        s.scene.updateMatrixWorld();
        if (d.kind === 'slide') { const at = leaves.map(o => new V().setFromMatrixPosition(o.matrixWorld).x); return [d.id, at.length < 2 ? 'half' : Math.abs(at[0] - at[1]) < 0.01 ? 'open' : 'shut']; }
        const along = new V().setFromMatrixColumn(leaves[0].matrixWorld, 0), wall = d.axis === 'x' ? along.x : along.z;
        return [d.id, Math.round((Math.acos(Math.min(1, Math.abs(wall))) * 180) / Math.PI * 10) / 10];
      }));
      const walls = () => Object.fromEntries(s.shell.parts.map(p => [p.id, Math.round(s.shell.heightOf(p) * 100)]));
      const sheets = () => { const list = []; s.marks.group.traverse(o => { if (o.isMesh) list.push(Math.round(o.matrixWorld.elements[13] * 1000)); }); return list.sort((a, b) => a - b); };
      const now = () => ({ doors: doors(), walls: walls(), geometries: s.renderer.info.memory.geometries, textures: s.renderer.info.memory.textures, programs: s.renderer.info.programs.length, materials: new Set((() => { const l = []; s.scene.traverse(o => o.isMesh && l.push(o.material)); return l; })()).size });
      await s.settled(); await s.still(320, 200, 'image/webp');
      s.setOutlines([{ at: [400, 200], size: [228, 83], angle: 0, tone: 'measure', filled: true }]); await s.settled(); s.setOutlines([]); await s.settled();
      const before = now();
      const open = s.open(['d-gate', 'd-yard'], ['d-bed']), low = s.cut(34), pale = s.pale(state.design.furniture.slice(0, 9).map(f => f.id));
      s.setOutlines([{ at: [400, 200], size: [228, 83], angle: 30, tone: 'measure', filled: true }, { at: [713, 1000], size: [228, 83], angle: 90, tone: 'measure', filled: true }, { at: [713, 780], size: [228, 83], angle: 90, tone: 'wrong' }]);
      const box = s.piece({ ...sofa, id: 'film' }), out = s.add(box); await s.settled();
      const during = now(), lie = sheets();
      // in another order than they came
      open(); const gate = doors()['d-gate']; out(); pale(); s.setOutlines([]); low(); low();
      await s.settled(); await s.still(320, 200, 'image/webp');
      const after = now();
      // the small picture: the other view in this rectangle, and gone again
      const calls = async () => { let last = 0; const stop = s.onDrawn(() => { last = s.renderer.info.memory.textures; }); s.wake(); await s.settled(); stop(); return last; };
      const without = await calls(); s.setSecond({ left: 20, top: 30, width: 320, height: 224 }); const withIt = await calls(), state2 = s.second.state; s.setSecond(null); const again = await calls();
      return { before, during, after, lie, gate, small: { without, withIt, again, state2 } };
    });
    const said = JSON.stringify(seen);
    assert.deepEqual(seen.before.doors, { 'd-front': 0, 'd-bed': 88, 'd-bath': 88, 'd-yard': 'shut', 'd-gate': 0 }, said);
    assert.deepEqual(seen.during.doors, { 'd-front': 0, 'd-bed': 'none', 'd-bath': 0, 'd-yard': 'open', 'd-gate': 90 }, said);
    // the two sides behind the home stay whole, like in the still picture that the film begins with
    for (const [id, height] of Object.entries(seen.during.walls)) assert.equal(height, ['outer north', 'outer west'].includes(id) ? 300 : 34, `${id}: ${said}`);
    assert.ok(Object.values(seen.before.walls).includes(110), said);
    // two on the floor of a room, one on the mat outside, twelve centimetres lower
    assert.deepEqual(seen.lie, [-102, -94, 18, 26, 30], said);
    assert.equal(seen.gate, 0, 'the gate shuts at once');
    // walls that nobody has looked at since then are not on the graphics card yet, so there may be fewer shapes
    assert.ok(seen.after.geometries <= seen.before.geometries, said); assert.deepEqual({ ...seen.after, geometries: 0 }, { ...seen.before, geometries: 0 }, said);
    assert.equal(seen.during.programs, seen.before.programs, said);
    assert.ok(seen.small.state2 === 'soft' && seen.small.withIt > seen.small.without && seen.small.again === seen.small.without, said);
    await page.done();
  });

  await part('ways', 'one click leads the walker through doors that open in time; the page is told about each of them once; the arrows turn him', async () => {
    const page = await open('&home=family');
    const seen = await page.run(async () => {
      const s = window.planner.view.studio, st = () => window.planner.home.getState(), { home } = st(), told = [], frame = () => new Promise(next => requestAnimationFrame(next));
      s.events.near = door => { told.push(door); if (!st().design.openDoors.includes(door)) st().toggleDoor(door); };
      const outside = s.glideTo([100, 100]);
      st().setDoors(false); s.setMode('walk'); await s.settled();
      // from the living room into a room behind two closed doors
      const to = home.rooms.find(r => r.id === 'parents-bath'), [x, z] = to.labelPos, from = s.walker(), start = { told: [...told] }, leads = s.glideTo([x * 100, z * 100]), began = performance.now();
      let fastest = 0, last = null, rest = s.rest;
      while (s.player.wantsToMove && performance.now() - began < 30000) {
        await frame();
        const { at } = s.walker(), now = performance.now();
        if (last && now - last.now < 200) continue;
        if (last) fastest = Math.max(fastest, (Math.hypot(at[0] - last.at[0], at[1] - last.at[1]) * 1000) / (now - last.now));
        last = { at, now };
      }
      const seconds = (performance.now() - began) / 1000; await s.settled();
      const there = s.walker(), doors = [...told];
      // into the middle of a wall, and out of the home
      const wall = home.structure.solids[0], nowhere = [s.glideTo([(wall[0] * 100 + wall[2] * 100) / 2, (wall[1] * 100 + wall[3] * 100) / 2]), s.glideTo([home.bounds[0] * 100 - 300, 0])];
      // onto the bed of the parents: he ends beside it, in the same room
      const bed = st().design.furniture.find(f => f.catalogId === 'bed-king' || f.catalogId === 'bed-double'), beside = s.glideTo([bed.position[0] * 100, bed.position[2] * 100]);
      while (s.player.wantsToMove) await frame();
      const at = s.walker().at, box = [bed.position[0] * 100, bed.position[2] * 100];
      // the arrow to the right turns him where he stands
      const before = s.walker(); s.player.key('ArrowRight', true); s.wake(); for (let i = 0; i < 400 && Math.abs(s.walker().look - before.look) < 20; i++) await frame(); s.player.key('ArrowRight', false); await s.settled();
      const turned = s.walker();
      return { outside, start, leads, rest, seconds, fastest, there, doors, nowhere, beside, from, far: Math.hypot(at[0] - box[0], at[1] - box[1]), turn: (turned.look - before.look + 360) % 360, moved: Math.hypot(turned.at[0] - before.at[0], turned.at[1] - before.at[1]), goal: [x * 100, z * 100] };
    });
    assert.equal(seen.outside, false, 'nobody walks before the walk has begun'); assert.deepEqual(seen.start.told, [], 'the front door behind him stays closed');
    assert.equal(seen.leads, true); assert.equal(seen.rest, 'moving'); assert.equal(seen.there.room, 'parents-bath', JSON.stringify(seen));
    assert.ok(new Set(seen.doors).size === seen.doors.length && seen.doors.includes('parents-door') && seen.doors.includes('parents-bath-door'), `told about ${seen.doors}`);
    assert.ok(seen.fastest > 200 && seen.fastest < 400, `${Math.round(seen.fastest)} cm in a second`);
    assert.deepEqual(seen.nowhere, [false, false]); assert.equal(seen.beside, true); assert.ok(seen.far > 40, 'he stands beside the bed');
    assert.ok(seen.turn > 15 && seen.turn < 60 && seen.moved < 0.01, `turned by ${seen.turn} degrees`);
    await page.done();
    return `${Math.round(Math.hypot(seen.there.at[0] - seen.from.at[0], seen.there.at[1] - seen.from.at[1]) / 100)} m as the crow flies in ${seen.seconds.toFixed(1)} s, doors: ${seen.doors.join(', ')}`;
  });
}
