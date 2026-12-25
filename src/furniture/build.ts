// Builds the 3D body of a piece of furniture: its soft shape if it has one, else the simple bodies of the catalogue. All bodies
// of one part and one material become a single mesh, so a furnished home needs a few hundred draw calls instead of thousands.
// Pieces of the same size share their geometry.
import * as THREE from 'three';
import { bodies } from '../geometry/bodies.ts';
import type { FurnitureItem } from '../design/types.ts';
import type { MaterialStore } from '../materials/build.ts';
import { catalogById, type CatalogItem, type Prim } from './catalog.ts';
import { OWN_PICTURE, softShape, type ShapePart } from './shapes.ts';

/** What a mouse click finds on a mesh of furniture. */
export interface FurnitureMeta { kind: 'furniture'; id: string; part: string }

type Part = Omit<ShapePart, 'glow' | 'above'> & { glow?: string };
interface Shape { parts: Part[]; users: number }

const shapes = new Map<string, Shape>();
/** Two pictures on one wall do not show the same: the two motifs take turns, in the order in which the home names its pictures. This order
 *  is the same in every file and link, so a home looks the same every time it is opened. Somebody's own picture has the frame for itself. */
export function motifOf({ id, catalogId, materials }: Pick<FurnitureItem, 'id' | 'catalogId' | 'materials'>, furniture: readonly FurnitureItem[]): number {
  if (catalogId !== 'art-frame') return 0;
  if (materials?.border?.textureAssetId) return OWN_PICTURE;
  const frames = furniture.filter(f => f.catalogId === catalogId), place = frames.findIndex(f => f.id === id);
  return (place < 0 ? frames.length : place) % 2;
}
const shapeKey = (item: FurnitureItem, motif: number): string => [item.catalogId, ...item.size, motif].join('|');

function buildParts(def: CatalogItem, item: FurnitureItem, motif: number): Part[] {
  const plain = def.build(item.size), soft = softShape(def.id, item.size, motif), light = plain.find(p => p.glow)?.glow;
  if (soft) return soft.map(({ glow, above: _, ...part }) => ({ ...part, ...(glow ? { glow: light } : {}) }));
  const groups = new Map<string, Prim[]>();
  for (const p of plain) { const k = `${p.part}|${p.mat}|${p.glow ?? ''}`; groups.set(k, [...(groups.get(k) ?? []), p]); }
  return [...groups.values()].map(list => ({ part: list[0].part, mat: list[0].mat, glow: list[0].glow, geometry: bodies(list) }));
}

function takeShape(def: CatalogItem, item: FurnitureItem, motif: number): Shape {
  const key = shapeKey(item, motif), shape = shapes.get(key) ?? { parts: buildParts(def, item, motif), users: 0 };
  shapes.set(key, shape);
  shape.users++;
  return shape;
}

export interface BuiltFurniture {
  group: THREE.Group;
  item: FurnitureItem;
  def: CatalogItem;
  meshes: THREE.Mesh[];
  /** Keys of the materials in use, for MaterialStore.sweep(). */
  materials: string[];
  /** Is it a lamp that is switched on? */
  lit: boolean;
  /** Which of the two motifs a picture shows. */
  motif: number;
  dispose: () => void;
}

export function buildFurniture(item: FurnitureItem, materials: MaterialStore, { lit = false, motif = 0 } = {}): BuiltFurniture {
  const def = catalogById.get(item.catalogId) ?? catalogById.get('own-model')!;
  const shape = takeShape(def, item, motif), group = new THREE.Group(), keys: string[] = [];
  const meshes = shape.parts.map(p => {
    const paint = (p.own ? undefined : item.materials?.[p.part]) ?? (p.color ? { materialId: p.mat, color: p.color } : undefined);
    const { key, material } = materials.get(paint, p.mat, { slab: true, ...(lit && p.glow ? { glow: { color: p.glow, strength: def.light?.glow ?? 2.3 } } : {}) });
    keys.push(key);
    const mesh = new THREE.Mesh(p.geometry, material);
    mesh.castShadow = !material.transparent && !(lit && p.glow); mesh.receiveShadow = true;
    mesh.userData = { kind: 'furniture', id: item.id, part: p.part } satisfies FurnitureMeta;
    group.add(mesh);
    return mesh;
  });
  place(group, item);
  let gone = false;
  return {
    group, item, def, meshes, materials: keys, lit, motif,
    dispose: () => {
      group.removeFromParent();
      if (gone || --shape.users > 0) { gone = true; return; }
      gone = true;
      shape.parts.forEach(p => p.geometry.dispose());
      shapes.delete(shapeKey(item, motif));
    },
  };
}

export function place(group: THREE.Object3D, item: Pick<FurnitureItem, 'position' | 'rotationY'>): void {
  group.position.set(...item.position);
  group.rotation.y = THREE.MathUtils.degToRad(item.rotationY);
}
