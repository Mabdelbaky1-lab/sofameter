/** The name of the tool. It stands only here: texts write {app}, and index.html and the offline app get it when the page is built. */
export const NAME = { en: 'Sofameter', ar: 'صوفامتر' } as const;
/** The public address of the page, with a slash at the end. Links that are made in the one-file version begin with it, because a file
 *  on a disk has no address, and messengers find the preview picture there. Links that people have sent hold it, so a move needs a
 *  page that stays at the old address and forwards them. */
export const PAGE: string = 'https://mabdelbaky1-lab.github.io/sofameter/';
/** Where the code lives. */
export const SOURCE = 'https://github.com/Mabdelbaky1-lab/sofameter';
/** Who made it: one line under "About". Without it (null) nothing is shown. */
export const MAKER: { name: string; link: string } | null = { name: 'Mohamed Abdelbaky', link: 'https://github.com/Mabdelbaky1-lab' };
