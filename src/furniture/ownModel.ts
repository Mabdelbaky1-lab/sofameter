// A person's own 3D models: loaded once, copied for every piece, stretched to the size of the piece.
import * as THREE from 'three';
import { bytesOf, checkGlb, type GlbProblem } from './glb.ts';

export class ModelError extends Error {
  constructor(public problem: GlbProblem) { super(problem); }
}

/** The loader is only fetched when a model is really used. */
async function parse(buffer: ArrayBuffer): Promise<THREE.Group> {
  const problem = checkGlb(buffer);
  if (problem) throw new ModelError(problem);
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const manager = new THREE.LoadingManager();
  // a second lock behind checkGlb: nothing but data inside the file is ever requested
  manager.setURLModifier(url => (/^(blob|data):/i.test(url) ? url : 'data:,'));
  let model: THREE.Group;
  try { model = (await new GLTFLoader(manager).parseAsync(buffer, '')).scene; } catch { throw new ModelError('not-a-model'); }
  // stand it on the floor, in the middle
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  if (box.isEmpty()) throw new ModelError('not-a-model');
  const size = box.getSize(new THREE.Vector3()), middle = box.getCenter(new THREE.Vector3());
  model.position.sub(new THREE.Vector3(middle.x, box.min.y, middle.z));
  const holder = new THREE.Group();
  holder.add(model);
  holder.userData.size = [size.x || 0.01, size.y || 0.01, size.z || 0.01];
  holder.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return holder;
}

const cache = new Map<string, Promise<THREE.Group>>();

/** The model for a stored file. The same file is only read once. */
export function loadModel(id: string, dataUrl: string): Promise<THREE.Group> {
  let model = cache.get(id);
  if (!model) {
    model = parse(bytesOf(dataUrl));
    cache.set(id, model);
    model.catch(() => cache.delete(id));
  }
  return model;
}

/** The size of a model file in metres, before it is placed. Throws a ModelError that says what is wrong. */
export async function measureModel(buffer: ArrayBuffer): Promise<[number, number, number]> {
  const size = (await parse(buffer)).userData.size as [number, number, number];
  // some programs write millimetres or centimetres; a chair of 800 metres is one of 800 millimetres
  const largest = Math.max(...size), unit = largest > 100 ? 1000 : largest > 12 ? 100 : 1;
  return size.map(v => Math.max(0.01, Math.round((v / unit) * 100) / 100)) as [number, number, number];
}

export function placeModel(model: THREE.Group, size: [number, number, number], data: object): THREE.Group {
  const copy = model.clone(true), own = model.userData.size as [number, number, number];
  copy.scale.set(size[0] / own[0], size[1] / own[1], size[2] / own[2]);
  copy.traverse(o => { if ((o as THREE.Mesh).isMesh) o.userData = data; });
  return copy;
}
