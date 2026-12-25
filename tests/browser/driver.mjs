// Drives a headless Chrome through its DevTools protocol, with nothing but Node. No packages to install.
// Set CHROME to the program if it is not found by itself.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

const PROGRAMS = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
/** Keys that are no letter, with the numbers Chrome wants. */
const KEYS = { Backspace: 8, Tab: 9, Enter: 13, Escape: 27, Space: 32, PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46 };
export const pause = ms => new Promise(done => setTimeout(done, ms));

/** Serves a folder on a free port of this computer the way GitHub Pages does it: compressed, and not at the top of the site. */
export async function serve(folder, under = '/some/project/') {
  const server = createServer(async (request, answer) => {
    const asked = decodeURIComponent(new URL(request.url, 'http://x').pathname), path = normalize(asked.slice(under.length)).replace(/^([/\\.])+/, '') || 'index.html';
    try {
      if (!asked.startsWith(under)) throw new Error('outside');
      const body = await readFile(join(folder, path)), type = TYPES[extname(path)] ?? 'application/octet-stream', zip = /gzip/.test(request.headers['accept-encoding'] ?? '') && type.length < 30;
      answer.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache', ...(zip ? { 'content-encoding': 'gzip' } : {}) });
      answer.end(zip ? gzipSync(body) : body);
    } catch { answer.writeHead(404); answer.end('not found'); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}${under}`, close: () => { server.closeAllConnections(); return new Promise(done => server.close(done)); } };
}

/** Starts a Chrome of its own with an empty profile. close() stops exactly this one and removes the profile. */
export async function launch({ folder = process.env.TMPDIR ?? '/tmp', flags = [] } = {}) {
  const program = PROGRAMS.find(p => p && existsSync(p));
  if (!program) throw new Error('No Chrome found. Set CHROME to its path.');
  await mkdir(folder, { recursive: true });
  const profile = await mkdtemp(join(folder, 'chrome-'));
  const graphics = process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const child = spawn(program, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--hide-scrollbars', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...graphics, ...flags, 'about:blank'], { stdio: 'ignore' });
  const gone = new Promise(done => child.once('exit', done));
  let address = '';
  for (let i = 0; i < 200 && !address; i++) { await pause(50); const text = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => ''); if (text.includes('\n')) { const [port, path] = text.split('\n'); address = `ws://127.0.0.1:${port}${path}`; } }
  if (!address) { child.kill(); throw new Error('Chrome did not start.'); }

  const socket = new WebSocket(address), open = new Map(), listeners = [];
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  let last = 0;
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const { done, fail } = open.get(m.id); open.delete(m.id); if (m.error) fail(new Error(m.error.message)); else done(m.result); } else for (const l of listeners) if (!l.session || l.session === m.sessionId) l.run(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    const id = ++last;
    open.set(id, { done, fail: e => fail(new Error(`${method}: ${e.message}`)) });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });

  /** A new window with storage of its own, or `beside` another page as a second tab. `phone` sets touch input and a small screen,
   *  `calm` asks for less movement and `dark` for dark colours, as the settings of a device do. */
  const page = async ({ width = 1440, height = 900, scale = 1, phone = false, lang = 'en', calm = false, dark = false, beside } = {}) => {
    const browserContextId = beside ? beside.context : (await send('Target.createBrowserContext')).browserContextId;
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId, ...(beside ? {} : { width, height }) });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }), tell = (method, params) => send(method, params, sessionId);
    const problems = [], requests = [], loads = [];
    listeners.push({ session: sessionId, run: m => {
      if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) problems.push(m.params.args.map(a => a.value ?? a.description).join(' '));
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
      if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
      if (m.method === 'Page.loadEventFired') loads.splice(0).forEach(done => done());
    } });
    for (const domain of ['Page', 'Runtime', 'Log', 'Network']) await tell(`${domain}.enable`);
    await tell('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: phone });
    if (phone) { await tell('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await tell('Emulation.setEmitTouchEventsForMouse', { enabled: false }); }
    if (calm || dark) await tell('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: calm ? 'reduce' : 'no-preference' }, { name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    await tell('Network.setExtraHTTPHeaders', { headers: { 'Accept-Language': lang } });
    await tell('Emulation.setLocaleOverride', { locale: lang === 'ar' ? 'ar-SA' : 'en-GB' }).catch(() => undefined);

    /** Runs code in the page and returns its value. */
    const run = async (code, ...values) => {
      const expression = typeof code === 'function' ? `(${code})(${values.map(v => JSON.stringify(v)).join(',')})` : code;
      const { result, exceptionDetails } = await tell('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    const until = async (code, ms = 10000, ...values) => { for (const end = Date.now() + ms; Date.now() < end; await pause(30)) if (await run(code, ...values).catch(() => false)) return; throw new Error(`Waited in vain for ${code}`); };
    const loaded = () => new Promise(done => loads.push(done));
    const goto = async url => { const done = loaded(); await tell('Page.navigate', { url }); await done; };
    const reload = async () => { const done = loaded(); await tell('Page.reload'); await done; };
    const picture = async file => { const { data } = await tell('Page.captureScreenshot', { format: file.endsWith('.jpg') ? 'jpeg' : 'png', quality: 88 }); await mkdir(dirname(file), { recursive: true }); await writeFile(file, Buffer.from(data, 'base64')); };
    const mouse = (type, x, y, more = {}) => tell('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
    const hover = (x, y) => mouse('mouseMoved', x, y, { button: 'none', buttons: 0 });
    const click = async (x, y) => { await hover(x, y); await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y); };
    const drag = async (from, to, steps = 12) => { await hover(...from); await mouse('mousePressed', ...from); for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps); await pause(16); } await mouse('mouseReleased', ...to); };
    const touch = (type, points) => tell('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id = 0]) => ({ x, y, id })) });
    const tap = async (x, y) => { await touch('touchStart', [[x, y]]); await pause(40); await touch('touchEnd', []); };
    /** `held`: 1 = Alt, 2 = Ctrl, 4 = Cmd, 8 = Shift, or their sum. Enter and Space press the button that has the focus, as a real key does. */
    const key = async (type, code, name = code === 'Space' ? ' ' : KEYS[code] ? code : code.replace(/^(Key|Digit)/, '').toLowerCase(), held = 0) => {
      const text = type === 'keyDown' && !(held & 7) ? { Enter: '\r', Space: ' ' }[code] : undefined;
      await tell('Input.dispatchKeyEvent', { type, code, key: name, modifiers: held, windowsVirtualKeyCode: KEYS[code] ?? name.toUpperCase().charCodeAt(0), ...(text ? { text } : {}) });
    };
    const press = async (code, name, held) => { await key('keyDown', code, name, held); await key('keyUp', code, name, held); };
    const type = text => tell('Input.insertText', { text });
    /** The middle of the first element that fits and holds this text. */
    const find = (selector, text = '') => run((s, t) => { const e = [...document.querySelectorAll(s)].find(x => x.textContent.includes(t) || x.getAttribute('aria-label')?.includes(t)); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, selector, text);
    const press_ = async (selector, text) => { const at = await find(selector, text); if (!at) throw new Error(`Not found: ${selector} "${text ?? ''}"`); await (phone ? tap(...at) : click(...at)); };
    /** How the computer and the network behave: `cpu` times slower, `mbit` per second, `latency` in milliseconds. */
    const slow = async ({ offline = false, cpu = 1, mbit = 0, latency = 0 } = {}) => {
      await tell('Emulation.setCPUThrottlingRate', { rate: cpu });
      await tell('Network.emulateNetworkConditions', { offline, latency, downloadThroughput: mbit ? mbit * 125000 : -1, uploadThroughput: -1 });
    };
    /** Shows this tab and hides the others of its window. */
    const front = () => tell('Page.bringToFront');
    /** Runs in every page before the page's own code. */
    const before = code => tell('Page.addScriptToEvaluateOnNewDocument', { source: typeof code === 'function' ? `(${code})()` : code });
    const downloads = folder => send('Browser.setDownloadBehavior', { behavior: 'allow', browserContextId, downloadPath: folder });
    /** Gives a file to a file input, as if a person had chosen it. */
    const choose = async (selector, file) => {
      const { result } = await tell('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(selector)})` });
      await tell('DOM.setFileInputFiles', { files: [file], objectId: result.objectId });
    };
    return { context: browserContextId, tell, run, until, goto, reload, picture, mouse, hover, click, drag, touch, tap, key, press, type, find, clickOn: press_, slow, front, before, downloads, choose, problems, requests, close: () => send('Target.closeTarget', { targetId }) };
  };
  const close = async () => { await send('Browser.close').catch(() => undefined); socket.close(); await Promise.race([gone, pause(4000)]); if (child.exitCode === null) child.kill('SIGKILL'); await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined); };
  return { page, close, pid: child.pid, version: (await send('Browser.getVersion')).product };
}
