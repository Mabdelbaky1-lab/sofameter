// The whole home in the part of the address after the #. A browser never sends that part to a server.
//
// Behind "#h1" stand letters and digits for: one byte that says whether the content is packed, four bytes of check sum,
// and the content, which home.ts describes.
import { Reader, Writer } from './coder.ts';
import { codeHome, type LinkFile } from './home.ts';
import { checkSum, fromSigns, piecesOf, toSigns } from './text.ts';

export const LINK = {
  /** "h" for home, then the version of the format. A change that old pages cannot read gets a new number. */
  mark: '#h1',
  /** Up to here nothing has to be said about the length. */
  quiet: 2000,
  /** Longer links are not offered: the file is. */
  most: 4000,
  /** Nothing longer is read, packed or unpacked. */
  readMost: 16_000, bytesMost: 65_536,
  /** Mail programs cut the longest link into fewer lines than this. */
  linesMost: 70,
} as const;

const PLAIN = 0, PACKED = 1;

/** The part after the address, from "#h1" on. */
export async function toHash(home: LinkFile): Promise<string> {
  const writer = new Writer();
  codeHome(writer, home);
  const plain = writer.bytes(), small = await packed(plain), sum = checkSum(plain);
  return LINK.mark + toSigns(Uint8Array.from([small ? PACKED : PLAIN, sum >>> 24, sum >>> 16 & 255, sum >>> 8 & 255, sum & 255, ...(small ?? plain)]));
}

export type FromHash = { file: LinkFile } | { problem: 'none' | 'broken' | 'newer' | 'old-browser' };

/** Never throws and never takes long, whatever stands there. */
export async function fromHash(hash: string): Promise<FromHash> {
  // the version is one digit, so that the first sign of the home is never taken for a part of it
  const [, kind, version] = /^#([hq])(\d|$)/i.exec(hash.slice(0, 3)) ?? [];
  if (kind === undefined) return { problem: 'none' };
  if (version > '1') return { problem: 'newer' };
  // a home in digits ("#q1", see qr.ts) only comes here when it cannot be read
  if (version !== '1' || kind.toLowerCase() === 'q' || hash.length > LINK.readMost) return { problem: 'broken' };
  const pieces = piecesOf(hash.slice(3)), whole = await homeIn(pieces.join(''));
  if ('file' in whole) return whole;
  // perhaps the last pieces are words that somebody copied along with the link, or "?utm_source=..." from a messenger
  for (let count = Math.min(pieces.length - 1, LINK.linesMost); count > 0; count--) {
    const part = await homeIn(pieces.slice(0, count).join(''));
    if ('file' in part) return part;
  }
  return whole;
}

async function homeIn(signs: string): Promise<FromHash> {
  const bytes = fromSigns(signs);
  // the first eight bytes are one number: when signs of it are missing, there is no first byte either
  if (!bytes || bytes.length < 8) return { problem: 'broken' };
  if (bytes[0] > PACKED) return { problem: 'newer' };
  let plain: Uint8Array | null = bytes.subarray(5);
  if (bytes[0] === PACKED) {
    const unpacker = made(() => new DecompressionStream('deflate-raw'));
    if (!unpacker) return { problem: 'old-browser' };
    plain = await unpacked(plain, unpacker);
  }
  if (!plain || checkSum(plain) !== new DataView(bytes.buffer).getUint32(1)) return { problem: 'broken' };
  try {
    const reader = new Reader(plain), file = codeHome(reader);
    return reader.atEnd() ? { file } : { problem: 'broken' };
  } catch {
    // the check sum is right, but no page has written this
    return { problem: 'broken' };
  }
}

/** null in browsers from before 2023: they do not have the tool, or do not know this way to pack. */
const made = <T>(make: () => T): T | null => { try { return make(); } catch { return null; } };
const streamOf = (bytes: Uint8Array): ReadableStream<Uint8Array> => new Blob([bytes]).stream();

/** null when packing is of no use: it gets no shorter, the browser cannot do it, or nobody would unpack that much again. */
async function packed(plain: Uint8Array): Promise<Uint8Array | null> {
  const packer = plain.length > LINK.bytesMost ? null : made(() => new CompressionStream('deflate-raw'));
  if (!packer) return null;
  const small = new Uint8Array(await new Response(streamOf(plain).pipeThrough(packer)).arrayBuffer());
  return small.length < plain.length ? small : null;
}

/** null when it is damaged or becomes far too big. */
async function unpacked(small: Uint8Array, unpacker: DecompressionStream): Promise<Uint8Array | null> {
  const reader = streamOf(small).pipeThrough(unpacker).getReader(), plain = new Uint8Array(LINK.bytesMost);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return plain.subarray(0, size);
      plain.set(value, size);   // throws when there is no room left
      size += value.length;
    }
  } catch {
    // nobody waits for the rest any more
    reader.cancel().catch(() => undefined);
    return null;
  }
}
