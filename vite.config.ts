import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { build, defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { KEYS } from './src/core/keys.ts';
import { PAGE } from './src/name.ts';
import { cardOf } from './src/page/card.ts';
import { earlyPage } from './src/page/first/Early.tsx';
import { say } from './src/page/texts.ts';

/** Only at build time: the page may load nothing from anywhere else, and it opens again without a network. */
function sealed(single: boolean): Plugin {
  const hash = (text: string, how: 'base64' | 'hex') => createHash('sha256').update(text).digest(how);
  return {
    name: 'sealed', apply: 'build', enforce: 'post',
    // 'post': the plugin for the one-file version puts the program into the page in the same late round, and we come after it in the list
    generateBundle: { order: 'post', handler(_, bundle) {
      if (!Object.keys(bundle).some(f => f.endsWith('.html'))) this.error('There is no page in the build yet, so it would go out without its rules.');
      const page = bundle['index.html'];
      if (page?.type !== 'asset') return;   // a trial page of the tests, never published
      const html = String(page.source), inline = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].filter(m => m[1].trim()).map(m => `'sha256-${hash(m[1], 'base64')}'`);
      // the small script that runs first, and in the one-file version the program
      if (inline.length !== (single ? 2 : 1)) this.error(`There are ${inline.length} scripts inside the page, so the rule for scripts would block one or let a strange one in.`);
      const rules = [
        "default-src 'none'", `script-src ${single ? '' : "'self' "}${inline.join(' ')}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
        "connect-src 'self' blob:", `font-src ${single ? 'data:' : "'self'"}`, `worker-src ${single ? 'blob:' : "'self'"}`, "base-uri 'none'", "form-action 'none'",
      ].join('; ');
      page.source = html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${rules}" />\n    <meta name="referrer" content="no-referrer" />`);
      if (single) return;
      const files = Object.keys(bundle).sort(), version = hash(files.join() + page.source, 'hex').slice(0, 10);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker(files, version) });
    } },
  };
}

/**
 * Keeps the files of this version. The page itself comes from the network when there is one, so updates arrive. Pictures are many,
 * and nobody sees all of them: each is kept when it is loaded for the first time.
 */
const worker = (files: string[], version: string): string => `const CACHE = '${KEYS.files}${version}', FILES = ${JSON.stringify(['./', ...files.filter(f => f !== 'index.html' && !f.endsWith('.webp'))])};
addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
addEventListener('activate', e => e.waitUntil(caches.keys().then(names => Promise.all(names.filter(n => n.startsWith('${KEYS.files}') && n !== CACHE).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const kept = () => caches.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
  const load = async () => {
    const answer = await fetch(e.request);
    if (answer.ok && e.request.url.endsWith('.webp')) await (await caches.open(CACHE)).put(e.request, answer.clone());
    return answer;
  };
  e.respondWith(e.request.mode === 'navigate' ? fetch(e.request).catch(kept) : kept().then(r => r || load()));
});
`;

/** The words of index.html come from the same table as all others, and the name of the tool from src/name.ts. */
const worded = (): Plugin => ({
  name: 'worded', transformIndexHtml: html => html.replace('%TITLE%', say('en', 'app.title')).replace('%DESCRIPTION%', say('en', 'app.description')).replace('%CARD%', cardOf(PAGE)),
});

/** Puts the first page and its small script into index.html, so that there is something to see and to read before the program is loaded. */
const early = (): Plugin => ({
  name: 'early', apply: 'build',
  transformIndexHtml: { order: 'post', async handler(html, { path, bundle = {} }) {
    if (path !== '/index.html') return html;
    const files = Object.values(bundle), modules = files.flatMap(file => (file.type === 'chunk' ? Object.entries(file.modules) : []));
    const uses = (file: string) => modules.find(([id, { renderedLength }]) => renderedLength && id.endsWith(file))?.[0];
    const stills = Object.fromEntries(files.flatMap(file => {
      const name = file.type === 'asset' && file.originalFileNames[0]?.match(/^src\/scene\/stills\/([\w-]+)\.webp$/)?.[1];
      return name ? [[name, `./${file.fileName}`]] : [];
    }));
    // the stored way of the sofa is only in a version that shows it
    const way = uses('/src/getin/first.json'), spare = way ? JSON.parse(readFileSync(way, 'utf8')).spare : null;
    const small = await build({
      configFile: false, logLevel: 'warn', define: { STILLS: JSON.stringify(stills) },
      build: { write: false, target: 'es2017', rollupOptions: { input: 'src/page/first/early.ts', output: { format: 'iife' } } },
    });
    const script = [small].flat().flatMap(result => ('output' in result ? result.output : [])).map(file => (file.type === 'chunk' ? file.code : '')).join('').trim();
    return html.replace('<html lang="en">', '<html lang="en" class="early first">').replace('<title>', () => `<script>${script}</script>\n    <title>`)
      .replace('<div id="root"></div>', () => `<div id="root">\n      ${earlyPage({ stills, spare, majlis: !!uses('/src/majlis/Card.tsx') })}\n    </div>`);
  } },
});

/**
 * The table of texts comes in two halves, so that nobody waits for words that he does not see yet: what a file of the first program
 * may say is in the program, and src/page/rest.ts brings the others along. The notes for translators stay at home.
 */
function texts(): Plugin {
  let isPage = true;
  return {
    name: 'texts', enforce: 'pre', apply: 'build',
    // a trial page of the tests has one half with everything
    configResolved: ({ build: { rollupOptions } }) => { isPage = !rollupOptions.input; },
    async transform(code, id) {
      const [file, half] = id.split('?'), first = new Map<string, string>();
      if (!file.endsWith('/src/page/texts.json')) return;
      /** A file and everything that it imports. What it loads later with import() does not belong to the first program. */
      const read = async (path: string): Promise<void> => {
        if (first.has(path) || !path.includes('/src/') || path === file) return;
        first.set(path, '');
        const { code: inside, importedIds } = await this.load({ id: path, resolveDependencies: true });
        first.set(path, inside ?? '');
        await Promise.all(importedIds.map(read));
      };
      if (isPage) await read(file.replace('page/texts.json', 'main.tsx'));
      const all = [...first.values()].join('\n'), families = [...all.matchAll(/`([a-z][\w.-]*\.)\$\{/g)].map(([, start]) => start);
      const isFirst = (key: string): boolean => !isPage || new RegExp(`["'\`]${key.replaceAll('.', '\\.')}["'\`]`).test(all) || families.some(start => key.startsWith(start));
      const rows = Object.entries(JSON.parse(code) as Record<string, object>).filter(([key]) => isFirst(key) !== (half === 'later'));
      return { code: JSON.stringify(Object.fromEntries(rows.map(([key, row]) => [key, { ...row, use: undefined }]))), map: null };
    },
  };
}

/** The one-file version stays one file: it has no still pictures, and the list of furniture draws its pieces itself. */
const bare = (): Plugin => ({ name: 'bare', enforce: 'pre', load: id => (id.includes('.webp?') ? "export default ''" : null) });

export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: mode === 'single' ? false : 'public',
  plugins: [worded(), texts(), early(), react(), ...(mode === 'single' ? [bare(), viteSingleFile()] : []), sealed(mode === 'single')],
  // without the polyfill an older Safari loads the 3D part a moment later, and nobody else downloads what only that one needs
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', target: 'es2022', modulePreload: { polyfill: false }, chunkSizeWarningLimit: 1200 },
}));
