// How long the page takes to load, and how many pictures per second it draws. The numbers are only true for the
// computer that runs this; the "slow" ones are the same computer with a slower processor and network, not a real phone.
import { launch, serve } from './driver.mjs';

const middle = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const table = rows => rows.map(r => r.join('  ')).join('\n        ');

/** A first visitor's computer has never seen the graphics programs of this page and has to translate them. This one has,
 *  and the system remembers them, even for a new browser. A number that is different every time makes them new again. */
function strange() {
  const g = WebGL2RenderingContext.prototype, source = g.shaderSource;
  g.shaderSource = function (shader, text) { return source.call(this, shader, text.includes('gl_Position') ? text : text.replace('void main() {', `void main() { if (gl_FragCoord.x < -${(1 + Math.random()).toFixed(7)}) discard;`)); };
}

/** Notes the moments when the page itself and the first picture with the home in it have reached the screen. */
function watch() {
  const look = () => {
    const s = window.planner?.view.studio;
    if (!window.pageThere && document.querySelector('.top')) requestAnimationFrame(() => { window.pageThere ??= performance.now(); });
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

export async function speed(folder, dist, homes) {
  const server = await serve(dist), out = [];
  const visit = async (chrome, options, address, { slow, known } = {}) => {
    const page = await chrome.page(options);
    await page.before(watch); if (!known) await page.before(strange); if (slow) await page.slow(slow);
    await page.goto(`${server.url}${address}`);
    await page.until(() => window.allPatterns > 0, 60000);
    const times = await page.run(() => [window.pageThere, window.firstPicture, window.allPatterns]);
    await page.close();
    return times;
  };
  const told = list => { const [page, first, all] = [0, 1, 2].map(k => list.map(times => times[k])); return `page ${Math.round(middle(page))} ms, first picture ${Math.round(middle(first))} ms (${Math.round(Math.min(...first))} to ${Math.round(Math.max(...first))}), everything ${Math.round(middle(all))} ms`; };
  const load = async (chrome, options, runs, how) => {
    for (const id of homes) { const list = []; for (let i = 0; i < runs; i++) list.push(await visit(chrome, options, `?home=${id}&lang=en`, how)); out.push([id.padEnd(7), told(list)]); }
  };
  const draw = async (chrome, options, what) => {
    for (const id of homes) {
      const page = await chrome.page(options), row = [id.padEnd(7)];
      await page.goto(`${server.url}?home=${id}&lang=en`); await page.until(() => window.planner?.view.studio?.drawnFrames > 0); if (options.quality) await page.run(q => window.planner.view.studio.setSettings({ quality: q }), options.quality); await page.run(() => window.planner.view.studio.settled());
      for (const w of what) { const r = await page.run(count, w, 3); row.push(`${w} ${r.fps}/s (1 in 100 took ${r.slow} ms or more; ${r.calls} calls, ${Math.round(r.triangles / 1000)}k triangles);`); }
      out.push(row);
      await page.close();
    }
  };
  const every = ['around', 'above', 'walk', 'walk at night', 'drag a sofa'], big = { width: 1440, height: 900, scale: 2 }, phone = { width: 390, height: 844, scale: 3, phone: true };
  try {
    let chrome;
    const starts = [];
    for (let i = 0; i < 5; i++) { chrome = await launch({ folder }); starts.push(await visit(chrome, big, '?lang=en')); await chrome.close(); }
    out.push([`first visit, in a browser that was started for it: ${told(starts)}`]);
    chrome = await launch({ folder });
    out.push([`${chrome.version}, first visit, window 1440 × 900 with double pixels, empty cache, server on the same computer`]);
    await load(chrome, big, 7);
    out.push(['the same when the system already knows the graphics programs']);
    await load(chrome, big, 7, { known: true });
    out.push(['first visit with a phone window, a processor 4 times slower and a network with 9 Mbit/s and 170 ms delay']);
    await load(chrome, phone, 5, { slow: { cpu: 4, mbit: 9, latency: 170 } });
    out.push(['pictures per second, window 1440 × 900 with double pixels, best quality, at most 60']);
    await draw(chrome, big, every);
    await chrome.close();
    chrome = await launch({ folder, flags: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] });
    out.push(['the same without the limit of 60']);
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
  return table(out);
}
