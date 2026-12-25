// A whole home in one link, without a server. The page needs two files of this folder: this one, and qr.ts for the
// square code. A home goes through the files in this order, and a link takes the same way back:
//
//   home.ts   puts everything into a fixed order, which is the format
//   coder.ts  writes it as bytes; the names of lists.ts become numbers
//   hash.ts   packs the bytes and adds a check sum
//   text.ts   writes them as letters and digits, which every messenger leaves alone
//
// The first test in link.test.ts shows the link of a small home byte by byte.
import { readHome, writeHome, type HomeFile } from '../design/file.ts';
import type { Design } from '../design/types.ts';
import type { Issue } from '../plan/types.ts';
import { fromHash, LINK, toHash } from './hash.ts';
import type { LinkFile } from './home.ts';
import { fromDigits } from './qr.ts';

export type LeftOut = 'pictures' | 'models' | 'notes' | 'prices' | 'designs';
export interface HomeLink { url: string; length: number; size: 'quiet' | 'long' | 'too-long'; left: LeftOut[] }

/** The link to this home with one of its designs. `address` is the page without anything behind it. */
export async function linkOf(file: HomeFile, design: string, address: string): Promise<HomeLink> {
  const shown = file.designs.find(d => d.id === design) ?? file.designs[0];
  // once through the strict reader, so that a link holds what a file would give: tidy outlines, turns and names
  const { file: tidy } = readHome(writeHome({ plan: file.plan, designs: [withoutPictures(shown)], pictures: {} }));
  if (!tidy) throw new Error('a home with mistakes in its plan has no link');
  const url = address + await toHash(JSON.parse(writeHome(tidy)) as LinkFile), { length } = url;
  return { url, length, size: length <= LINK.quiet ? 'quiet' : length <= LINK.most ? 'long' : 'too-long', left: leftOut(file, shown) };
}

/** Where an own picture was, there is the usual look. */
function withoutPictures(design: Design): Design {
  const usual = (paint: Design['surfaces'] = {}) => Object.fromEntries(Object.entries(paint).filter(([, { textureAssetId }]) => !textureAssetId));
  return { ...design, surfaces: usual(design.surfaces), furniture: design.furniture.map(item => ({ ...item, materials: usual(item.materials) })) };
}

/** What stays behind, so that the page can say so. */
function leftOut({ designs }: HomeFile, { surfaces, furniture }: Design): LeftOut[] {
  const paints = [surfaces, ...furniture.map(f => f.materials ?? {})].flatMap(all => Object.values(all));
  const left: Record<LeftOut, boolean> = {
    pictures: paints.some(p => p.textureAssetId), models: furniture.some(f => f.modelId), notes: furniture.some(f => f.notes),
    prices: furniture.some(f => f.price !== undefined), designs: designs.length > 1,
  };
  return (Object.keys(left) as LeftOut[]).filter(what => left[what]);
}

export type OpenedLink = { file: HomeFile; issues: Issue[] } | { problem: 'none' | 'broken' | 'newer' | 'old-browser' };

/** The home in the part of the address after the #. It goes through the same strict reader as a home from a file. */
export async function openLink(hash: string): Promise<OpenedLink> {
  const found = await fromHash(fromDigits(hash) ?? hash);
  if ('problem' in found) return found;
  const { file, issues } = readHome(found.file);
  return file ? { file, issues } : { problem: 'broken' };
}
