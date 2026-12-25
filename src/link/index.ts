// The whole home in the part of the address after the #. A browser never sends that part to a server.
import { BadLink, Reader, Writer } from './coder.ts';
import { codeHome, type LinkFile } from './home.ts';
import { checkSum, fromSigns, toSigns } from './text.ts';

export const LINK = {
  /** "h" for home, then the version of the format. A change that old pages cannot read gets a new number. */
  mark: '#h1',
  /** Up to here nothing has to be said about the length. */
  quiet: 2000,
  /** Longer links are not offered: the file is. */
  most: 4000,
  /** Nothing longer is read, packed or unpacked. */
  readMost: 16_000, bytesMost: 65_536,
} as const;

const PACKED = 1;

/** The part after the address, from "#h1" on. */
export async function toHash(file: LinkFile): Promise<string> {
  const writer = new Writer();
  codeHome(writer, file);
  const plain = writer.bytes(), small = await squeeze(plain), packed = small !== null && small.length < plain.length, sum = checkSum(plain);
  return LINK.mark + toSigns(Uint8Array.from([packed ? PACKED : 0, sum >>> 24, sum >>> 16 & 255, sum >>> 8 & 255, sum & 255, ...(packed ? small : plain)]));
}

export type FromHash = { file: LinkFile } | { problem: 'none' | 'broken' | 'newer' | 'old-browser' };

export async function fromHash(hash: string): Promise<FromHash> {
  const mark = /^#h(\d+)/.exec(hash);
  if (!mark) return { problem: 'none' };
  // the version is one digit, so that the first sign of the home is never taken for a part of it
  if (hash[2] !== '1') return { problem: 'newer' };
  if (hash.length > LINK.readMost) return { problem: 'broken' };
  const bytes = fromSigns(hash.slice(3));
  if (!bytes || bytes.length < 6) return { problem: 'broken' };
  if (bytes[0] > PACKED) return { problem: 'newer' };
  if (bytes[0] === PACKED && typeof DecompressionStream === 'undefined') return { problem: 'old-browser' };
  try {
    const plain = bytes[0] === PACKED ? await unsqueeze(bytes.subarray(5)) : bytes.subarray(5);
    if (!plain || checkSum(plain) !== new DataView(bytes.buffer, bytes.byteOffset).getUint32(1)) return { problem: 'broken' };
    const reader = new Reader(plain), file = codeHome(reader);
    return reader.atEnd() ? { file } : { problem: 'broken' };
  } catch (error) {
    if (error instanceof BadLink || error instanceof TypeError || error instanceof RangeError) return { problem: 'broken' };
    throw error;
  }
}

const streamOf = (bytes: Uint8Array): ReadableStream<Uint8Array> => new Blob([bytes]).stream();

async function squeeze(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  return new Uint8Array(await new Response(streamOf(bytes).pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
}

/** null when it is broken or would become far too big. */
async function unsqueeze(bytes: Uint8Array): Promise<Uint8Array | null> {
  const reader = streamOf(bytes).pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > LINK.bytesMost) { void reader.cancel(); return null; }
      parts.push(value);
    }
  } catch { return null; }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}
