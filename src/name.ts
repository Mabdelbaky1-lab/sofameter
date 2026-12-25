/** The name of the tool. It stands only here: texts write {app}, and index.html and the offline app get it when the page is built. */
export const NAME = { en: 'Sofameter', ar: 'صوفامتر' } as const;
/** The public address of the page, with a slash at the end. Links that are made in the one-file version begin with it, and messengers
 *  find the preview picture there. Empty until the owner has decided, see SPEC.md, question 1. */
export const PAGE: string = '';
/** Who made it: one line under "About", with a link to a profile. Null until the owner has decided, see SPEC.md, question 3. Then nothing is shown. */
export const MAKER: { name: string; link: string } | null = null;
