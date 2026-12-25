// The picture itself, read point by point: the mat, the walls that are cut low, the soft light at rest and the view from above.
import assert from 'node:assert/strict';
import { CATALOG } from '../../../src/furniture/catalog.ts';
import { MATERIALS } from '../../../src/materials/library.ts';

/** Runs in the page: changes of every kind, one picture after each, and then the first home again. Says what the graphics card holds. */
async function changes({ count, seed, items, materials }) {
  const s = window.planner.view.studio, st = () => window.planner.home.getState(), file = window.firstHome ??= st().homeFile();
  // the same changes in every run
  let number = seed;
  const dice = (a, b) => { number = (number * 48271) % 2147483647; return a + (number / 2147483647) * (b - a); }, one = list => list[Math.floor(dice(0, list.length))];
  // every colour of wood has a pattern of its own
  const colour = () => `#${Math.floor(dice(0x202020, 0xf0f0f0)).toString(16)}`, own = part => ({ [part]: { materialId: 'wood-oak', color: colour() } }), any = () => one(st().design.furniture), spot = () => [dice(0, 900), dice(0, 700)], done = [], film = [];
  // unused materials stay for a while, for undo. How many textures they have depends on chance
  if (!window.sweeping) { window.sweeping = s.materials.sweep.bind(s.materials); s.materials.sweep = used => window.sweeping(used, 0); }
  // the page would put its own settings back
  const setSettings = window.settling ??= s.setSettings.bind(s); s.setSettings = () => {};
  const kinds = {
    wall: () => { const { plan } = st(); st().setPlan({ ...plan, rooms: plan.rooms.map(r => (r.id === 'balcony' ? { ...r, corners: r.corners.map(([x, y]) => [x, y < -100 ? Math.round(dice(-260, -160)) : y]) } : r)) }); },
    room: () => { const { plan } = st(), x = 1700, more = plan.rooms.some(r => r.id === 'more'); st().setPlan({ ...plan, rooms: more ? plan.rooms.filter(r => r.id !== 'more') : [...plan.rooms, { id: 'more', use: 'living', corners: [[x, 0], [x + 400, 0], [x + 400, 300], [x, 300]] }] }); },
    nothing: () => { st().openHome({ plan: { ...file.plan, rooms: [], doors: [], windows: [], fixtures: [], start: undefined }, designs: [], pictures: file.pictures }); return () => st().openHome(file); },
    add: () => { const { id, size } = one(items); st().addFurniture({ catalogId: id, position: [dice(4, 8), 0, dice(1, 6)], rotationY: 90 * Math.floor(dice(0, 4)), size: size.map(v => v * dice(0.8, 1.2)) }); },
    change: () => st().changeFurniture(any().id, dice(0, 1) < 0.5 ? { rotationY: 90 * Math.floor(dice(0, 4)) } : { size: any().size.map(v => v * dice(0.9, 1.1)) }),
    remove: () => st().removeFurniture([any().id]),
    paint: () => { const room = one(st().plan.rooms).id; st().paintSurfaces([`${room}.floor`, `${room}.wall.north`], { materialId: one(materials), color: colour() }); },
    light: () => st().setLight(one(['day', 'evening', 'night'])),
    doors: () => st().setDoors(dice(0, 1) < 0.5),
    mode: () => s.setMode(one(['orbit', 'plan', 'walk'])),
    undo: () => { for (let i = 0; i < 3; i++) st().undo(); st().redo(); },
    design: () => { if (st().designs.length > 1) st().removeDesign(st().design.id); else st().addDesign('B', true); },
    marks: () => { const id = any().id; s.setSelection({ kind: 'furniture', id }, { kind: 'surface', id: `${one(st().plan.rooms).id}.floor` }); s.setSwings([one(st().plan.doors).id]); s.setTapes([{ from: spot(), to: spot(), tone: one(['measure', 'wrong']) }]); s.setOutlines([{ at: spot(), size: [90, 200], angle: dice(0, 360), tone: 'measure', filled: dice(0, 1) < 0.5 }]); s.setBigTape(dice(0, 1) < 0.5); },
    // the pointer leaves the picture and comes back, and then something else changes
    ghost: async () => { const { id, size, part } = one(items), item = { id: 'ghost', catalogId: id, position: [5, 0, 3], rotationY: 0, size, materials: own(part) }; for (const shown of [item, null, item]) { s.setGhost(shown, dice(0, 1) < 0.5); await picture(); } kinds.paint(); return () => s.setGhost(null); },
    film: () => { const { id, size, part } = one(items), item = any(), thing = s.piece({ id: 'film', catalogId: id, position: [0, 0, 0], rotationY: 0, size, materials: own(part) }); film.push(s.add(thing), s.hide([item.id]), s.pale([any().id, any().id]), s.open([one(st().plan.doors).id]), s.cut(34)); while (dice(0, 1) < 0.9 && film.length) film.shift()(); },
    second: () => { const w = one([116, 240, 320]); s.setSecond(dice(0, 1) < 0.3 ? null : { left: 20, top: 100, width: w, height: Math.round(w * 0.7) }); },
    still: async () => { await s.still(120, 80, 'image/webp', 0.5); },
    settings: () => setSettings({ walls: one(['full', 'low']), quality: one(['low', 'medium', 'high']), labels: dice(0, 1) < 0.5, lang: one(['en', 'ar']) }),
  };
  const picture = () => new Promise(seen => { const stop = s.onDrawn(() => { stop(); seen(); }); s.wake(); });
  for (let i = 0; i < count; i++) {
    // every kind comes, the first ones in turn and the others by chance
    const names = Object.keys(kinds), name = i < names.length ? names[i] : one(names), back = await kinds[name]();
    done.push(name); await picture();
    if (typeof back === 'function') { back(); await picture(); }
    if (i % 20 === 19) await s.settled();
  }
  film.forEach(back => back());
  s.setGhost(null); s.setSwings([]); s.setTapes([]); s.setOutlines([]); s.setBigTape(false); s.setSecond(null); s.setSelection(null, null); s.setMode('orbit');
  st().openHome(file);
  // every run ends in the same way, so that the same things have their programs
  for (const quality of ['low', 'high']) for (const time of ['evening', 'night', 'day']) { setSettings({ walls: 'low', quality, labels: true, lang: 'en' }); st().setLight(time); await s.settled(); await s.still(8, 8, 'image/png'); }
  st().openHome(file); await s.settled();
  // walls and pieces that were hidden all the time are not on the graphics card yet: seen once, everything counts and nothing depends on chance
  const hidden = []; s.scene.traverse(o => { if (!o.visible) hidden.push(o); });
  for (const o of hidden) o.visible = true;
  s.renderer.render(s.scene, s.lens);
  for (const o of hidden) o.visible = false;
  const { memory, programs } = s.renderer.info;
  // a material that nobody has thrown away still counts as a user of its programs
  const users = programs.reduce((sum, p) => sum + p.usedTimes, 0);
  return { holds: { geometries: memory.geometries, textures: memory.textures, programs: programs.length, users, things: s.scene.children.length, names: s.labels.element.childElementCount }, done: new Set(done).size };
}

/** Runs in the page: in which rooms are the lights in the evening, seen from outside or by a walker at the front door? */
async function lit(mode) {
  const s = window.planner.view.studio, { rooms } = s.home;
  window.planner.home.getState().setLight('evening'); s.setMode(mode); await s.settled();
  const roomOf = ({ x, z }) => rooms.find(r => r.rects.some(([x0, y0, x1, y1]) => x > x0 && x < x1 && z > y0 && z < y1)).id;
  return { rooms: rooms.map(({ id, area }) => ({ id, area })), lights: s.lights.lamps.filter(l => l.intensity > 0).map(l => roomOf(l.position)) };
}

/** Runs in the page: does the light on a wall run in stairs? The wall behind the front door of the family home, in the evening. The mean
 *  brightness of small squares side by side, and how far each of them lies beside the middle of its two neighbours. */
async function stairs() {
  const s = window.planner.view.studio, SIDE = 12;
  window.planner.home.getState().setLight('evening'); s.setMode('walk'); await s.settled();
  const { width, height } = s.canvas, picture = new Image();
  picture.src = await s.still(width, height, 'image/png'); await picture.decode();
  const pen = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
  pen.drawImage(picture, 0, 0);
  const wide = Math.floor((width * 0.36) / SIDE), high = Math.floor((height * 0.1) / SIDE), { data } = pen.getImageData(Math.round(width * 0.27), Math.round(height * 0.1), wide * SIDE, high * SIDE);
  const mean = (i, j, k) => { let sum = 0; for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) sum += data[4 * ((j * SIDE + y) * wide * SIDE + i * SIDE + x) + k]; return sum / SIDE ** 2; };
  const beside = [];
  for (let j = 0; j < high; j++) for (let i = 1; i + 1 < wide; i++) for (const k of [0, 1, 2]) beside.push(Math.abs(mean(i, j, k) - (mean(i - 1, j, k) + mean(i + 1, j, k)) / 2));
  beside.sort((a, b) => a - b);
  return { squares: wide * high, most: beside[Math.floor(beside.length * 0.95)] };
}

/** Runs in the page: what hangs in the air, and what is missing although its wall is there. A ray from the upper edge of each thing looks for
 *  the wall behind it, or for a window in it; from above everything counts that begins below the cut. */
async function hanging(mode, azimuth) {
  const s = window.planner.view.studio, Vector = s.sun.position.constructor, { ray } = s, wrong = [];
  const isShown = o => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
  s.setSettings({ walls: 'low' }); s.setMode(mode); if (mode === 'orbit') s.moveCamera({ azimuth }, 0);
  await s.settled();
  const bodies = [...s.shell.meshes].filter(isShown), told = { shown: 0, gone: 0 };
  for (const { item: { catalogId, id, position: [x, low, z], rotationY, size: [, h] }, def, group } of s.pieces.values()) {
    if (def.stand !== 'wall') continue;
    const angle = (rotationY * Math.PI) / 180, out = new Vector(Math.sin(angle), 0, Math.cos(angle)), from = new Vector(x, mode === 'plan' ? low + 0.01 : low + h - 0.01, z).addScaledVector(out, 0.02);
    ray.set(from, out.negate()); ray.far = 0.2;
    const held = ray.intersectObjects(bodies, false).length > 0;
    ray.far = Infinity;
    told[group.visible ? 'shown' : 'gone']++;
    if (group.visible !== held) wrong.push(`${catalogId} ${id} ${group.visible ? 'hangs in the air' : 'is missing'}`);
  }
  return { ...told, wrong };
}

/** Runs in the page: the colours of the cut edges of the walls after everything that paints them, also in the 3D file. */
async function edges() {
  const s = window.planner.view.studio, st = () => window.planner.home.getState(), told = {}, coloursIn = meshes => [...new Set(meshes.map(m => `#${m.material.color.getHexString()}`))].join(' ');
  const look = async what => { await s.settled(); told[what] = coloursIn(s.shell.surfaces.get('building.top')); };
  const inFile = () => s.contents(async things => { const found = []; things.forEach(t => t.traverse(o => { if (o.userData.id === 'building.top') found.push(o); })); return coloursIn(found); });
  await look('new home');
  st().paintSurfaces([`${st().plan.rooms[0].id}.floor`], { materialId: 'wood-oak' }); await look('a floor was painted'); told.file = await inFile();
  st().undo(); await look('undo');
  st().paintSurfaces(['building.top'], { materialId: 'paint-white', color: '#aa3322' }); await look('own colour'); told['own colour, file'] = await inFile();
  s.setMode('plan'); await look('own colour, drawing');
  st().paintSurfaces([`${st().plan.rooms[0].id}.floor`], { materialId: 'wood-oak' }); await look('own colour, drawing, a floor was painted');
  s.setMode('orbit'); await look('own colour, model again');
  return told;
}

/** Runs in the page: goes to another quality and back. What the screen shows until the first new picture, and what stays on the graphics card. */
async function qualities(time) {
  const s = window.planner.view.studio, st = () => window.planner.home.getState(), { canvas } = s, programs = () => s.renderer.info.programs.length, told = { sizes: [], early: 0, programs: [] };
  // the page would put its own settings back
  const setSettings = window.settling ??= s.setSettings.bind(s); s.setSettings = () => {};
  // the programs of the first pictures belong to another time of the day
  setSettings({ quality: 'medium' }); st().setLight(time); await s.settled();
  // a material that is not seen any more waits for undo, with its programs
  st().paintSurfaces([`${st().plan.rooms[0].id}.floor`], { materialId: 'terrazzo', color: '#c0c8d0' }); await s.settled(); st().undo();
  setSettings({ quality: 'high' }); await s.settled();
  told.programs.push(programs());
  for (const quality of ['low', 'medium', 'high']) {
    const { width, drawnFrames } = { width: canvas.width, drawnFrames: s.drawnFrames };
    setSettings({ quality });
    // a canvas with a new size is empty until something is drawn
    while (s.drawnFrames === drawnFrames) { if (canvas.width !== width) told.early++; await new Promise(requestAnimationFrame); }
    await s.settled(); told.sizes.push(canvas.width / canvas.clientWidth); told.programs.push(programs());
  }
  return told;
}

/** Runs in the page: what is seen, picture by picture, while a new room or piece grows, a piece turns and a home is put away. */
async function motions(place) {
  const s = window.planner.view.studio, st = () => window.planner.home.getState(), told = {}, { width, clientWidth } = s.canvas, k = width / clientWidth;
  const counts = () => { const { memory, programs } = s.renderer.info; return [memory.geometries, memory.textures, programs.length, s.scene.children.length]; };
  const watch = async (change, look) => {
    const begun = performance.now(), seen = [], stop = s.onDrawn(() => { if (s.rest === 'moving') seen.push([performance.now() - begun, look()]); });
    change(); await s.settled(); stop();
    return seen;
  };
  const piece = id => s.pieces.get(id)?.group, wall = () => Math.max(0, ...[...s.shell.meshes].filter(m => m.userData.id === 'new.wall.east' && m.parent.visible).map(m => { m.geometry.computeBoundingBox(); return m.matrixWorld.elements[5] * m.geometry.boundingBox.max.y + m.matrixWorld.elements[13]; }));
  const small = () => { const g = Object.assign(document.createElement('canvas'), { width: 160, height: 112 }).getContext('2d', { willReadFrequently: true }); g.drawImage(s.canvas, place.left * k, place.top * k, place.width * k, place.height * k, 0, 0, 160, 112); return g.getImageData(0, 0, 160, 112).data; };
  const differ = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]); return sum / a.length; };

  s.setSettings({ labels: false, walls: 'low' }); s.setSettings = () => {};
  const file = st().homeFile(), { plan, home, design } = st(), x = home.bounds[2] * 100, larger = { ...plan, rooms: [...plan.rooms, { ...plan.rooms[0], id: 'new', corners: [[x, 0], [x + 400, 0], [x + 400, 300], [x, 300]] }] };
  let chair;
  told.grows = await watch(() => { chair = st().addFurniture({ ...design.furniture.find(f => f.catalogId === 'armchair'), position: [2, 0, 2], rotationY: 0 }); }, () => piece(chair).scale.y);
  told.turns = await watch(() => st().changeFurniture(chair, { rotationY: 270 }), () => (piece(chair).rotation.y * 180) / Math.PI);
  told.moves = await watch(() => st().changeFurniture(chair, { position: [2.4, 0, 2] }), () => piece(chair).position.x);

  s.setMode('plan'); s.frame(); s.setSecond(place); await s.settled();
  const before = small(), pictures = await watch(() => st().setPlan(larger), () => [wall(), small(), s.second.soft.count]);
  // once everything stands, soft light is added up in the small picture: that is another light and no part of the growing
  const last = pictures.findLast(([, [, , soft]]) => !soft)[1][1];
  told.rises = pictures.map(([ms, [height]]) => [ms, height]);
  // the first picture in which the room is seen, and the first one after which nothing changes there any more
  told.seen = pictures.find(([, [, now]]) => differ(now, before) > 1)?.[0];
  told.whole = pictures.find(([, [, now]]) => differ(now, last) < 0.3)?.[0];
  st().setPlan(plan); s.setSecond(null); s.setMode('orbit'); s.frame(); await s.settled();

  // an empty plan instead of the home, and the home again: also while it is still sinking
  const empty = { plan: { name: '', ceiling: 270, walls: { outer: 20, inner: 10 }, rooms: [], doors: [], windows: [], fixtures: [] }, designs: [], pictures: file.pictures };
  const lowest = () => { const away = s.scene.children.find(c => c.children.includes(old)); return away ? away.position.y : null; };
  // the colour between the lines of the mat, one and a half metres to the right of the home: its shadow falls to the left, and far away the mat gets darker
  const [, top, right, bottom] = file.plan.rooms.reduce(([x0, y0, x1, y1], { corners }) => [Math.min(x0, ...corners.map(c => c[0])), Math.min(y0, ...corners.map(c => c[1])), Math.max(x1, ...corners.map(c => c[0])), Math.max(y1, ...corners.map(c => c[1]))], [1e9, 1e9, -1e9, -1e9]);
  const mat = () => {
    // the camera goes to the empty plan in the meantime. A place that is out of the picture by then is replaced by the nearest one in it
    const { canvas } = s, sharp = canvas.width / canvas.clientWidth, spot = s.screenOf([right + 150, (top + bottom) / 2]);
    const [x, y] = [canvas.width, canvas.height].map((size, i) => Math.max(4, Math.min(size - 44, spot[i] * sharp - 20)));
    const g = Object.assign(document.createElement('canvas'), { width: 40, height: 40 }).getContext('2d'); g.drawImage(s.canvas, x, y, 40, 40, 0, 0, 40, 40);
    const { data } = g.getImageData(0, 0, 40, 40); return [0, 1, 2].map(c => data.filter((_, i) => i % 4 === c).sort()[800]);
  };
  let old = s.shell.group;
  const round = async rest => { st().openHome(empty); if (rest) await s.settled(); else await new Promise(done => { const stop = s.onDrawn(() => { stop(); done(); }); }); st().openHome(file); await s.settled(); };
  await round(true); told.before = counts();
  told.mat = (await watch(() => s.wake(), mat)).at(-1)[1];
  old = s.shell.group; told.sinks = await watch(() => st().openHome(empty), () => [lowest(), mat()]); await s.settled();
  told.camera = s.camera(); told.left = [...s.pieces.keys()].length;
  st().openHome(file); await s.settled();
  await round(false); await round(false); await round(true);
  told.after = counts();
  return told;
}

/** Runs in the page: helpers for the checks below. They only use what the page may ask of the studio, see src/scene/page.ts. */
function tools() {
  const s = window.planner.view.studio, box = () => [s.canvas.clientWidth, s.canvas.clientHeight];
  const copy = (image) => {
    const [w, h] = box(), g = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d');
    g.drawImage(image, 0, 0, w, h);
    const { data } = g.getImageData(0, 0, w, h);
    return (x, y) => { const i = 4 * (Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))); return [data[i], data[i + 1], data[i + 2]]; };
  };
  /** Copies a picture and gives back its brightness at any point, 0 to 255. */
  const brightness = (image) => {
    const pixel = copy(image), at = (x, y) => { const [r, g, b] = pixel(x, y); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    return (x, y) => { const a = x - 0.5, b = y - 0.5, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
  };
  window.look = {
    /** The present view as a still picture. */
    async read() {
      const [w, h] = box(), image = new Image();
      image.src = await s.still(w, h, 'image/png', 1, s.view.insets); await image.decode();
      return brightness(image);
    },
    /** What the screen shows after the next picture is drawn. It can be read only right then. */
    next: () => new Promise(done => { const stop = s.onDrawn(() => { stop(); done(brightness(s.canvas)); }); }),
    /** The colours on the screen when nothing moves any more, as red, green and blue. */
    async colours() {
      let last;
      const stop = s.onDrawn(() => { last = copy(s.canvas); });
      s.wake(); await s.settled(); stop();
      return ([x, y]) => last(Math.floor(x), Math.floor(y));
    },
    inside: ([x, y], margin) => { const [w, h] = box(); return x > margin && y > margin && x < w - margin && y < h - margin; },
  };
}

/** Finds the lines of the mat beside the home and says how far each one is from its whole metre, in pixels, and how bright it is. */
async function gridLines(mode, times) {
  const s = window.planner.view.studio, { home } = window.planner.home.getState(), MAT = -12;
  s.setSettings({ labels: false, walls: 'low' }); s.setMode(mode); s.frame();
  const [x0, y0, x1, y1] = home.bounds.map(v => v * 100), found = [];
  await s.moveCamera({ at: [x1, y1], distance: s.camera().distance * times }, 0); await s.settled();
  const light = await window.look.read();
  const taken = (x, y) => home.landings.some(({ rect: [a, b, c, d] }) => x > a * 100 - 50 && x < c * 100 + 50 && y > b * 100 - 50 && y < d * 100 + 50);
  // to the south and to the east of the home: there is no shadow by day, and nothing stands in front of the mat
  const lines = [];
  for (let k = Math.floor(x0 / 100) - 5; k <= x1 / 100 + 5; k++) for (const far of [150, 250, 350]) lines.push({ k, at: [k * 100, Math.ceil(y1 / 100) * 100 + far], along: 0 });
  for (let k = Math.floor(y0 / 100) - 5; k <= y1 / 100 + 5; k++) for (const far of [150, 250, 350]) lines.push({ k, at: [Math.ceil(x1 / 100) * 100 + far, k * 100], along: 1 });
  for (const { k, at, along } of lines) {
    // nine readings side by side, because the mat has a fine grain
    const p = (by, beside = 0) => { const q = [...at]; q[along] += by; q[1 - along] += beside; return s.screenOf(q, MAT); }, here = p(0), beside = [-24, -18, -12, -6, 0, 6, 12, 18, 24];
    if (taken(...at) || ![here, p(-30), p(30)].every(q => q && window.look.inside(q, 24))) continue;
    const steps = Array.from({ length: 241 }, (_, i) => (i - 120) / 4), seen = steps.map(by => beside.reduce((sum, b) => sum + light(...p(by, b)), 0) / beside.length);
    // what is brighter than the mat on both sides of the line
    const mat = [...seen].sort((a, b) => a - b)[120], over = seen.map(v => Math.max(0, v - mat - 2)), sum = over.reduce((a, b) => a + b, 0);
    if (!sum) { found.push({ k, off: null, bright: 0 }); continue; }
    const middle = over.reduce((a, v, i) => a + v * steps[i], 0) / sum, q = p(middle);
    found.push({ k, off: Math.hypot(q[0] - here[0], q[1] - here[1]), bright: Math.max(...over) + 2 });
  }
  return found;
}

/** Finds the inner edges of the walls beside every corner in the view from above. Gives back how many pixels each corner of the picture
 *  lies beside the place that screenOf() names for it, or null where no edge can be seen. */
async function corners(times) {
  const s = window.planner.view.studio, { home, design } = window.planner.home.getState(), back = s.hide(design.furniture.map(f => f.id));
  s.setSettings({ labels: false, walls: 'low' }); s.setMode('plan'); s.frame();
  await s.moveCamera({ distance: s.camera().distance * times }, 0); await s.settled();
  const light = await window.look.read(), found = [], filled = home.fixtures.map(f => f.rect);
  let dim = 0;
  /** The way from the wall into the room, read at three places side by side: the top of the wall is dark, then comes the floor or a
   *  white skirting. */
  const edge = (wall, from) => {
    const way = [(wall.b[0] - wall.a[0]) / wall.length, (wall.b[1] - wall.a[1]) / wall.length], put = (along, into) => [0, 1].map(k => (wall.a[k] + way[k] * along + wall.inward[k] * into) * 100);
    const beside = [0.3, 0.45, 0.6, 0.8, 1, 1.3, 1.7].filter(d => d < wall.length / 2).map(d => (from === 'a' ? d : wall.length - d)).find(d => {
      const [x, y] = put(d, 0.1).map(v => v / 100);
      return wall.spans.some(([s0, s1]) => d > s0 && d < s1) && wall.openings.every(o => d < o.s0 - 0.15 || d > o.s1 + 0.15) && !filled.some(([x0, y0, x1, y1]) => x > x0 - 0.15 && x < x1 + 0.15 && y > y0 - 0.15 && y < y1 + 0.15);
    });
    if (beside === undefined) return undefined;
    const at = (into, along = beside) => s.screenOf(put(along, into)), [o, one] = [at(0), at(1)], scale = Math.hypot(one[0] - o[0], one[1] - o[1]);
    if (![at(-0.1), at(0.25)].every(q => window.look.inside(q, 4))) return undefined;
    const read = into => [-0.04, 0, 0.04].reduce((sum, by) => sum + light(...at(into, beside + by)), 0) / 3, dark = read(-0.05), bright = Math.max(read(0.008), read(0.06)), half = (dark + bright) / 2;
    // black tiles in a shadow are as dark as the top of a wall
    if (bright - dark < 25) { dim++; return undefined; }
    for (let i = -40; i < 40; i++) { const u = i / 10 / scale, v = (i + 1) / 10 / scale; if (read(u) <= half && read(v) > half) return u * scale; }
    return null;
  };
  for (const room of home.rooms) for (const wall of room.walls) {
    const next = room.walls.find(w => Math.hypot(w.a[0] - wall.b[0], w.a[1] - wall.b[1]) < 1e-6);
    if (!next) continue;
    const sides = [edge(wall, 'b'), edge(next, 'a')];
    // a corner under a panel or beside a door on both sides says nothing
    if (!sides.includes(undefined)) found.push({ corner: `${room.id} ${wall.b}`, off: sides.includes(null) ? null : Math.hypot(...sides) });
  }
  const [x, y] = s.screenOf([0, 0]), [x1] = s.screenOf([100, 0]), [, y1] = s.screenOf([0, 100]);
  back();
  return { found, dim, right: x1 - x, down: y1 - y };
}

/** The small picture of the other view: what it shows, when it changes, what it leaves alone and what stays behind. */
async function otherView(place) {
  const s = window.planner.view.studio, st = () => window.planner.home.getState(), { width, height, clientWidth } = s.canvas, k = width / clientWidth, told = {};
  const paper = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
  // the screen can be read only in the moment in which it is drawn
  const screen = paper(width, height), stop = s.onDrawn(() => screen.drawImage(s.canvas, 0, 0));
  const spot = [place.left, place.top, place.width, place.height].map(v => v * k), small = () => screen.getImageData(...spot).data;
  const around = () => { const rest = paper(width, height); rest.drawImage(screen.canvas, 0, 0); rest.clearRect(...spot); return rest.getImageData(0, 0, width, height).data; };
  const differ = (a, b) => { let sum = 0, most = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); sum += d; if (d > most) most = d; } return { mean: sum / a.length, most }; };
  const counts = () => { const { memory, programs } = s.renderer.info; return [memory.geometries, memory.textures, programs.length]; };
  const alone = async eye => { const image = new Image(), g = paper(spot[2], spot[3]); image.src = await s.soft.picture(eye, spot[2], spot[3], 'image/png', 1); await image.decode(); g.drawImage(image, 0, 0); return g.getImageData(0, 0, spot[2], spot[3]).data; };
  const look = async mode => { s.setMode(mode); s.frame(); if (mode === 'orbit') await s.moveCamera({ azimuth: 32, elevation: 42 }, 0); await s.settled(); };

  const { plan, home } = st(), x = home.bounds[2] * 100, larger = { ...plan, rooms: [...plan.rooms, { ...plan.rooms[0], id: 'new', corners: [[x, 0], [x + 400, 0], [x + 400, 300], [x, 300]] }] };

  s.setSettings({ labels: false, walls: 'low' });
  // the page gives the studio its own settings again after it has kept a changed home
  s.setSettings = () => {};
  st().setDoors(home.doors.filter(d => d.kind === 'swing').map(d => d.id));
  // everything has been in the picture once before anything is counted
  st().setPlan(larger); await look('orbit'); await s.still(8, 8, 'image/png'); st().setPlan(plan);
  await look('walk'); const walk = small();
  await look('orbit'); await look('plan');
  const without = around(), empty = small(), before = counts();

  s.setSecond(place); await s.settled();
  told.around = differ(around(), without).most;
  const model = small(), eye = s.second.eye;
  told.shown = differ(model, empty).mean;

  let still = 0;
  const watch = s.onDrawn(() => { still = Math.max(still, differ(small(), model).most); });
  await s.moveCamera({ distance: s.camera().distance * 1.3 }, 0.3); await s.settled(); watch();
  told.still = still;

  const at = performance.now();
  st().setPlan(larger);
  while (differ(small(), model).mean < 2 && performance.now() - at < 3000) await new Promise(requestAnimationFrame);
  told.follows = performance.now() - at;
  st().setPlan(plan); await look('plan');
  told.back = differ(small(), model).mean;

  await look('orbit');
  const drawing = small(), above = s.second.eye;
  told.model = differ(model, await alone(eye)).mean;
  await look('plan');
  told.drawing = differ(drawing, await alone(above)).mean;
  await look('walk');
  told.walk = differ(small(), walk).most;

  await look('plan'); s.setSecond(null); await s.settled();
  told.gone = differ(small(), empty).most;
  stop();
  return { ...told, before, after: counts() };
}

/** How much of the floor of each room is not hidden by a wall, and which outer walls can be seen in their upper half. */
async function rooms(turn) {
  const s = window.planner.view.studio, { home, design } = window.planner.home.getState(), back = s.hide(design.furniture.map(f => f.id));
  s.setSettings({ labels: false, walls: 'low' }); s.setMode('orbit'); s.frame();
  await s.moveCamera({ azimuth: s.camera().azimuth + turn }, 0); await s.settled();
  const box = s.canvas.getBoundingClientRect(), hit = (x, y, height) => { const at = s.screenOf([x, y], height); return at && s.pick(box.left + at[0], box.top + at[1]); };
  const floors = home.rooms.map(room => {
    let all = 0, seen = 0;
    for (const [a, b, c, d] of room.rects) for (let x = a + 0.1; x < c; x += 0.2) for (let y = b + 0.1; y < d; y += 0.2) {
      const target = hit(x * 100, y * 100, room.floorLevel * 100)?.target.id ?? '';
      // toilets, basins and showers belong to the room and hide less than a wall
      all++; if (target === `${room.id}.floor` || home.fixtures.some(f => target.startsWith(`${f.id}.`))) seen++;
    }
    const [x0, y0, x1, y1] = room.bounds;
    return { room: room.id, narrow: Math.min(x1 - x0, y1 - y0) < 2, share: seen / all };
  });
  const lone = home.rooms.flatMap(r => r.walls.filter(w => !r.outdoor && w.height > 2.5).map(w => {
    // the middle of the longest piece without an opening
    const [t0, t1] = w.spans.flatMap(([a, b]) => [a, ...w.openings.filter(o => o.s0 > a && o.s1 < b).flatMap(o => [o.s0, o.s1]), b].reduce((list, v, i, l) => (i % 2 ? [...list, [l[i - 1], v]] : list), [])).sort((p, q) => q[1] - q[0] - p[1] + p[0])[0], t = (t0 + t1) / 2 / w.length;
    const at = [0, 1].map(k => (w.a[k] + (w.b[k] - w.a[k]) * t) * 100), out = [0, 1].map(k => at[k] - w.inward[k] * 100);
    const [x0, y0, x1, y1] = home.bounds.map(v => v * 100), outer = out[0] < x0 || out[0] > x1 || out[1] < y0 || out[1] > y1;
    return outer ? { wall: w.id, side: w.side, high: hit(...at, w.height * 80)?.target.id === w.id } : null;
  }).filter(Boolean));
  back();
  return { floors, lone };
}

/** Changes the way of looking and watches the camera on its way. */
async function travel(mode) {
  const s = window.planner.view.studio, home = window.planner.home.getState().home, { width, height } = s.canvas.getBoundingClientRect(), seen = [];
  const inside = p => !!p && p[0] > 0 && p[1] > 0 && p[0] < width && p[1] < height, places = home.rooms.flatMap(r => [...r.polygon, r.labelPos]).map(p => p.map(v => v * 100));
  await s.settled();
  const start = performance.now(), quiet = s.onDrawn(() => { if (s.rest === 'moving' && s.view.crossing) seen.push({ time: performance.now() - start, roof: s.shell.ceilings.visible, lost: !places.some(p => inside(s.screenOf(p))) }); });
  s.setMode(mode); await s.settled(); quiet();
  // a walker who looks at a wall sees no floor any more
  const over = seen.slice(0, Math.round(seen.length * 0.7));
  return { time: seen.at(-1)?.time ?? 0, pictures: seen.length, roof: seen.filter(p => p.roof).length, lost: over.filter(p => p.lost).length };
}

export default async function ({ part, open, SAMPLES }) {
  await part('picture', 'at rest the light becomes soft; the first touch ends that within one picture', async () => {
    const page = await open('', { width: 1440, height: 900 });
    await page.run(tools);
    const seen = await page.run(async () => {
      const s = window.planner.view.studio, refresh = () => new Promise(requestAnimationFrame), { bounds: [x0, y0, , y1] } = window.planner.home.getState().home;
      s.setSettings({ labels: false, walls: 'low' }); s.frame(); await s.settled();
      const stages = [s.rest], note = () => { if (stages.at(-1) !== s.rest) stages.push(s.rest); };
      const after = async (what, until) => { what(); note(); while (s.rest !== until) { await refresh(); note(); } };
      // the whole way, without anybody who waits
      const simple = window.look.next(), from = performance.now();
      await after(() => void s.moveCamera({ azimuth: s.camera().azimuth + 1 }, 0), 'settling');
      const pause = s.soft.count, hard = await simple, frames = s.drawnFrames;
      while (!s.soft.count) await refresh();
      const began = performance.now() - from;
      while (s.rest !== 'done') { await refresh(); note(); }
      const shown = s.drawnFrames - frames, took = performance.now() - from - began, pictures = s.soft.count, soft = await window.look.read();
      // a touch in the middle of the sum
      await after(() => void s.moveCamera({ azimuth: s.camera().azimuth - 1 }, 0), 'settling');
      while (s.soft.count < 2 || s.soft.count >= pictures) await refresh();
      const drawn = s.drawnFrames, box = s.canvas.getBoundingClientRect(), touch = type => s.canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: box.left + 5, clientY: box.top + 5, button: 0 }));
      touch('pointerdown'); const touched = s.rest; await refresh(); await refresh();
      const answered = s.drawnFrames - drawn;
      for (let i = 0; i < 30; i++) await refresh();
      const held = [s.rest, s.soft.count < pictures]; touch('pointerup'); await s.settled();
      const released = [s.rest, s.soft.count];
      // how far the two pictures differ
      const [w, h] = [s.canvas.clientWidth, s.canvas.clientHeight]; let sum = 0, n = 0;
      for (let px = 4; px < w; px += 7) for (let py = 4; py < h; py += 7) { sum += hard(px, py) - soft(px, py); n++; }
      // the edge of the long shadow of whole walls on the mat: how many centimetres it takes from dark to light, without the thin lines of the grid
      s.setSettings({ walls: 'full' }); await s.moveCamera({ azimuth: 270, elevation: 60, at: [x0 * 100 - 200, (y0 + y1) * 50] }, 0); await s.settled();
      const wide = window.look.next(); s.wake();
      const edge = light => {
        const v = Array.from({ length: 400 }, (_, i) => light(...s.screenOf([x0 * 100 - 20 - i, ((y0 + y1) / 2) * 100 - 30], -12))), middle = (from, to) => v.slice(Math.max(0, from), to).sort((a, b) => a - b)[Math.floor((to - Math.max(0, from)) / 2)];
        const low = middle(30, 130), high = middle(300, 400), when = share => v.findIndex((_, i) => i > 30 && middle(i - 6, i + 7) > low + (high - low) * share);
        return when(0.8) - when(0.2);
      };
      const wideEdge = edge(await wide); await s.settled();
      return { stages, pause, began, took, shown, pictures, touched, answered, held, released, hard: wideEdge, soft: edge(await window.look.read()), brighter: sum / n };
    });
    assert.deepEqual(seen.stages, ['done', 'moving', 'settling', 'done', 'moving', 'settling']);
    assert.equal(seen.pause, 0, 'the soft light waits until nothing has moved for a moment');
    assert.ok(seen.began > 180, `it began after ${Math.round(seen.began)} ms`);
    assert.equal(seen.shown, 3, 'it is shown three times on the way');
    assert.equal(seen.pictures, 64);
    assert.equal(seen.touched, 'moving'); assert.ok(seen.answered >= 1, 'the touch is answered with the next picture');
    assert.deepEqual(seen.held, ['done', true], 'as long as the finger is down nothing is added up'); assert.deepEqual(seen.released, ['done', 64]);
    assert.ok(seen.soft > seen.hard * 2, `the edge of the shadow is ${seen.hard} cm wide in the simple light and ${seen.soft} cm in the soft light`);
    assert.ok(Math.abs(seen.brighter) < 1.5, `the picture gets ${seen.brighter.toFixed(2)} of 255 brighter when it starts to move`);
    await page.done();
    return `edge of a shadow ${seen.hard} and ${seen.soft} cm, brightness ${seen.brighter.toFixed(2)} of 255, 64 pictures in ${Math.round(seen.took)} ms`;
  });

  await part('picture', 'every room can be seen from outside in every home, because the walls on the side of the viewer are low', async () => {
    const told = [];
    for (const id of SAMPLES) {
      const page = await open(`&home=${id}`, { width: 1440, height: 900 }), before = await page.run(rooms, 0), after = await page.run(rooms, 180);
      // a wall between rooms is 1.10 m high and hides about a metre behind it: of a narrow room only a strip is left
      for (const [from, { floors }] of [['the first camera', before], ['behind', after]]) for (const { room, share, narrow } of floors) assert.ok(share > (narrow ? 0.1 : 0.4), `${id}, from ${from}: only ${Math.round(share * 100)} % of the floor of ${room} can be seen`);
      const far = side => (/north|west/.test(side) ? before : after), near = side => (/north|west/.test(side) ? after : before);
      for (const { wall, side } of before.lone) {
        assert.equal(far(side).lone.find(w => w.wall === wall).high, true, `${id}: ${wall} is far away and stands whole`);
        assert.equal(near(side).lone.find(w => w.wall === wall).high, false, `${id}: ${wall} is on the side of the viewer and low`);
      }
      assert.ok(before.lone.length >= 4, `${id}: only ${before.lone.length} outer walls`);
      told.push(`${id} ${Math.round(Math.min(...before.floors.map(f => f.share)) * 100)} %`);
      await page.done();
    }
    return told.join(', ');
  });

  await part('picture', 'in the evening the lights go into as many rooms as possible, the large ones first, and for a walker where he looks', async () => {
    const page = await open('&home=family', { width: 1200, height: 800 }), outside = await page.run(lit, 'orbit'), inside = await page.run(lit, 'walk');
    const areas = dark => outside.rooms.filter(r => dark !== outside.lights.includes(r.id)).map(r => r.area);
    assert.ok(outside.rooms.length >= outside.lights.length, 'this home does not have more rooms than lights');
    assert.equal(new Set(outside.lights).size, outside.lights.length, `two lights in one room, none in another: ${outside.lights}`);
    assert.ok(Math.max(...areas(true)) <= Math.min(...areas(false)), `a large room is dark: ${outside.lights}`);
    // from the front door he looks through the hall into the living room, which has the most lamps
    assert.ok(inside.lights.filter(id => id === 'living').length > 3 && inside.lights[0] === 'hall', `${inside.lights}`);
    await page.done();
    return `${outside.lights.length} lights for ${outside.rooms.length} rooms`;
  });

  await part('picture', 'light runs evenly along a wall in the evening, not in rings', async () => {
    const page = await open('&home=family', { width: 1200, height: 800 }), { squares, most } = await page.run(stairs);
    assert.ok(squares > 100, `only ${squares} squares`);
    assert.ok(most < 0.12, `the light runs in stairs: ${most.toFixed(2)} of 255 beside the middle`);
    await page.done();
    return `at most ${most.toFixed(2)} of 255 beside the middle of the neighbours, for 95 of 100 squares`;
  });

  await part('picture', 'what hangs on a wall is seen as long as its wall stands behind it, in every home and from every side', async () => {
    const all = { shown: 0, gone: 0 };
    for (const id of SAMPLES) {
      const page = await open(`&home=${id}`, { width: 700, height: 500 });
      for (const [mode, azimuth] of [['orbit', 28], ['orbit', 118], ['orbit', 208], ['orbit', 298], ['plan', 0]]) {
        const { wrong, shown, gone } = await page.run(hanging, mode, azimuth);
        assert.deepEqual(wrong, [], `${id}, ${mode === 'plan' ? 'from above' : `from ${azimuth} degrees`}`);
        all.shown += shown; all.gone += gone;
      }
      await page.done();
    }
    assert.ok(all.shown > 10 && all.gone > 10, `${all.shown} shown and ${all.gone} gone prove nothing`);
    return `${all.shown} times shown, ${all.gone} times gone with the wall`;
  });

  await part('picture', 'the lines of the mat lie on whole metres, from outside and from above, and every fifth one is stronger', async () => {
    const page = await open('', { width: 1440, height: 900 }), told = [];
    await page.run(tools);
    for (const mode of ['orbit', 'plan']) for (const times of [0.7, 1, 1.6]) {
      const lines = await page.run(gridLines, mode, times), where = `${mode} at ${times} times the distance`, middle = list => list.map(l => l.bright).sort((a, b) => a - b)[list.length >> 1];
      assert.ok(lines.length >= 8, `${where}: only ${lines.length} places to look at`);
      assert.deepEqual(lines.filter(l => l.off === null).map(l => l.k), [], `${where}: no line there`);
      const worst = Math.max(...lines.map(l => l.off));
      assert.ok(worst <= 1, `${where}: a line lies ${worst.toFixed(2)} pixels beside its metre`);
      const thick = lines.filter(l => l.k % 5 === 0), thin = lines.filter(l => l.k % 5);
      assert.ok(middle(thick) > middle(thin) * 1.25, `${where}: every fifth line has to be stronger: ${middle(thick)} and ${middle(thin)}`);
      told.push(`${lines.length} lines, ${worst.toFixed(2)} px`);
    }
    await page.done();
    return told.join('; ');
  });

  await part('picture', 'turning by hand goes around the middle of the picture, and nobody can move so far that the home is lost', async () => {
    // this home is the largest one and lies away from the zero point of its plan
    const page = await open('&home=family', { width: 1440, height: 900 }), looksAt = () => page.run(() => window.planner.view.studio.camera().at);
    const [x, y] = await looksAt();
    await page.drag([1200, 700], [1100, 700]); await page.settled();
    const [x1, y1] = await looksAt(), moved = Math.hypot(x1 - x, y1 - y);
    assert.ok(moved < 5, `the middle of the picture moved ${moved.toFixed(0)} cm while turning`);
    // the third button moves the picture; twelve times across the window is far beyond the home
    await page.run(() => {
      const { canvas } = window.planner.view.studio, told = (type, clientX) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'mouse', button: 2, buttons: 2, clientX, clientY: 450, bubbles: true }));
      canvas.setPointerCapture = canvas.releasePointerCapture = () => {};
      for (let i = 0; i < 12; i++) { told('pointerdown', 1300); for (let x = 1300; x >= 100; x -= 100) told('pointermove', x); told('pointerup', 100); }
      delete canvas.setPointerCapture; delete canvas.releasePointerCapture;
    });
    await page.settled();
    const [x0, y0, x2, y2] = await page.run(() => window.planner.home.getState().home.bounds), [ax, ay] = (await looksAt()).map(v => v / 100), beyond = Math.max(x0 - ax, ax - x2, y0 - ay, ay - y2);
    assert.ok(beyond > 1 && beyond <= 4.01, `the middle of the picture lies ${beyond.toFixed(2)} m beyond the home`);
    await page.done();
    return `${moved.toFixed(1)} cm while turning, at most ${beyond.toFixed(1)} m beyond the home`;
  });

  await part('picture', 'whoever draws on sees the whole home: a room beyond the edge makes the picture step back, but never under a finger or after somebody has moved the picture', async () => {
    const page = await open('&home=studio', { width: 1280, height: 800 });
    const seen = await page.run(async () => {
      const s = window.planner.view.studio, home = window.planner.home.getState();
      const room = (id, x0, y0, x1, y1) => ({ id, use: 'living', corners: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
      const put = async rooms => { home.setPlan({ name: '', ceiling: 270, walls: { outer: 20, inner: 10 }, rooms, doors: [], windows: [], fixtures: [] }); await s.settled(); return { scale: s.planScale, corner: s.screenOf([rooms.at(-1)?.corners[2][0] ?? 400, rooms.at(-1)?.corners[2][1] ?? 300]) }; };
      s.setMode('plan');
      await put([]); s.frame();
      const empty = await put([]), place = [s.screenOf([0, 0]), s.screenOf([400, 300])];
      const one = [room('a', 0, 0, 400, 300)], first = await put(one), two = [...one, room('b', 410, 0, 640, 300)], second = await put(two), three = [...two, room('c', 650, 0, 1400, 300)], third = await put(three);
      s.holdCamera(true); const four = [...three, room('d', 1410, 0, 2100, 300)], held = await put(four); s.holdCamera(false); await s.settled(); const let_go = s.planScale;
      await s.moveCamera({ at: [200, 150] }, 0); const moved = await put([...four, room('e', 2110, 0, 2800, 300)]);
      const { left, top, right, bottom } = s.canvas.getBoundingClientRect(), i = s.view.insets;
      return { empty, place, first, second, third, held, let_go, moved, free: [left + i.left, top + i.top, right - i.right, bottom - i.bottom] };
    });
    const { place: [[l, t], [r, b]], free: [x0, y0, x1, y1] } = seen;
    assert.ok(Math.abs(l + r - x0 - x1) < 2 && Math.abs(t + b - y0 - y1) < 2, `the place for the first room lies in the middle: ${[l, t, r, b]}`);
    assert.ok(seen.first.scale === seen.empty.scale && seen.second.scale === seen.empty.scale, 'as long as there is room nothing moves');
    assert.ok(seen.third.scale < seen.empty.scale && seen.third.corner[0] <= x1 + 1, `the third room is seen: ${seen.third.corner}`);
    assert.equal(seen.held.scale, seen.third.scale, 'not under a finger'); assert.ok(seen.let_go < seen.held.scale, 'but when it is lifted');
    assert.equal(seen.moved.scale, seen.let_go, 'who has moved the picture keeps it');
    await page.done();
    return `pixels per metre: ${[seen.empty, seen.first, seen.second, seen.third].map(v => v.scale.toFixed(0)).join(', ')}`;
  });

  await part('picture', 'a new room and a new piece grow from the floor, a turned piece goes the short way around, a home that is put away sinks into the mat; whoever wants less motion sees none of it', async () => {
    const place = { left: 936, top: 552, width: 320, height: 224 }, open1 = calm => open('&home=courtyard', { width: 1280, height: 800, calm });
    const page = await open1(false), said = await page.run(motions, place), values = seen => seen.map(([, v]) => v), up = list => list.every((v, i) => !i || v >= list[i - 1] - 1e-6);
    const between = (name, list, from, to) => { assert.ok(list.some(v => v > from && v < to), `${name}: nothing between ${from} and ${to}: ${list.map(v => v.toFixed(2))}`); };
    const grows = values(said.grows), turns = values(said.turns), rises = values(said.rises), sinks = values(said.sinks).map(([low]) => low).filter(low => low !== null);
    between('a piece grows', grows, 0.05, 0.95); assert.ok(up(grows) && grows.at(-1) === 1, `a piece: ${grows}`);
    between('a piece turns', turns.map(v => (v > 0 ? v - 360 : v)), -85, -5); assert.ok(Math.abs(turns.at(-1) - 270) < 0.01, `a turned piece: ${turns}`);
    assert.ok(values(said.moves).every(v => Math.abs(v - 2.4) < 1e-6), `whoever moves a piece has it at once: ${values(said.moves)}`);
    between('a room rises', rises, 0.05, 1.05); assert.ok(up(rises) && Math.abs(rises.at(-1) - 1.1) < 0.01, `a room: ${rises}`);
    between('a home sinks', sinks, -3, -0.05); assert.ok(up(sinks.map(v => -v)), `a home: ${sinks}`);
    // the light on the mat does not depend on what stands on it. On the way a wall passes by
    for (const [, [, mat]] of [said.sinks[0], said.sinks.at(-1)]) assert.ok(mat.every((c, i) => Math.abs(c - said.mat[i]) < 10), `the mat changes its colour from ${said.mat} to ${mat}`);
    assert.ok(Math.abs(said.camera.at[0] - 200) < 60 && said.left === 0, `the empty mat is not in the picture: ${JSON.stringify(said.camera)}`);
    assert.ok(said.seen < 100, `a new room is seen in the small picture after ${said.seen?.toFixed(0)} ms`);
    assert.ok(said.whole < 200, `it has its whole height there after ${said.whole?.toFixed(0)} ms`);
    assert.deepEqual(said.after, said.before, 'geometries, textures, programs and things in the scene that stay behind');
    await page.done();

    const calm = await open1(true), still = await calm.run(motions, place);
    assert.ok(values(still.grows).every(v => v === 1) && values(still.turns).every(v => Math.abs(v - 270) < 0.01) && values(still.rises).every(v => Math.abs(v - 1.1) < 0.01) && values(still.sinks).every(([low]) => low === null), `less motion: ${JSON.stringify([still.grows, still.turns, still.rises, still.sinks])}`);
    await calm.done();
    return `a new room is seen in the small picture after ${said.seen.toFixed(0)} ms and stands there after ${said.whole.toFixed(0)} ms`;
  }, 240000);

  await part('picture', 'a small picture shows the other view: the home in 3D beside the drawing, the drawing beside the home in 3D, and it changes only with the home', async () => {
    const page = await open('&home=courtyard', { width: 1440, height: 900, scale: 2 }), said = await page.run(otherView, { left: 1096, top: 652, width: 320, height: 224 });
    assert.ok(said.shown > 20, `nothing is drawn there: ${said.shown}`);
    assert.ok(said.around <= 1, `outside of the small picture something has changed by ${said.around} of 255`);
    assert.ok(said.model < 2, `it does not show the home in 3D: ${said.model} of 255`);
    assert.ok(said.drawing < 2, `it does not show the drawing: ${said.drawing} of 255`);
    assert.ok(said.still <= 1, `it changes while only the drawing is moved: ${said.still} of 255`);
    assert.ok(said.follows < 200, `a new room is there after ${said.follows.toFixed(0)} ms`);
    assert.ok(said.back < 0.5, `without the new room it is not the same picture: ${said.back} of 255`);
    assert.ok(said.walk <= 1, 'it is in the way of the walker');
    assert.ok(said.gone <= 1, 'it is still there');
    assert.deepEqual(said.after, said.before, 'geometries, textures and programs that stay behind');
    await page.done();
    return `a new room is there after ${said.follows.toFixed(0)} ms`;
  }, 240000);

  await part('picture', 'from above every corner of every room lies where screenOf() names it, in both languages, and nothing is mirrored', async () => {
    const told = [];
    for (const lang of ['en', 'ar']) for (const id of SAMPLES) {
      const page = await open(`&home=${id}`, { width: 1440, height: 900, lang });
      await page.run(tools);
      for (const times of [0.8, 1, 1.5]) {
        const { found, dim, right, down } = await page.run(corners, times), where = `${id}, ${lang}, ${times} times as far away`;
        assert.ok(right > 0 && Math.abs(right - down) < 0.01, `${where}: east is on the right and south is below`);
        // three corners fix the place, the size and the direction of a drawing
        assert.ok(found.length >= 3 && dim < found.length / 2, `${where}: only ${found.length} corners can be read, and ${dim} edges are too dark`);
        assert.deepEqual(found.filter(c => c.off === null).map(c => c.corner), [], `${where}: no edge there`);
        const worst = Math.max(...found.map(c => c.off));
        assert.ok(worst <= 1, `${where}: a corner lies ${worst.toFixed(2)} pixels beside its place`);
        told.push(...found.map(c => c.off));
      }
      await page.done();
    }
    return `${told.length} corners, at most ${Math.max(...told).toFixed(2)} px`;
  });

  await part('picture', 'between the model, the drawing and a walk the camera travels without losing the home, and it is there at once for whoever wants less motion', async () => {
    const said = [];
    for (const calm of [false, true]) {
      const page = await open('&home=courtyard', { width: 1440, height: 900, calm });
      await page.settled();
      for (const [mode, from, to] of [['plan', 500, 900], ['orbit', 500, 900], ['walk', 1100, 1500], ['orbit', 1100, 1500]]) {
        const { time, pictures, roof, lost } = await page.run(travel, mode);
        assert.equal(lost, 0, `${mode}: ${lost} pictures without anything of the home in them`);
        assert.equal(roof, 0, `${mode}: ${roof} pictures of the way show the ceilings from above`);
        if (calm) assert.equal(pictures, 0, `${mode}: the camera travels although somebody has asked for less motion`);
        else { assert.ok(pictures > 10 && time > from && time < to, `${mode}: ${pictures} pictures in ${time.toFixed(0)} ms`); said.push(`${time.toFixed(0)} ms`); }
      }
      await page.done();
    }
    return said.join(', ');
  });

  await part('picture', 'the shadow of what a film carries goes along with it: it is drawn anew with every step', async () => {
    const page = await open('&home=courtyard'), seen = await page.run(async () => {
      const s = window.planner.view.studio, lights = [], seen = { steps: 0, shadows: 0 };
      await s.settled(); s.scene.traverse(one => { if (one.isLight && one.castShadow) lights.push(one); });
      const [{ shadow }] = lights, draw = shadow.updateMatrices;
      shadow.updateMatrices = function (...what) { seen.shadows++; return draw.apply(this, what); };
      await new Promise(done => { const stop = s.each(() => { if (++seen.steps === 10) { stop(); done(); } }); });
      await s.settled(); return seen;
    });
    assert.ok(seen.shadows >= seen.steps, JSON.stringify(seen)); await page.done();
  });

  await part('picture', 'the wall of a courtyard throws its shadow on the ground inside, and the open gate one on the mat', async () => {
    const page = await open('&home=courtyard'); await page.run(tools);
    const seen = await page.run(async () => {
      const s = window.planner.view.studio, { home, design } = window.planner.home.getState(), gate = home.doors.find(d => d.id === 'd-gate');
      s.setSettings({ labels: false, walls: 'low' }); s.setSettings = () => {}; s.setMode('plan'); s.frame(); s.hide(design.furniture.map(f => f.id));
      await s.moveCamera({ distance: s.camera().distance * 1.3 }, 0); await s.settled();
      const light = await window.look.read(), around = [-6, -4, -2, 0, 2, 4, 6];
      // the mean of a small patch, because the ground has a grain and joints
      const at = (x, y, height) => { const [a, b] = s.screenOf([x, y], height); if (!window.look.inside([a, b], 10)) return NaN; const all = around.flatMap(i => around.map(j => light(a + i, b + j))); return all.reduce((sum, v) => sum + v, 0) / all.length; };
      // by day the light of the drawing comes from the east, and the walls stand 1.10 m high there
      const face = home.rooms.find(r => r.id === 'courtyard').bounds[2] * 100, hinge = gate.s1 * 100, out = home.bounds[3] * 100 + 60;
      return { wall: [at(face - 25, 640, 0), at(face - 85, 640, 0)], gate: [at(hinge - 25, out, -12), at(hinge - 110, out, -12)] };
    });
    for (const [what, [shadow, sun]] of Object.entries(seen)) assert.ok(sun > 60 && shadow < sun * 0.85, `${what}: ${shadow} in the shadow, ${sun} in the sun`);
    await page.done();
    return Object.entries(seen).map(([what, [shadow, sun]]) => `${what}: ${Math.round((shadow / sun) * 100)} % of the light`).join(', ');
  });

  await part('picture', 'a 3D file gets the whole home: walls up to the ceiling, every lamp and every picture on a wall, while the screen stays as it is', async () => {
    const page = await open('&home=courtyard'); await page.run(tools);
    const { tops, pieces, extra, before, after, difference, expected } = await page.run(async () => {
      const s = window.planner.view.studio, { home, design } = window.planner.home.getState(), { memory, programs } = s.renderer.info;
      s.setSettings({ labels: false, walls: 'low' }); s.setSettings = () => {}; await s.settled();
      const old = await window.look.read(), count = () => [memory.geometries, memory.textures, programs.length], before = count(), tops = {}, pieces = new Set(), extra = new Set();
      await s.contents(async things => things.forEach(thing => {
        thing.updateMatrixWorld(true);
        thing.traverseVisible(o => {
          if (!o.isMesh) return;
          Object.keys(o.geometry.attributes).filter(k => !['position', 'normal', 'uv'].includes(k)).forEach(k => extra.add(k));
          if (o.userData.kind === 'furniture') pieces.add(o.userData.id);
          if (o.userData.type !== 'wall') return;
          o.geometry.computeBoundingBox(); tops[o.userData.id] = Math.max(tops[o.userData.id] ?? 0, Math.round(o.geometry.boundingBox.max.y * 100));
        });
      }));
      await s.settled();
      const now = await window.look.read(), [w, h] = [s.canvas.clientWidth, s.canvas.clientHeight], places = Array.from({ length: 400 }, (_, i) => [((i % 20) + 0.5) * w / 20, (Math.floor(i / 20) + 0.5) * h / 20]);
      return { tops, pieces: pieces.size, extra: [...extra], before, after: count(), difference: Math.max(...places.map(p => Math.abs(now(...p) - old(...p)))), expected: { tops: Object.fromEntries(home.rooms.flatMap(r => r.walls).map(w => [w.id, Math.round(w.height * 100)])), pieces: design.furniture.length } };
    });
    assert.deepEqual(tops, expected.tops, 'the walls'); assert.equal(pieces, expected.pieces, 'the furniture'); assert.deepEqual(extra, [], 'nothing of the program in the file');
    assert.deepEqual(after, before, 'nothing stays behind on the graphics card'); assert.ok(difference < 3, `the screen: ${difference}`);
    await page.done();
    return `${pieces} pieces, walls of ${[...new Set(Object.values(tops))].join(' and ')} cm`;
  });

  await part('picture', 'what is selected has a yellow line, what is in the way a red one; pale things let the others shine through; none of it needs a new program or stays in a still picture', async () => {
    const page = await open('&home=courtyard');
    await page.run(tools);
    const seen = await page.run(async () => {
      const s = window.planner.view.studio, { home, design } = window.planner.home.getState(), sofa = design.furniture.find(f => f.catalogId === 'sofa-3'), result = {};
      s.setSettings({ labels: false, walls: 'low' }); s.setSettings = () => {};
      await s.settled(); await window.look.read();
      const programs = () => s.renderer.info.programs.length, before = programs(), counted = [];
      /** The share of these points that have a colour. */
      const share = (pixel, points, is) => { const list = points.map(([x, y, z]) => s.screenOf([x, y], z)).filter(p => p && window.look.inside(p, 4)); return [list.filter(p => is(pixel(p))).length / list.length, list.length]; };
      const yellow = ([r, g, b]) => r > 185 && g > 125 && g < r - 20 && b < g * 0.62, red = ([r, g, b]) => r > 120 && g < r * 0.55 && b < r * 0.5;
      const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
      // the strip in front of a sofa and beside it, in the middle of its width
      const around = ({ position: [x, , z], rotationY, size: [w, , d] }) => {
        const turn = (rotationY * Math.PI) / 180, [hw, hd] = [w / 2 + 0.0425, d / 2 + 0.0425], put = (a, b) => [(x + a * Math.cos(turn) + b * Math.sin(turn)) * 100, (z - a * Math.sin(turn) + b * Math.cos(turn)) * 100, 2.6];
        return [...range(-hw, hw, 60).map(a => put(a, hd)), ...range(-hd, hd, 30).map(b => put(sofa.rotationY > 45 ? -hw : hw, b))];
      };
      const all = s.hide(design.furniture.filter(f => f.id !== sofa.id).map(f => f.id));
      s.setSelection({ kind: 'furniture', id: sofa.id });
      result.piece = share(await window.look.colours(), around(sofa), yellow); counted.push(programs());
      const still = await window.look.read(), lit = share(([x, y]) => { const v = still(x, y); return [v, v, v]; }, around(sofa), ([v]) => v > 165 && v < 185);
      result.still = lit;
      s.setSelection(null); s.setHover({ kind: 'furniture', id: sofa.id });
      result.hovered = share(await window.look.colours(), around(sofa), yellow);
      s.setHover(null);
      result.nothing = share(await window.look.colours(), around(sofa), yellow);
      const beside = { ...sofa, id: 'ghost', position: [2.6, 0, 1.6] };
      s.setGhost(beside, true); result.ghost = share(await window.look.colours(), around(beside), red); counted.push(programs()); s.setGhost(null);
      // the page says with a red outline that the selected sofa stands in the way: nothing yellow may be left
      s.setSelection({ kind: 'furniture', id: sofa.id });
      s.setOutlines([{ at: [sofa.position[0] * 100, sofa.position[2] * 100], size: [sofa.size[0] * 100, sofa.size[2] * 100], angle: sofa.rotationY, tone: 'wrong' }]);
      const both = await window.look.colours(); result.wrong = [share(both, around(sofa), red)[0], share(both, around(sofa), yellow)[0]];
      s.setOutlines([]); s.setSelection(null);
      // pale: the colour lies between that of the sofa and that of the floor, near the floor
      const top = range(-0.35, 0.35, 12).flatMap(a => range(-0.9, 0.9, 12).map(b => [(sofa.position[0] + a) * 100, (sofa.position[2] + b) * 100, 45])), at = top.map(([x, y, z]) => s.screenOf([x, y], z));
      const there = await window.look.colours(), solid = at.map(there), undo = s.pale([sofa.id]), pale = at.map(await window.look.colours()); counted.push(programs()); undo();
      const gone = s.hide([sofa.id]), floor = at.map(await window.look.colours()); gone();
      const back = at.map(await window.look.colours());
      let up = 0, down = 0, off = 0;
      for (let i = 0; i < at.length; i++) for (let k = 0; k < 3; k++) { const d = solid[i][k] - floor[i][k]; up += (pale[i][k] - floor[i][k]) * d; down += d * d; off += Math.abs(back[i][k] - solid[i][k]); }
      result.pale = up / down; result.back = off / at.length / 3;
      // the floor of a room, a wall that stands high, one that is low, and the place that a door needs
      const nothing = s.hide([sofa.id]), room = home.roomsById.get('bedroom'), [x0, y0, x1, y1] = room.bounds.map(v => v * 100);
      s.setSelection({ kind: 'surface', id: 'bedroom.floor' });
      result.floor = share(await window.look.colours(), [...range(x0 + 5, x0 + 270, 80).map(x => [x, y0 + 2.2, 2.6]), ...range(y0 + 5, y1 - 5, 80).map(y => [x0 + 2.2, y, 2.6])], yellow);
      const north = home.roomsById.get('living').walls.find(w => w.side === 'north'), y = north.a[1] * 100 + 1.2;
      s.setSelection({ kind: 'surface', id: north.id });
      result.high = share(await window.look.colours(), range(5, 820, 160).map(x => [x, y, 297.5]), yellow);
      // a low wall: the line runs below its own top, wherever that is now
      const between = home.roomsById.get('courtyard').walls.find(w => w.side === 'west' && w.length > 2), x = between.a[0] * 100, top2 = s.shell.heightAt(between.a[0] - 0.03, 5.4) * 100;
      s.setSelection({ kind: 'surface', id: between.id });
      result.low = [...share(await window.look.colours(), range(430, 650, 80).map(y => [x + 1.2, y, top2 - 2.5]), yellow), top2];
      s.setSelection(null);
      const door = home.doors.find(d => d.id === 'd-front'), [hinge, along] = door.hinge === 's0' ? [door.s0 + 0.05, 1] : [door.s1 - 0.05, -1];
      const arc = range(0.15, Math.PI / 2 - 0.15, 12).flatMap(a => [0.3, 0.55, 0.8].map(r => [(hinge + along * Math.cos(a) * r * door.width) * 100, (door.faceB + Math.sin(a) * r * door.width) * 100, 1.8]));
      s.setSwings([door.id]); result.swing = share(await window.look.colours(), arc, ([r, g, b]) => r > g + 45 && r > b + 45); counted.push(programs()); s.setSwings([]);
      result.none = share(await window.look.colours(), arc, ([r, g, b]) => r > g + 45 && r > b + 45);
      nothing(); all(); await s.settled();
      return { ...result, programs: [before, ...counted, programs()] };
    });
    const said = JSON.stringify(seen);
    assert.ok(seen.piece[0] > 0.9 && seen.piece[1] > 60, `the sofa: ${said}`); assert.ok(seen.hovered[0] > 0 && seen.nothing[0] === 0 && seen.still[0] < 0.1, said);
    assert.ok(seen.ghost[0] > 0.9 && seen.wrong[0] > 0.9 && seen.wrong[1] === 0, `in the way: ${said}`); assert.ok(seen.pale > 0.15 && seen.pale < 0.4 && seen.back < 0.5, `pale: ${said}`);
    assert.ok(seen.floor[0] > 0.9 && seen.high[0] > 0.9 && seen.low[0] > 0.9 && seen.low[2] < 200 && seen.swing[0] > 0.9 && seen.none[0] === 0, said);
    assert.equal(new Set(seen.programs).size, 1, `programs: ${seen.programs}`);
    await page.done();
    return `pale ${seen.pale.toFixed(2)}, ${seen.programs[0]} programs`;
  });

  await part('picture', 'the cut edges of the walls are dark green until somebody paints them, and in the drawing always', async () => {
    const page = await open('&home=family', { width: 700, height: 500 }), green = '#16302b', own = '#aa3322';
    assert.deepEqual(await page.run(edges), {
      'new home': green, 'a floor was painted': green, file: green, undo: green, 'own colour': own, 'own colour, file': own,
      'own colour, drawing': green, 'own colour, drawing, a floor was painted': green, 'own colour, model again': own,
    });
    await page.done();
  });
  await part('picture', 'another quality: the old picture stays until the new one is ready, and the old programs go', async () => {
    const page = await open('&home=courtyard', { width: 900, height: 600, scale: 2 }), all = [];
    for (const time of ['evening', 'day']) {
      const { sizes, early, programs } = await page.run(qualities, time);
      assert.equal(early, 0, `${time}: the picture was empty for ${early} turns`);
      assert.deepEqual(sizes, [1, 1.5, 2], `${time}: pixels of the picture per pixel of the page`);
      assert.deepEqual(programs, programs.map(() => programs[0]), `${time}: programs`);
      all.push(programs[0]);
    }
    await page.done();
    return `${all.join(' and ')} programs in every quality`;
  });
  await part('picture', 'after 200 changes of every kind the graphics card holds no more than before', async () => {
    const page = await open('&home=family', { width: 1000, height: 640 }), known = { items: CATALOG.filter(i => i.id !== 'own-model').map(({ id, size, build }) => ({ id, size, part: build(size)[0].part })), materials: MATERIALS.map(m => m.id) };
    const first = await page.run(changes, { ...known, count: 60, seed: 7 }), last = await page.run(changes, { ...known, count: 200, seed: 11 });
    assert.deepEqual(last.holds, first.holds, 'something is left behind');
    await page.done();
    return `${last.done} kinds of changes; ${JSON.stringify(last.holds)}`;
  }, 300000);
}
