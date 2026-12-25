// The card that messengers show for a link to this page. They only read index.html, so every link has the same one: the page, and
// not the home that lies in the link.
import { NAME } from '../name.ts';
import { say, type TextKey } from './texts.ts';

/** The lines for the head of index.html. A page that has no public address yet has no picture to show, and no lines. */
export function cardOf(address: string): string {
  if (!address) return '';
  const both = (key: TextKey): string => `${say('en', key)} ${say('ar', key)}`;
  const lines = {
    'og:type': 'website', 'og:url': address, 'og:title': `${NAME.en} · ${NAME.ar}`, 'og:description': both('app.description'),
    'og:image': `${address}preview.jpg`, 'og:image:width': '1200', 'og:image:height': '630', 'og:image:alt': both('first.headline'),
  };
  return Object.entries(lines).map(([name, words]) => `<meta property="${name}" content="${words.replace(/[&"<]/g, sign => `&#${sign.charCodeAt(0)};`)}" />`).join('\n    ');
}
