// Builds the 3D body of a piece of furniture. All bodies of one part and one material become a single mesh, so a
// furnished home needs a few hundred draw calls instead of thousands. Pieces of the same size share their geometry.
import * as THREE from 'three';
import { bodies } from '../geometry/bodies.ts';
import type { FurnitureItem } from '../design/types.ts';
import type { MaterialStore } from '../materials/build.ts';
import { catalogById, type CatalogItem, type Prim } from './catalog.ts';

/** What a mouse click finds on a mesh of furniture. */
export interface FurnitureMeta { kind: 'furniture'; id: string; part: string }

interface Part { part: string; mat: string; glow?: string; geometry: THREE.BufferGeometry }
interface Shape { parts: Part[]; users: number }

const shapes = new Map<string, Shape>();
const shapeKey = (item: Pick<FurnitureItem, 'catalogId' | 'size'>): string => `${item.catalogId}|${item.size.join('|')}`;

function takeShape(def: CatalogItem, item: FurnitureItem): Shape {
  const key = shapeKey(item);
  let shape = shapes.get(key);
  if (!shape) {
    const groups = new Map<string, Prim[]>();
    for (const p of def.build(item.size)) { const k = `${p.part}|${p.mat}|${p.glow ?? ''}`; groups.set(k, [...(groups.get(k) ?? []), p]); }
    shape = {
      users: 0,
      parts: [...groups.values()].map(list => ({ part: list[0].part, mat: list[0].mat, glow: list[0].glow, geometry: bodies(list) })),
    };
    shapes.set(key, shape);
  }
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
  dispose: () => void;
}

export function buildFurniture(item: FurnitureItem, materials: MaterialStore, lit = false): BuiltFurniture {
  const def = catalogById.get(item.catalogId) ?? catalogById.get('own-model')!;
  const shape = takeShape(def, item), group = new THREE.Group(), keys: string[] = [];
  const meshes = shape.parts.map(p => {
    const { key, material } = materials.get(item.materials?.[p.part], p.mat, lit && p.glow ? { glow: p.glow } : {});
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
    group, item, def, meshes, materials: keys, lit,
    dispose: () => {
      group.removeFromParent();
      if (gone || --shape.users > 0) { gone = true; return; }
      gone = true;
      shape.parts.forEach(p => p.geometry.dispose());
      shapes.delete(shapeKey(item));
    },
  };
}

export function place(group: THREE.Object3D, item: Pick<FurnitureItem, 'position' | 'rotationY'>): void {
  group.position.set(...item.position);
  group.rotation.y = THREE.MathUtils.degToRad(item.rotationY);
}

/** The colour of a lamp from its colour temperature in kelvin (Tanner Helland's approximation). */
export function lampColor(kelvin: number): THREE.Color {
  const t = Math.max(1000, Math.min(12000, kelvin)) / 100;
  const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  const part = (v: number) => Math.max(0, Math.min(255, v)) / 255;
  return new THREE.Color(part(r), part(g), part(b));
}
