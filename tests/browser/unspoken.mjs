// What a screen reader could not say, or would say in the wrong language. The answer is a list of sentences, empty when all is well:
// assert.deepEqual(await page.unspoken(), [])
import { MAKER, NAME } from '../../src/name.ts';
import texts from '../../src/page/texts.json' with { type: 'json' };

const USED = ['button', 'link', 'textbox', 'searchbox', 'spinbutton', 'slider', 'checkbox', 'radio', 'combobox', 'listbox', 'image', 'dialog', 'region', 'progressbar'];
const arabic = Object.values(texts).flatMap(({ ar }) => (typeof ar === 'string' ? ar : Object.values(ar))).join(' ').replace(/\{\w+\}/g, '');
/** Names that stand in Latin letters on the Arabic page, too: keys, browsers and kinds of files, as the Arabic texts have them. */
const LATIN = [NAME.en, ...(MAKER ? [MAKER.name] : []), ...new Set(arabic.match(/[a-z]{3,}/gi))];

export async function unspoken(page) {
  const { nodes } = await page.tell('Accessibility.getFullAXTree');
  const nameless = nodes.filter(({ ignored, role, name }) => !ignored && USED.includes(role?.value) && !name?.value?.trim()).map(({ role }) => `a ${role.value} without a name`);
  const foreign = await page.run(latin => {
    const words = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) if (!walk.currentNode.parentElement.closest('script, noscript, style')) words.push([walk.currentNode.parentElement, walk.currentNode.data]);
    for (const name of ['aria-label', 'aria-valuetext', 'title', 'alt', 'placeholder']) for (const e of document.querySelectorAll(`[${name}]`)) words.push([e, e.getAttribute(name)]);
    // the other language is right where the page says that it comes: the button for the language does
    const wrong = { ar: /[a-z]{3}/i, en: /[\u0600-\u06ff]/ };
    return words.filter(([e, text]) => wrong[e.closest('[lang]').lang].test(latin.reduce((rest, word) => rest.replaceAll(word, ''), text))).map(([, text]) => `"${text.trim()}" is in the wrong language`);
  }, LATIN);
  return [...new Set([...nameless, ...foreign])];
}
