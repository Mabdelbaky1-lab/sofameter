// What several checks need to know about somebody who walks: where he is, what he sees, and when he stands still.

export const walker = page => page.run(() => window.planner.view.studio.walker());
/** Centimetres between two places. */
export const apart = (a, b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
export const goes = (page, from, cm = 30) => page.until((at, far) => { const now = window.planner.view.studio.walker(); return Math.hypot(now.at[0] - at[0], now.at[1] - at[1]) > far; }, 10000, from.at, cm);

/** The picture shows what was just done, and nothing in it moves. It does not wait for the soft light, as page.settled() does. */
export const drawn = async page => {
  await page.run(() => new Promise(done => { requestAnimationFrame(() => { requestAnimationFrame(() => { done(); }); }); }));
  await page.until(() => window.planner.view.studio.rest !== 'moving', 20000);
};
/** Waits until nobody walks any more, and says where that is. */
export const stands = async page => { await page.until(() => !window.planner.view.studio.player.wantsToMove, 20000); await drawn(page); return walker(page); };

/** Runs in the page: a free place on the floor of the walker's room that can be seen and pressed, as far away as asked, and its pixel. */
export function seenFloor(near, far) {
  const { home, view: { studio } } = window.planner, { at, room } = studio.walker(), { bounds: [x0, y0, x1, y1] } = home.getState().home.roomsById.get(room);
  for (let y = y0 + 0.4; y < y1 - 0.4; y += 0.15) for (let x = x0 + 0.4; x < x1 - 0.4; x += 0.15) {
    const away = Math.hypot(x * 100 - at[0], y * 100 - at[1]), p = studio.screenOf([x * 100, y * 100]);
    if (away < near || away > far || !p || p[0] < 60 || p[0] > innerWidth - 60 || p[1] < 60 || p[1] > innerHeight - 60) continue;
    if (document.elementFromPoint(...p) !== studio.canvas) continue;
    const hit = studio.pick(...p);
    if (hit?.target.id === `${room}.floor` && Math.hypot(hit.point[0] - x, hit.point[2] - y) < 0.05) return { at: [x * 100, y * 100], pixel: p };
  }
  return null;
}

/** Runs in the page: stands the walker a little more than a metre in front of a door, so that he looks at it. The answer is its name. */
export function faceDoor() {
  const { home, view: { studio } } = window.planner, { home: { doors }, setDoors } = home.getState(), { room } = studio.walker();
  const door = doors.find(d => d.kind === 'swing' && d.rooms.includes(room)), first = door.rooms.indexOf(room) === 0, away = first ? door.faceA - 1.3 : door.faceB + 1.3, middle = (door.s0 + door.s1) / 2;
  setDoors(false);
  studio.walkTo(door.axis === 'x' ? [middle, away] : [away, middle]);
  studio.player.yaw = door.axis === 'x' ? (first ? Math.PI : 0) : (first ? -Math.PI / 2 : Math.PI / 2);
  studio.player.pitch = 0;
  studio.wake();
  return door.id;
}
