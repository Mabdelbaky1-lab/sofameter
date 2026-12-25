// The small picture of a piece for the list, taken by tools/stills.mjs. The page itself only shows the finished pictures, so nothing
// of this file gets into it.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MaterialStore } from '../materials/build.ts';
import { SceneLight } from '../scene/light.ts';
import { CUT_TOP, LIGHT, type Light } from '../scene/look.ts';
import { FREE } from '../scene/rays.ts';
import { Soft } from '../scene/soft.ts';
import { modelEye, type Insets, type Size } from '../scene/view.ts';
import { buildFurniture } from './build.ts';
import { catalogById } from './catalog.ts';

/** Three times as large as in the list, so that it is sharp on every screen. */
const SIZE: Size = { width: 408, height: 276 };
const AIR: Insets = { left: 36, top: 18, right: 36, bottom: 24 };
const LOOK = { azimuth: 30, elevation: 24 }, LENS = 22;
const DAYLIGHT: Light = { ...LIGHT.day.model, from: -35, height: 52, power: 2.5, sky: 2.3, exposure: 1.02 };
/** A lamp for the ceiling hangs so high above the ground, in metres. */
const HANGING = 1.8;

/** Paints nothing. What wears it throws its shadow all the same, with both sides, so that the shadow begins right at the piece. */
const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide });
/** How dark the shadow is at most, 0 to 1. The faintest part of it is left out and it ends softly before the edge of the picture, or
 *  the edge could be seen. */
const DARK = 0.32, FAINT = 0.05, EDGE = 32;

/** Takes the pictures of these pieces, one after the other, as PNG on a transparent ground. */
export async function portraits(ids: readonly string[], taken: (id: string, picture: string) => void): Promise<void> {
  const renderer = new THREE.WebGLRenderer({ antialias: true }), scene = new THREE.Scene(), lights = new SceneLight(scene, renderer), soft = new Soft(renderer, scene, lights);
  renderer.setClearAlpha(0);
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.shadowMap.enabled = true;
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: CUT_TOP, opacity: DARK }));
  ground.position.y = -0.001; ground.receiveShadow = true;
  scene.add(lights.group, ground);
  lights.shadows(2048); lights.setLamps(0); lights.set(DAYLIGHT, false, FREE);
  const materials = new MaterialStore(() => undefined, () => {}, lights.shades);
  for (const id of ids) {
    const { size, stand } = catalogById.get(id)!, piece = buildFurniture({ id, catalogId: id, position: [0, stand === 'ceiling' ? HANGING + size[1] : 0, 0], rotationY: 0, size }, materials);
    while (materials.work(1000));
    scene.add(piece.group); piece.group.updateMatrixWorld(true);
    const { min, max } = new THREE.Box3().setFromObject(piece.group), corners = [min.x, max.x].flatMap(x => [min.y, max.y].flatMap(y => [min.z, max.z].map(z => new THREE.Vector3(x, y, z))));
    lights.aim(0, 0, Math.max(1.2, 2 * max.length()));
    const eye = modelEye(corners, LOOK, SIZE, AIR, LENS), take = (): Promise<string> => soft.picture(eye, SIZE.width, SIZE.height, 'image/png', 1), paints = piece.meshes.map(m => m.material);
    ground.visible = false; const alone = await take();
    ground.visible = true; piece.meshes.forEach(m => { m.material = UNSEEN; }); const shadow = await take();
    piece.meshes.forEach((m, i) => { m.material = paints[i]; });
    taken(id, await onShadow(alone, shadow));
    piece.dispose();
  }
  soft.dispose(); renderer.dispose();
}

/** Lays a piece on its shadow. A fine grain and more than a few steps between clear and full would make the file larger than the
 *  piece itself does, and nobody sees them in a picture of this size. */
async function onShadow(piece: string, shadow: string): Promise<string> {
  const { width, height } = SIZE, canvas = Object.assign(document.createElement('canvas'), SIZE), paper = canvas.getContext('2d', { willReadFrequently: true })!;
  const image = async (address: string): Promise<HTMLImageElement> => { const i = new Image(); i.src = address; await i.decode(); return i; };
  /** Changes how much each point covers, 0 to 1. */
  const cover = (change: (share: number, x: number, y: number) => number): void => {
    const pixels = paper.getImageData(0, 0, width, height);
    for (let i = 0; i < width * height; i++) pixels.data[4 * i + 3] = 255 * change(pixels.data[4 * i + 3] / 255, i % width, Math.floor(i / width));
    paper.putImageData(pixels, 0, 0);
  };
  paper.filter = 'blur(2px)'; paper.drawImage(await image(shadow), 0, 0); paper.filter = 'none';
  cover((share, x, y) => (Math.max(0, share - FAINT) * DARK * Math.min(1, Math.min(x, y, width - 1 - x, height - 1 - y) / EDGE)) / (DARK - FAINT));
  paper.drawImage(await image(piece), 0, 0);
  cover(share => { const steps = share > DARK ? 15 : 85; return Math.round(share * steps) / steps; });
  return canvas.toDataURL();
}
