// Files that leave the page: only ever by a click, and only to the person's own disk.
import type { Studio } from '../scene/studio.ts';

export function download(name: string, content: Blob | string, type = 'application/octet-stream'): void {
  const url = URL.createObjectURL(typeof content === 'string' ? new Blob([content], { type }) : content), link = document.createElement('a');
  link.href = url; link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** A name that every system accepts. Letters of all languages stay. */
export const fileName = (title: string, ending: string): string => `${title.normalize('NFC').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'home'}.${ending}`;

/** Draws an SVG text into a PNG with this many pixels on its longer side. */
export async function toPng(svg: string, longer = 2400): Promise<Blob> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('The drawing cannot be turned into a picture.')); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; });
  const scale = longer / Math.max(image.width, image.height), canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('The picture is too large.'))), 'image/png'));
}

/** The furnished home as a 3D model (GLB) for other programs. The exporter is fetched when it is needed. */
export async function toModel(studio: Studio): Promise<Blob> {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const data = await studio.contents(things => new GLTFExporter().parseAsync(things, { binary: true, onlyVisible: true }));
  return new Blob([data as ArrayBuffer], { type: 'model/gltf-binary' });
}
