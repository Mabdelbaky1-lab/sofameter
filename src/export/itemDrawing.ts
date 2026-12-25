// A small front view of a piece of furniture for the catalogue, made from the same bodies as the 3D piece.
// Flat things are drawn from above. Pure text, no 3D graphics needed.
import type { CatalogItem } from '../furniture/catalog.ts';
import { materialsById } from '../materials/library.ts';

export function itemDrawing(def: CatalogItem): string {
  const flat = def.size[1] < 0.05, [w, , d] = def.size, h = flat ? d : def.size[1], c = (v: number) => Math.round(v * 1000) / 10;
  // the front of things on a wall is at the full depth, of all others at half of it; lamps hang down from 0
  const front = def.stand === 'wall' ? d : d / 2, zero = def.stand === 'ceiling' ? 0 : h;
  const bodies = def.build(def.size).map(p => {
    const lying = Math.abs(Math.sin(p.turn?.[0] ?? 0)) > 0.7, high = lying ? p.d : p.h, deep = lying ? p.h : p.d;
    return flat ? { p, high: deep, near: p.y + high / 2, top: p.z + (def.stand === 'wall' ? 0 : d / 2) - deep / 2 } : { p, high, near: p.z + deep / 2, top: zero - p.y - high / 2 };
  }).sort((a, b) => a.near - b.near);
  const shapes = bodies.map(({ p, high, near, top }) => {
    const color = materialsById.get(p.mat)?.color ?? '#cccccc', box = `x="${c(p.x + w / 2 - p.w / 2)}" y="${c(top)}" width="${c(p.w)}" height="${c(high)}"`;
    // what stands further back is a little darker
    const dark = flat ? 0 : Math.max(0, Math.min(0.24, (front - near) * 0.28));
    const round = p.type === 'ball' || (flat && p.type === 'cyl') ? Math.min(p.w, high) / 2 : p.type === 'soft' ? Math.min(p.r ?? 0.05, p.w / 3, high / 3) : Math.min(0.006, p.w / 4);
    const turn = p.turn?.[2] ? ` transform="rotate(${Math.round((-p.turn[2] * 180) / Math.PI)} ${c(p.x + w / 2)} ${c(top + high / 2)})"` : '';
    const shape = `<rect ${box} rx="${c(round)}"${turn}`;
    return `${shape} fill="${color}" stroke="#000" stroke-opacity="0.16"/>${dark > 0.02 ? `${shape} fill-opacity="${dark.toFixed(2)}"/>` : ''}`;
  });
  const side = Math.max(w, h) * 1.12;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${c(w / 2 - side / 2)} ${c(h / 2 - side / 2)} ${c(side)} ${c(side)}" width="120" height="120">${shapes.join('')}</svg>`;
}
