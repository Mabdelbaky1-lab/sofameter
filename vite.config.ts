import { createHash } from 'node:crypto';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { KEYS } from './src/core/keys.ts';
import { NAME } from './src/name.ts';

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
      if (single && !inline.length) this.error('The program is not inside the page, so the rule for scripts would block it.');
      const rules = [
        "default-src 'none'", `script-src ${single ? inline.join(' ') : "'self'"}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
        "connect-src 'self' blob:", `font-src ${single ? 'data:' : "'self'"}`, `worker-src ${single ? 'blob:' : "'self'"}`, "base-uri 'none'", "form-action 'none'",
      ].join('; ');
      page.source = html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${rules}" />\n    <meta name="referrer" content="no-referrer" />`);
      if (single) return;
      const files = Object.keys(bundle).sort(), version = hash(files.join() + page.source, 'hex').slice(0, 10);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker(files, version) });
    } },
  };
}

/** Keeps the files of this version. The page itself comes from the network when there is one, so updates arrive. */
const worker = (files: string[], version: string): string => `const CACHE = '${KEYS.files}${version}', FILES = ${JSON.stringify(['./', ...files.filter(f => f !== 'index.html')])};
addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
addEventListener('activate', e => e.waitUntil(caches.keys().then(names => Promise.all(names.filter(n => n.startsWith('${KEYS.files}') && n !== CACHE).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const kept = () => caches.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
  e.respondWith(e.request.mode === 'navigate' ? fetch(e.request).catch(kept) : kept().then(r => r || fetch(e.request)));
});
`;

/** The name of the tool stands in src/name.ts and nowhere else. */
const named = (): Plugin => ({ name: 'named', transformIndexHtml: html => html.replaceAll('%NAME%', NAME.en) });

/** The one-file version stays one file: it has no still pictures, and the list of furniture draws its pieces itself. */
const bare = (): Plugin => ({ name: 'bare', enforce: 'pre', load: id => (id.includes('.webp?') ? "export default ''" : null) });

export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: mode === 'single' ? false : 'public',
  plugins: [named(), react(), ...(mode === 'single' ? [bare(), viteSingleFile()] : []), sealed(mode === 'single')],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', target: 'es2022', chunkSizeWarningLimit: 1200 },
}));
