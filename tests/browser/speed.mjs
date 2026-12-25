// How long the page takes to load, how many pictures per second it draws, and how soon it is at rest. First come the limits: when one
// is broken, this check fails. The numbers are only true for the computer that runs this; the "slow" ones are the same computer with a
// slower processor and network, not a real phone. A notebook has to be plugged in: with a low battery Chrome draws only 30 per second.
import { launch, serve } from './driver.mjs';

const middle = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const table = rows => rows.map(r => r.join('  ')).join('\n        ');

/** A first visitor's computer has never seen the graphics programs of this page and has to translate them. This one has,
 *  and the system remembers them, even for a new browser. A number that is different every time makes them new again. */
function strange() {
  const g = WebGL2RenderingContext.prototype, source = g.shaderSource;
  g.shaderSource = function (shader, text) { return source.call(this, shader, text.includes('gl_Position') ? text : text.replace('void main() {', `void main() { if (gl_FragCoord.x < -${(1 + Math.random()).toFixed(7)}) discard;`)); };
}

/** Notes the moments when the words of the page and the first picture with the home in it have reached the screen. */
function watch() {
  const look = () => {
    const s = window.planner?.view.studio;
    if (!window.wordsThere && document.querySelector('#root button')) requestAnimationFrame(() => { window.wordsThere ??= performance.now(); });
    if (s && s.drawnFrames > 0) requestAnimationFrame(() => { window.firstPicture = performance.now(); s.settled().then(() => { window.allPatterns = performance.now(); }); }); else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

/** Moves the camera, the walker or a sofa for some seconds and counts the pictures. */
async function count(what, seconds) {
  const { home, view } = window.planner, s = view.studio, h = home.getState();
  s.setMode(what === 'above' ? 'plan' : /walk/.test(what) ? 'walk' : 'orbit');
  if (what === 'walk at night') h.setLight('night'); else h.setLight('day');
  h.setDoors(true);
  await s.settled();
  const sofa = h.design.furniture.find(f => /^(sofa|bed)/.test(f.catalogId)), start = performance.now(), p = s.player;
  const middle = s.top.position.x, times = [];
  let last = start, calls = 0, triangles = 0;
  if (/walk/.test(what)) p.key('KeyW', true);
  await new Promise(done => {
    const step = now => {
      const t = (now - start) / 1000, dt = Math.max(0, now - last) / 1000;
      times.push(dt * 1000); last = now;
      if (t > seconds) { done(); return; }
      if (what === 'around') { const c = s.eye, a = dt * 0.7, x = c.position.x - s.orbit.target.x, z = c.position.z - s.orbit.target.z; c.position.x = s.orbit.target.x + x * Math.cos(a) - z * Math.sin(a); c.position.z = s.orbit.target.z + x * Math.sin(a) + z * Math.cos(a); }
      if (what === 'above') { s.top.position.x = middle + Math.sin(t * 3) * 0.5; s.pan.target.x = s.top.position.x; }
      if (/walk/.test(what)) p.yaw += dt * 0.6;
      if (what === 'drag a sofa') h.changeFurniture(sofa.id, { position: [sofa.position[0] + Math.sin(t * 4) * 0.2, 0, sofa.position[2]] }, { gesture: 'speed' });
      s.wake();
      calls = Math.max(calls, s.renderer.info.render.calls); triangles = Math.max(triangles, s.renderer.info.render.triangles);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  p.stop();
  const list = times.slice(3).sort((a, b) => a - b), sum = list.reduce((a, b) => a + b, 0);
  // "slow": 99 of 100 pictures came faster than this
  return { fps: Math.round((list.length / sum) * 1000), slow: Math.round(list[Math.floor(list.length * 0.99)]), calls, triangles };
}

/** How long after a movement the soft light begins and how long it takes, and how soon a new room is seen beside the drawing and has
 *  its whole height there. */
async function rest(runs) {
  const s = window.planner.view.studio, st = () => window.planner.home.getState(), told = { begins: [], takes: [], seen: [], whole: [] }, next = () => new Promise(requestAnimationFrame);
  for (let i = 0; i < runs; i++) {
    await s.moveCamera({ azimuth: 40 + (i % 2) * 10 }, 0.3);
    let last = performance.now();
    while (s.rest === 'moving') { last = performance.now(); await next(); }
    while (s.soft.count === 0) await next();
    const begun = performance.now(); told.begins.push(begun - last);
    while (s.rest !== 'done') await next();
    told.takes.push(performance.now() - begun);
  }
  const { width, clientWidth } = s.canvas, k = width / clientWidth, place = clientWidth > 700 ? { left: clientWidth - 344, top: s.canvas.clientHeight - 248, width: 320, height: 224 } : { left: 10, top: 90, width: 116, height: 81 };
  const small = () => { const g = Object.assign(document.createElement('canvas'), { width: 160, height: 112 }).getContext('2d', { willReadFrequently: true }); g.drawImage(s.canvas, place.left * k, place.top * k, place.width * k, place.height * k, 0, 0, 160, 112); return g.getImageData(0, 0, 160, 112).data; };
  const differ = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]); return sum / a.length; };
  const { plan, home } = st(), x = home.bounds[2] * 100, larger = { ...plan, rooms: [...plan.rooms, { ...plan.rooms[0], id: 'new', corners: [[x, 0], [x + 400, 0], [x + 400, 300], [x, 300]] }] };
  s.setMode('plan'); s.setSecond(place); s.frame(); await s.settled();
  for (let i = 0; i < runs; i++) {
    const seen = [], begun = performance.now(), stop = s.onDrawn(() => { if (s.rest === 'moving') seen.push([performance.now() - begun, small()]); });
    st().setPlan(larger); await s.settled(); stop();
    const first = seen[0][1], last = seen.at(-1)[1];
    told.seen.push(seen[0][0]); told.whole.push(seen.find(([, now]) => differ(now, last) < 0.3 || now === first)[0]);
    st().setPlan(plan); await s.settled();
  }
  s.setSecond(null); s.setMode('orbit');
  return told;
}

export async function speed(folder, dist, homes) {
  const server = await serve(dist), out = [], broken = [];
  /** The middle one of several measurements counts, because other programs on the same computer disturb. The best one is told too. */
  const limit = (what, values, most, unit = 'ms') => {
    const m = middle(values), best = unit === 'ms' ? Math.min(...values) : Math.max(...values), kept = unit === 'ms' ? m <= most : m >= most, line = `${what}: ${Math.round(m)} ${unit} (best ${Math.round(best)}), limit ${most}`;
    out.push([kept ? 'kept   ' : 'BROKEN ', line]); if (!kept) broken.push(line);
  };
  const visit = async (chrome, options, address, { slow, known } = {}) => {
    const page = await chrome.page(options);
    await page.before(watch); if (!known) await page.before(strange); if (slow) await page.slow(slow);
    await page.goto(`${server.url}${address}`);
    await page.until(() => window.allPatterns > 0, 60000);
    const times = await page.run(() => {
      const still = performance.getEntriesByType('resource').filter(r => /\/(wide|tall)-[^/]*\.webp/.test(r.name)).map(r => r.responseEnd);
      return [Math.max(window.wordsThere, ...still), window.firstPicture, window.allPatterns, still.length];
    });
    await page.close();
    return times;
  };
  const told = list => { const [page, first, all] = [0, 1, 2].map(k => list.map(times => times[k])); return `page ${Math.round(middle(page))} ms, first picture ${Math.round(middle(first))} ms (${Math.round(Math.min(...first))} to ${Math.round(Math.max(...first))}), everything ${Math.round(middle(all))} ms`; };
  const load = async (chrome, options, runs, how) => {
    for (const id of homes) { const list = []; for (let i = 0; i < runs; i++) list.push(await visit(chrome, options, `?home=${id}&lang=en`, how)); out.push([id.padEnd(7), told(list)]); }
  };
  const draw = async (chrome, options, what) => {
    for (const id of homes) {
      const page = await open(chrome, options, id), row = [id.padEnd(7)];
      if (options.quality) await page.run(q => { const s = window.planner.view.studio; s.setSettings({ quality: q }); return s.settled(); }, options.quality);
      for (const w of what) { const r = await page.run(count, w, 3); row.push(`${w} ${r.fps}/s (1 in 100 took ${r.slow} ms or more; ${r.calls} calls, ${Math.round(r.triangles / 1000)}k triangles);`); }
      out.push(row);
      await page.close();
    }
  };
  const every = ['around', 'above', 'walk', 'walk at night', 'drag a sofa'], big = { width: 1440, height: 900, scale: 2 }, phone = { width: 390, height: 844, scale: 3, phone: true };
  const slowly = { slow: { cpu: 4, mbit: 9, latency: 170 } }, open = async (chrome, options, id) => {
    const page = await chrome.page(options);
    await page.goto(`${server.url}?home=${id}&lang=en`); await page.until(() => window.planner?.view.studio?.drawnFrames > 0); await page.run(() => window.planner.view.studio.settled());
    return page;
  };
  try {
    let chrome;
    // the picture only becomes sharp when nothing moves, so this is measured without the film of the first visit
    const starts = [], phones = [], still = [];
    for (let i = 0; i < 5; i++) { chrome = await launch({ folder }); starts.push(await visit(chrome, big, '?lang=en')); phones.push(await visit(chrome, phone, '?lang=en', slowly)); still.push(await visit(chrome, { ...phone, calm: true }, '?lang=en', slowly)); await chrome.close(); }
    limit(`phone window, first visit: ${phones.every(t => t[3]) ? 'the still picture and the words' : 'the words, without a still picture'}`, phones.map(t => t[0]), 1000);
    limit('phone window, first visit: first live picture', phones.map(t => t[1]), 2500);
    limit('phone window, first visit: everything sharp', still.map(t => t[2]), 4000);
    limit('this computer, first visit: first live picture', starts.map(t => t[1]), 1200);
    chrome = await launch({ folder });
    const rests = { begins: [], takes: [], seen: [], whole: [] }, moving = every.map(what => ({ what, homes: [] }));
    for (const id of homes) {
      const page = await open(chrome, big, id), still = await page.run(rest, 3);
      for (const k in rests) rests[k].push(...still[k]);
      for (const m of moving) { const three = []; for (let i = 0; i < 3; i++) three.push((await page.run(count, m.what, 2)).fps); m.homes.push({ id, three }); }
      await page.close();
    }
    for (const m of moving) { const { id, three } = m.homes.sort((a, b) => middle(a.three) - middle(b.three))[0]; limit(`pictures while the screen shows 60: ${m.what}, the slowest home (${id})`, three, 55, 'per second'); }
    // it waits for 0.2 s, and then for the next picture of the screen
    limit('the soft light begins after the last movement', rests.begins, 230);
    limit('64 pictures of the soft light', rests.takes, 1000);
    limit('a new room is seen in the small picture beside the drawing', rests.seen, 200);
    limit('and has its whole height there', rests.whole, 200);
    await chrome.close();

    out.push([`first visit, in a browser that was started for it: ${told(starts)}`]);
    chrome = await launch({ folder });
    out.push([`${chrome.version}, first visit, window 1440 × 900 with double pixels, empty cache, server on the same computer`]);
    await load(chrome, big, 5);
    out.push(['the same when the system already knows the graphics programs']);
    await load(chrome, big, 5, { known: true });
    out.push(['first visit with a phone window, a processor 4 times slower and a network with 9 Mbit/s and 170 ms delay']);
    await load(chrome, phone, 5, slowly);
    await chrome.close();
    chrome = await launch({ folder, flags: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] });
    out.push(['pictures per second, window 1440 × 900 with double pixels, best quality, without the limit of the screen']);
    await draw(chrome, big, every);
    out.push(['phone window with triple pixels, normal quality, without the limit']);
    await draw(chrome, phone, every);
    await chrome.close();
    chrome = await launch({ folder, flags: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    out.push(['window 1280 × 800 with single pixels, normal quality, without any graphics chip (the processor draws)']);
    await draw(chrome, { width: 1280, height: 800, scale: 1, quality: 'medium' }, ['around', 'above', 'walk']);
    out.push(['the same with low quality']);
    await draw(chrome, { width: 1280, height: 800, scale: 1, quality: 'low' }, ['around', 'above', 'walk']);
    await chrome.close();
  } finally { await server.close(); }
  if (broken.length) throw new Error(`broken limits:\n        ${broken.join('\n        ')}\n\n        ${table(out)}`);
  return table(out);
}
