// Checks that run inside the page, sent there as text by run.mjs. They look at the real 3D bodies and at the real
// walker, and compare them with the numbers of the plan file. Each one returns { count, wrong }.

/** Shoots rays at every wall, door and window. The expected answer comes from the plan, in centimetres. */
export async function shootAtWalls() {
  const { home, view } = window.planner, s = home.getState(), { plan, home: h } = s, studio = view.studio;
  const Vector = studio.sun.position.constructor, ray = studio.ray, wrong = [], count = { wall: 0, window: 0, 'closed door': 0, 'open door': 0 };
  const shown = o => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; }, isFixture = id => h.fixtures.some(f => f.id === id.split('.')[0]);
  /** The first thing of the building on the way, as "name distance". */
  const first = (from, dir, height, far) => {
    ray.far = far;
    ray.set(new Vector(from[0], height, from[1]), new Vector(dir[0], 0, dir[1]));
    const hit = ray.intersectObject(studio.shell.group, true).find(x => x.object.isMesh && shown(x.object) && !isFixture(x.object.userData.id));
    ray.far = Infinity;
    return hit ? { id: hit.object.userData.id, distance: hit.distance } : null;
  };
  /** The outside of the house also has no name of its own where a terrace or a yard lies before it. */
  const isWall = got => !!got && /\.wall\.|^building\.outside/.test(got.id);
  const inside = (x, y) => h.rooms.some(r => r.rects.some(([a, b, c, d]) => x > a && x < c && y > b && y < d));
  const say = (what, where, got) => { if (wrong.length < 20) wrong.push(`${what} at ${where.map(v => Math.round(v * 100)).join(', ')}: ${got ? `${got.id} after ${Math.round(got.distance * 100)} cm` : 'nothing'}`); else wrong.length++; };

  // walls: 6 cm in front of every wall, every 20 cm, at three heights
  const near = 0.06;
  for (const room of h.rooms) for (const w of room.walls) {
    const along = [(w.b[0] - w.a[0]) / w.length, (w.b[1] - w.a[1]) / w.length], back = [-w.inward[0], -w.inward[1]];
    for (let t = 0.1; t < w.length; t += 0.2) for (const height of [0.3, 1, w.height - 0.12]) {
      const o = w.openings.find(x => t > x.s0 - 0.1 && t < x.s1 + 0.1);
      // the edge of an opening has a frame around it; the opening itself is tested below
      if (o && height > o.z0 - 0.1 && height < o.z1 + 0.1) continue;
      const from = [w.a[0] + along[0] * t + w.inward[0] * near, w.a[1] + along[1] * t + w.inward[1] * near], real = w.spans.some(([a, b]) => t > a && t < b);
      // exactly at the end of a wall there is no right answer
      if (w.spans.some(([a, b]) => Math.min(Math.abs(t - a), Math.abs(t - b)) < 0.01)) continue;
      const got = first(from, back, height, 0.3);
      count.wall++;
      if (real ? !(got && got.id === w.id && Math.abs(got.distance - near) < 0.012) : got && got.distance < near + 0.02) say(`wall ${w.id}${real ? '' : ' (open)'} at height ${Math.round(height * 100)}`, from, got);
    }
  }

  // openings, straight from the file: from 50 cm in front of the middle of the wall
  const spot = (o, t) => [(o.from[0] + (o.to[0] - o.from[0]) * t) / 100, (o.from[1] + (o.to[1] - o.from[1]) * t) / 100];
  const across = o => { const dx = o.to[0] - o.from[0], dy = o.to[1] - o.from[1], l = Math.hypot(dx, dy); return [-dy / l, dx / l]; };
  const sides = o => { const n = across(o), m = spot(o, 0.5); return [1, -1].map(k => [n[0] * k, n[1] * k]).filter(d => inside(m[0] + d[0] * 0.5, m[1] + d[1] * 0.5)); };
  for (const o of plan.windows) for (const side of sides(o).slice(0, 1)) for (const t of [0.15, 0.35, 0.65, 0.85]) {
    const p = spot(o, t), from = [p[0] + side[0] * 0.5, p[1] + side[1] * 0.5], to = [-side[0], -side[1]];
    for (const height of [o.sill + 8, (o.sill + o.top) / 2 + 3, o.top - 8]) { const got = first(from, to, height / 100, 2); count.window++; if (!got || got.id.split('.')[0] !== o.id) say(`window ${o.id} at height ${height}`, from, got); }
    for (const height of [o.sill - 8, o.top + 8].filter(v => v > 12)) { const got = first(from, to, height / 100, 2); count.window++; if (!isWall(got)) say(`wall around window ${o.id} at height ${height}`, from, got); }
  }
  for (const open of [false, true]) {
    s.setDoors(open);
    await studio.settled();
    for (const o of plan.doors) for (const side of sides(o)) {
      const passable = open || o.kind === 'open', name = `${passable ? 'open' : 'closed'} door`, free = [], width = Math.hypot(o.to[0] - o.from[0], o.to[1] - o.from[1]);
      // one half of a wide sliding door stays shut, also when the door is open. Between two leaves there is a crack of 4 mm, right in the middle
      for (const half of o.kind === 'slide' && width >= 120 ? [[0.2, 0.3], [0.7, 0.8]] : [[0.4, 0.49, 0.51, 0.6]]) for (const [i, t] of half.entries()) {
        const p = spot(o, t), from = [p[0] + side[0] * 0.5, p[1] + side[1] * 0.5], got = first(from, [-side[0], -side[1]], 1, 1);
        count[name]++;
        if (!i && !got) free.push(half);
        if (free.includes(half) ? got || !passable : got?.id.split('.')[0] !== o.id) say(`${name} ${o.id}`, from, got);
        const above = first(from, [-side[0], -side[1]], o.height / 100 + 0.1, 1);
        if (o.height / 100 + 0.2 < h.structure.height && !isWall(above)) say(`wall above door ${o.id}`, from, above);
      }
      if (passable && free.length !== 1) say(`${name} ${o.id}, free halves: ${free.length}`, spot(o, 0.5), null);
    }
  }
  return { count, wrong };
}

/** Runs the walker against everything: from many places, in many directions, fast, and also with slow pictures.
 *  The way it takes is compared with the visible walls, not with the invisible boxes that are meant to stop it. */
export async function pushWalker(tries, seed) {
  const { home, view } = window.planner, s = home.getState(), h = s.home, studio = view.studio, p = studio.player;
  const Vector = studio.sun.position.constructor, ray = studio.ray, wrong = [], rooms = new Set();
  let random = seed; const dice = () => { random = (random * 1103515245 + 12345) % 2147483648; return random / 2147483648; };
  let steps = 0, metres = 0, closest = Infinity;
  const solid = x => { const id = x.object.userData.id ?? ''; return x.object.isMesh && !x.object.userData.fixed && /\.(wall\.|glass|leaf)/.test(id) && !h.fixtures.some(f => f.id === id.split('.')[0]); };
  const wall = (x, z, dx, dz, far) => { ray.far = far; ray.set(new Vector(x, 1, z), new Vector(dx, 0, dz)); const hit = ray.intersectObject(studio.shell.group, true).find(solid); ray.far = Infinity; return hit; };
  studio.setMode('walk');
  for (const open of [false, true]) {
    s.setDoors(open);
    await studio.settled();
    const colliders = studio.colliders();
    for (let i = 0; i < tries; i++) {
      const room = h.rooms[i % h.rooms.length], [a, b, c, d] = room.rects[Math.floor(dice() * room.rects.length)];
      p.standAt(a + dice() * (c - a), b + dice() * (d - b), h, colliders);
      p.yaw = dice() * Math.PI * 2; p.pitch = 0;
      const dt = i % 5 === 4 ? 0.1 : 1 / 60;
      p.key('ShiftLeft', true); p.key('KeyW', true); if (i % 3 === 1) p.key('KeyD', true);
      for (let t = 0; t < 2.5; t += dt) {
        const x = p.x, z = p.z;
        // turning on the way finds corners that a straight line never meets
        if (i % 2) p.yaw += (dice() - 0.5) * 0.2;
        p.update(dt, colliders);
        const way = Math.hypot(p.x - x, p.z - z);
        steps++; metres += way;
        if (way > 1e-4) { const hit = wall(x, z, (p.x - x) / way, (p.z - z) / way, way); if (hit) { if (wrong.length < 20) wrong.push(`through ${hit.object.userData.id} at ${p.x.toFixed(2)}, ${p.z.toFixed(2)} (${open ? 'open' : 'closed'} doors, try ${i})`); break; } }
      }
      p.stop();
      // the leaf of an open door may touch the walker, a wall never
      for (let k = 0; k < 16; k++) { const hit = wall(p.x, p.z, Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8), 1); if (hit && !hit.object.userData.id.includes('.leaf')) closest = Math.min(closest, hit.distance); }
      const at = studio.walkerRoom(), landing = h.landings.some(({ rect: r }) => p.x > r[0] - 0.4 && p.x < r[2] + 0.4 && p.z > r[1] - 0.4 && p.z < r[3] + 0.4);
      if (at) rooms.add(at); else if (!landing && !inDoorway(h, p)) wrong.push(`left the home at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
    }
  }
  if (closest < 0.2) wrong.push(`only ${closest.toFixed(3)} m from a wall`);
  function inDoorway(home_, q) { return home_.doors.some(o => { const u = o.axis === 'x' ? q.x : q.z, v = o.axis === 'x' ? q.z : q.x; return u > o.s0 && u < o.s1 && v > Math.min(o.faceA, o.faceB) - 0.01 && v < Math.max(o.faceA, o.faceB) + 0.01; }); }
  return { count: { steps, metres: Math.round(metres), rooms: rooms.size, closest: Math.round(closest * 1000) / 10 }, wrong };
}

/** Walks through every open door, there and back, between the furniture. A wide sliding door lets nobody through the half that stays shut. */
export async function useDoors() {
  const { home, view } = window.planner, s = home.getState(), h = s.home, studio = view.studio, p = studio.player, wrong = [];
  let count = 0;
  studio.setMode('walk'); s.setDoors(true);
  await studio.settled();
  const colliders = studio.colliders();
  for (const o of h.doors) for (const way of [1, -1]) {
    const low = Math.min(o.faceA, o.faceB), high = Math.max(o.faceA, o.faceB), [from, to] = way > 0 ? [low - 0.35, high + 0.3] : [high + 0.35, low - 0.3], quarter = (o.s1 - o.s0) / 4;
    const passed = (o.kind === 'slide' && o.leaves === 2 ? [o.s0 + quarter, o.s1 - quarter] : [(o.s0 + o.s1) / 2]).filter(along => {
      [p.x, p.z] = o.axis === 'x' ? [along, from] : [from, along];
      p.yaw = o.axis === 'x' ? (way > 0 ? Math.PI : 0) : way > 0 ? -Math.PI / 2 : Math.PI / 2;
      p.key('KeyW', true);
      for (let t = 0; t < 1.5; t += 1 / 60) p.update(1 / 60, colliders);
      p.stop();
      const at = o.axis === 'x' ? p.z : p.x;
      return way > 0 ? at >= to : at <= to;
    });
    count++;
    if (passed.length !== 1) wrong.push(`${passed.length ? 'walked through the shut half of' : 'stopped in'} door ${o.id} at ${p.x.toFixed(2)}, ${p.z.toFixed(2)} by ${p.touched.join(', ')}`);
  }
  return { count, wrong };
}
