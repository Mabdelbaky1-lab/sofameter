// The program takes over from the page that stood in index.html before it (Early.tsx): in one go, so that nothing flickers, and
// nothing that somebody has done in the meantime is lost.
import type { Lang } from '../../plan/words.ts';
import { home, page, setSettings } from '../state.ts';

const named = (name: string): HTMLElement | null => document.querySelector(`[data-do="${name}"]`);

/** `draw` puts the program in the place of the early page at once. */
export function takeOver(draw: () => void): void {
  const root = document.documentElement, { lang, classList, dataset: { light, wish } } = root;
  // there is no early page while somebody develops
  if (!classList.contains('early')) { draw(); return; }
  const focused = document.activeElement?.closest<HTMLElement>('[data-do]')?.dataset.do;
  if (page.getState().place === 'first') {
    if (lang !== page.getState().settings.lang) setSettings({ lang: lang as Lang });
    if (light !== home.getState().design.lighting.time) home.getState().setLight(light as 'day' | 'evening');
  }
  classList.remove('early', 'first', 'opening', 'broken');
  delete root.dataset.wish;
  for (const name of ['--still', '--gate']) root.style.removeProperty(name);
  draw();
  if (focused) named(focused)?.focus({ preventScroll: true });
  if (wish) named(wish)?.click();
}
