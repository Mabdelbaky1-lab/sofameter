// The link for the page: from the open home to an address and back.
import { readHome, writeHome, type HomeFile } from '../design/file.ts';
import type { Issue } from '../plan/types.ts';
import type { LinkFile } from './home.ts';
import { fromHash, LINK, toHash } from './index.ts';

export type LeftOut = 'pictures' | 'models' | 'notes' | 'prices' | 'designs';
export interface HomeLink { url: string; length: number; size: 'quiet' | 'long' | 'too-long'; left: LeftOut[] }

/** The link to this home with one of its designs. `address` is the page without anything behind it. */
export async function linkOf(file: HomeFile, design: string, address: string): Promise<HomeLink> {
  const shown = file.designs.find(d => d.id === design) ?? file.designs[0];
  const url = address + await toHash(JSON.parse(writeHome({ ...file, designs: [shown] })) as LinkFile);
  const paints = [shown.surfaces, ...shown.furniture.map(f => f.materials ?? {})].flatMap(p => Object.values(p));
  const left: [LeftOut, boolean][] = [
    ['pictures', paints.some(p => p.textureAssetId)], ['models', shown.furniture.some(f => f.modelId)], ['notes', shown.furniture.some(f => f.notes)],
    ['prices', shown.furniture.some(f => f.price !== undefined)], ['designs', file.designs.length > 1],
  ];
  return { url, length: url.length, size: url.length <= LINK.quiet ? 'quiet' : url.length <= LINK.most ? 'long' : 'too-long', left: left.filter(([, yes]) => yes).map(([what]) => what) };
}

export type OpenedLink = { file: HomeFile; issues: Issue[] } | { problem: 'none' | 'broken' | 'newer' | 'old-browser' };

/** A home from a link goes through the same strict reader as a home from a file. */
export async function openLink(hash: string): Promise<OpenedLink> {
  const found = await fromHash(hash);
  if ('problem' in found) return found;
  const { file, issues } = readHome(found.file);
  return file ? { file, issues } : { problem: 'broken' };
}
