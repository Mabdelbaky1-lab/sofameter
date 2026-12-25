// Turns a surface assignment into a three.js material. Equal assignments share one material. A new material shows
// its plain colour at once; its pattern is drawn a moment later, one per picture, so the page never stands still.
import * as THREE from 'three';
import type { SurfaceAssignment } from '../design/types.ts';
import { materialsById, type MaterialDef } from './library.ts';
import { shade, type Shades } from './shading.ts';
import { makeTextures, thumbnail, type TexResult } from './textures.ts';

/** A part of a lamp that is switched on. `strength`: 1 is as bright as white paper in the sun. */
export interface Glow { color: string; strength: number }

export interface Resolved {
  def: MaterialDef; color: string; roughness: number; metalness: number; normalIntensity: number; opacity: number;
  scale: number; slab: boolean; rotation: number; groutWidth: number; groutColor: string; pattern: MaterialDef['pattern'];
  picture: string | null; pictureWidth: number;
}

/** All values of a surface: what the person changed, and the library's values for the rest. `slab`: on a table or a worktop,
 *  where stone is one piece without joints. */
export function resolve(a: SurfaceAssignment | undefined, usual: string, slab = false): Resolved {
  const def = materialsById.get(a?.materialId ?? usual) ?? materialsById.get(usual) ?? materialsById.get('paint-white')!, slabs = slab && STONE.has(def.generator);
  return {
    def, color: a?.color ?? def.color, roughness: a?.roughness ?? def.roughness, metalness: a?.metalness ?? def.metalness,
    normalIntensity: a?.normalIntensity ?? def.normalIntensity ?? 0.5, opacity: a?.opacity ?? def.opacity ?? 1,
    scale: a?.scale ?? (slabs ? 1.4 : def.scale), slab: slabs, rotation: a?.rotation ?? 0,
    groutWidth: a?.groutWidth ?? (slabs ? 0 : def.groutWidth ?? 0.003), groutColor: a?.groutColor ?? def.groutColor ?? '#b0aca3',
    pattern: a?.pattern ?? (slabs ? 'grid' : def.pattern), picture: a?.textureAssetId ?? null, pictureWidth: a?.textureSize ?? 1,
  };
}

/** One colour over a grey pattern: the colour can change without drawing the pattern again. */
const TINTED = new Set(['plaster', 'carpet', 'fabric', 'metal', 'concrete']);
const STONE = new Set(['marble', 'terrazzo', 'stone']);
const RELIEF = new Set(['plaster', 'planks', 'herringbone', 'tiles', 'marble', 'terrazzo', 'stone', 'concrete', 'carpet']);

const pixel = (r: number, g: number, b: number): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
};

/** What a thing in the scene is made of: nothing, one material or several. */
export const materialsOf = (thing: THREE.Object3D): THREE.Material[] => [(thing as Partial<THREE.Mesh>).material ?? []].flat();

interface Entry { material: THREE.MeshStandardMaterial; textures: THREE.Texture[] }

export class MaterialStore {
  private entries = new Map<string, Entry>();
  private queue: (() => void)[] = [];
  private white = pixel(255, 255, 255);
  private level = pixel(128, 128, 255);

  /** `picture` gives the data URL of a person's own picture. `shades`: see SceneLight. */
  constructor(private picture: (id: string) => string | undefined, private changed: () => void, private shades: Shades) {}

  get(a: SurfaceAssignment | undefined, usual: string, look: { glow?: Glow; slab?: boolean } = {}): { key: string; material: THREE.MeshStandardMaterial } {
    const key = JSON.stringify([usual, a ?? 0, look.glow ?? 0, look.slab ?? 0]);
    let entry = this.entries.get(key);
    if (entry) { this.entries.delete(key); this.entries.set(key, entry); } // the newest stand last
    else { entry = this.build(resolve(a, usual, look.slab), look.glow); this.entries.set(key, entry); }
    return { key, material: entry.material };
  }

  /** Draws waiting patterns for at most `budget` milliseconds. True while there is more to do. */
  work(budget = 12): boolean {
    const end = performance.now() + budget;
    while (this.queue.length) { this.queue.shift()!(); if (performance.now() >= end) break; }
    return this.queue.length > 0;
  }
  get waiting(): number { return this.queue.length; }

  /** Frees materials that nothing uses any more. A few stay, for undo and for going back to a colour. */
  sweep(used: ReadonlySet<string>, keep = 24): void {
    const idle = [...this.entries.keys()].filter(k => !used.has(k));
    for (const key of idle.slice(0, Math.max(0, idle.length - keep))) {
      const e = this.entries.get(key)!;
      e.material.dispose(); e.textures.forEach(t => t.dispose());
      this.entries.delete(key);
    }
  }

  /** Those of the home, and those that wait for undo. */
  get all(): THREE.Material[] { return [...this.entries.values()].map(e => e.material); }

  dispose(): void { this.queue = []; this.sweep(new Set(), 0); this.white.dispose(); this.level.dispose(); }

  private build(r: Resolved, glow?: Glow): Entry {
    const entry = this.surface(r, glow);
    this.common(entry.material);
    return entry;
  }

  /** A material for something that is not a part of the home, but lies in the same light. Whoever asks for it throws it away. */
  lit(look: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial { return this.common(new THREE.MeshStandardMaterial(look)); }

  /** What all materials share, so that they also share their programs on the graphics card. One that lets nothing through does not blend:
   *  otherwise the same material would need another program as soon as it becomes pale. */
  private common(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    material.onBeforeCompile = this.shaded;
    if (!material.transparent) material.blending = THREE.NoBlending;
    return material;
  }

  private shaded = (shader: THREE.WebGLProgramParametersWithUniforms): void => shade(shader, this.shades);

  private surface(r: Resolved, glow?: Glow): Entry {
    const generator = r.def.generator, textures: THREE.Texture[] = [];
    if (generator === 'glass') {
      const material = new THREE.MeshStandardMaterial({ color: r.color, roughness: r.roughness, transparent: true, opacity: r.opacity, depthWrite: false });
      return { material, textures };
    }
    const material = new THREE.MeshStandardMaterial({ color: r.color, roughness: r.roughness, metalness: r.metalness });
    if (r.opacity < 1) { material.transparent = true; material.opacity = r.opacity; }
    if (r.def.thin) material.side = THREE.DoubleSide;
    if (glow) { material.emissive.set(glow.color); material.emissiveIntensity = glow.strength; }
    if (generator === 'flat') return { material, textures };

    // placeholders of one pixel: when the real pattern arrives, the graphics card needs no new program
    material.map = this.white;
    const relief = RELIEF.has(generator) && r.normalIntensity > 0;
    if (relief) { material.normalMap = this.level; material.normalScale.setScalar(r.normalIntensity); }
    const use = (t: THREE.Texture, { period, tall = period, centred }: Pick<TexResult, 'period' | 'tall' | 'centred'>): THREE.Texture => {
      const own = t.clone();
      own.repeat.set(1 / period, 1 / tall); if (centred) own.offset.setScalar(0.5);
      own.rotation = THREE.MathUtils.degToRad(r.rotation); own.needsUpdate = true;
      textures.push(own);
      return own;
    };
    if (generator === 'custom') {
      const url = r.picture ? this.picture(r.picture) : undefined;
      if (url) {
        const image = new Image();
        image.onload = () => {
          // a small file can hold a picture of a billion points
          if (image.width * image.height > 24e6) return;
          const t = new THREE.Texture(image);
          t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
          const width = Math.max(0.05, r.pictureWidth);
          material.map = use(t, { period: width });
          material.map.repeat.set(1 / width, image.width / Math.max(1, image.height) / width);
          this.changed();
        };
        image.src = url;
      }
      return { material, textures };
    }
    this.queue.push(() => {
      const tinted = TINTED.has(generator);
      const made = makeTextures({
        generator, color: tinted ? '#e6e6e6' : r.color, color2: tinted ? '#c4c4c4' : r.def.color2, scale: r.scale,
        plankLength: r.def.plankLength, groutWidth: r.groutWidth, groutColor: r.groutColor, pattern: r.pattern, size: r.slab ? 1024 : undefined,
      });
      material.map = use(made.map, made);
      // the grey pattern is a little darker than white; the colour makes up for it
      if (tinted) material.color.set(r.color).multiplyScalar(1.27); else material.color.set('#ffffff');
      if (relief && made.normal) material.normalMap = use(made.normal, made);
      this.changed();
    });
    return { material, textures };
  }
}

const thumbs = new Map<string, string>();
/** A small picture of a library material, as a data URL. Plain paints and glass are better shown as a colour. */
export function materialThumb(def: MaterialDef): string | null {
  if (def.generator === 'flat' || def.generator === 'glass' || def.generator === 'custom') return null;
  let url = thumbs.get(def.id);
  if (!url) {
    url = thumbnail({ generator: def.generator, color: def.color, color2: def.color2, scale: def.scale, plankLength: def.plankLength, groutWidth: def.groutWidth, groutColor: def.groutColor, pattern: def.pattern });
    thumbs.set(def.id, url);
  }
  return url;
}
