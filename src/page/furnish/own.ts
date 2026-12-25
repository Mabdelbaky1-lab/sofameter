// A person's own pictures and 3D models. They are checked and made smaller here, on the device, and they never leave it.
import { freshItem } from '../../core/store.ts';
import { isPicture, usedPictures } from '../../design/file.ts';
import { DESIGN_LIMITS, type FurnitureItem, type Vec3 } from '../../design/types.ts';
import { checkGlb, type GlbProblem } from '../../furniture/glb.ts';
import { LIMITS } from '../../plan/types.ts';
import { home } from '../state.ts';
import type { TextKey, Values } from '../texts.ts';

/** A file that cannot be used, with the words for it. */
export class Refused extends Error {
  readonly words: { key: TextKey; values?: Values };
  constructor(words: Refused['words']) { super(words.key); this.words = words; }
}

const MEGABYTES = 24;
export function checkWeight({ size }: Pick<File, 'size'>): void {
  if (size > MEGABYTES * 1e6) throw new Refused({ key: 'own.large', values: { n: MEGABYTES } });
}

/** What rooms and furniture may need beside the pictures in the file of a plan. */
const PLAN_CHARS = 2_000_000;

/** Puts a file into the plan. */
export function keepFile(dataUrl: string): string {
  if (!isPicture(dataUrl)) throw new Refused({ key: 'own.picture.wrong' });
  const { designs, pictures, addPicture } = home.getState(), others = [...usedPictures(designs)].map(id => pictures[id]).filter(url => url && url !== dataUrl);
  const chars = others.reduce((sum, url) => sum + url.length, dataUrl.length);
  if (others.length >= DESIGN_LIMITS.pictures || chars > LIMITS.fileChars - PLAN_CHARS) throw new Refused({ key: 'own.full' });
  return addPicture(dataUrl);
}

// ---------- pictures ----------

const SIDE = 2048, MOST_POINTS = 120_000_000;

/** Enough points for a picture that fills a wall. */
export function shrunk(width: number, height: number): [number, number] {
  const by = Math.min(1, SIDE / Math.max(width, height));
  return [Math.max(1, Math.round(width * by)), Math.max(1, Math.round(height * by))];
}

/** Where a picture lies. On walls, floors and ceilings it is kept as it is. On furniture the 3D view begins a pattern in the middle of the
 *  body, so the picture is cut there, and on top of a piece it begins at the back, so there it is kept upside down as well. */
export type Lies = 'surface' | 'front' | 'top';

function jpeg(image: HTMLImageElement, lies: Lies): string {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d')!, [w, h] = shrunk(image.naturalWidth, image.naturalHeight);
  [canvas.width, canvas.height] = [w, h];
  // JPEG knows nothing see-through
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, w, h);
  pen.imageSmoothingQuality = 'high';
  if (lies === 'top') pen.setTransform(1, 0, 0, -1, 0, h);
  const [x, y] = lies === 'surface' ? [w, h] : [Math.round(w / 2), Math.round(h / 2)];
  for (const left of [x - w, x]) for (const top of [y - h, y]) pen.drawImage(image, left, top, w, h);
  return canvas.toDataURL('image/jpeg', 0.86);
}

export interface OwnPicture { id: string; /** Width by height. */ ratio: number }

/** Reads a picture of any kind that the browser knows. It is written anew: smaller, and without the place where a photo was taken. */
export async function readPicture(file: File, lies: Lies): Promise<OwnPicture> {
  checkWeight(file);
  const image = new Image(), url = URL.createObjectURL(file);
  let small: string;
  try {
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
    const { naturalWidth: width, naturalHeight: height } = image;
    // a small file can hold a picture of a billion points
    if (!width || !height || width * height > MOST_POINTS) throw new Error('size');
    await image.decode();
    small = jpeg(image, lies);
  } catch { throw new Refused({ key: 'own.picture.wrong' }); } finally { URL.revokeObjectURL(url); }
  return { id: keepFile(small), ratio: image.naturalWidth / image.naturalHeight };
}

// ---------- a picture in a frame ----------

/** Both sides of the wooden frame together, in metres. */
const FRAME = 0.04;

/** Width by height, as the file says it. The size of a frame is kept in whole centimetres, and a small one would bend its picture. */
function ratioOf({ size: [w, h], materials }: FurnitureItem): number {
  const jpeg = home.getState().pictures[materials!.border.textureAssetId!] ?? '', bytes = atob(jpeg.slice(jpeg.indexOf(',') + 1, 100_000 + jpeg.indexOf(',') + 1)), at = (i: number): number => bytes.charCodeAt(i) * 256 + bytes.charCodeAt(i + 1);
  // a JPEG file has parts, each with its kind and its length. One of these three kinds has the height and the width
  for (let i = 2; i + 8 < bytes.length; i += 2 + at(i + 2)) if ([0xffc0, 0xffc1, 0xffc2].includes(at(i))) return at(i + 7) / at(i + 5);
  return (w - FRAME) / (h - FRAME);
}

/** The same frame with an own picture. The shapes that are drawn on the usual picture would lie over it, so they become clear. */
export function framed(item: FurnitureItem, { id, ratio }: OwnPicture, width = item.size[0]): FurnitureItem {
  const inside = width - FRAME;
  return {
    ...item, size: [width, inside / ratio + FRAME, item.size[2]],
    materials: { ...item.materials, border: { materialId: 'custom-image', textureAssetId: id, textureSize: inside }, picture: { materialId: 'glass-clear', opacity: 0.05 } },
  };
}
export const isFramed = ({ catalogId, materials }: Pick<FurnitureItem, 'catalogId' | 'materials'>): boolean => catalogId === 'art-frame' && !!materials?.border?.textureAssetId;

/** What changes when another size is typed. A photo keeps its proportions. */
export function resized(item: FurnitureItem, size: Vec3): Pick<FurnitureItem, 'size' | 'materials'> {
  if (!isFramed(item)) return { size };
  const ratio = ratioOf(item), width = size[0] === item.size[0] && size[1] !== item.size[1] ? (size[1] - FRAME) * ratio + FRAME : size[0];
  const next = framed({ ...item, size }, { id: item.materials!.border.textureAssetId!, ratio }, width);
  return { size: next.size, materials: next.materials };
}

// ---------- 3D models ----------

const MODEL_WORDS: Record<GlbProblem, TextKey> = { 'not-a-model': 'own.model.wrong', 'outside-files': 'own.model.parts', compressed: 'own.model.packed', 'too-heavy': 'own.model.heavy' };

export function modelProblem(buffer: ArrayBuffer): TextKey | null {
  const problem = checkGlb(buffer);
  return problem && MODEL_WORDS[problem];
}

const asText = (file: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => { resolve(reader.result as string); };
  reader.onerror = () => { reject(reader.error!); };
  reader.readAsDataURL(file);
});

/** A new piece for a model file, with the size that the file says. It has no place yet. */
export async function readModel(file: File): Promise<FurnitureItem> {
  checkWeight(file);
  const buffer = await file.arrayBuffer(), problem = modelProblem(buffer);
  if (problem) throw new Refused({ key: problem });
  const { measureModel } = await import('./late.ts');
  let size: Vec3;
  try { size = await measureModel(buffer); } catch { throw new Refused({ key: 'own.model.wrong' }); }
  const modelId = keepFile(await asText(new Blob([buffer], { type: 'model/gltf-binary' })));
  return { ...freshItem('own-model')!, size, name: file.name.replace(/\.glb$/i, '').slice(0, 80), modelId };
}
