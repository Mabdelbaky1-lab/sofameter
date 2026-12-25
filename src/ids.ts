/** Names for things that only have to be told apart while the page is open. */
let last = 0;
export const newId = (prefix: string): string => `${prefix}${++last}`;

/** The name of a home in the browser's storage; different on every visit and in every tab. */
export const homeId = (): string => `home-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** A name made from the content: the same picture always has the same name, in every file and on every computer. */
export function contentId(prefix: string, text: string): string {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995); b ^= b >>> 15;
  }
  return `${prefix}${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}
