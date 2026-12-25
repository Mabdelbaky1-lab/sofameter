// A small picture of the other way of looking, in a corner of the large one: the home in 3D while somebody draws, the drawing while
// somebody looks at 3D. It is drawn when the home changes and then kept, so that turning and moving the large picture stays as fast
// as without it.
import * as THREE from 'three';
import type { SceneLight } from './light.ts';
import { Sheet, pass } from './sheet.ts';
import { Soft, type Eye } from './soft.ts';
import type { Size } from './view.ts';

export interface Place { left: number; top: number; width: number; height: number }

/** While somebody pulls at a wall it is drawn anew after so many milliseconds. */
const EVERY = 150;

export class Second {
  /** Where it lies: pixels of the page, from the upper left corner of the large picture. Null: nowhere. */
  place: Place | null = null;
  /** old: the home has changed since it was drawn. quick: it is right, with the simple light. soft: it is finished. */
  state: 'old' | 'quick' | 'soft' = 'old';
  /** The camera of the present picture. */
  eye: Eye | null = null;
  readonly soft: Soft;

  private kept = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private sheet: Sheet;
  private copying = pass('gl_FragColor = texture2D( picture, at );', { blending: THREE.NoBlending });
  private drawn = -Infinity;

  /** `around` sets the home up for this picture, lets it be drawn and puts everything back. */
  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, lights: SceneLight, private around: (draw: () => void) => void) {
    this.soft = new Soft(renderer, scene, lights, around);
    this.sheet = new Sheet(renderer);
  }

  /** Is it time to draw it anew? `atOnce`: something is growing in it. */
  isDue(now: number, atOnce: boolean): boolean { return !!this.place && this.state === 'old' && (atOnce || now - this.drawn >= EVERY); }

  /** A picture with the simple light. It is drawn on the screen itself, because every other place would need programs of its own, and
   *  then copied. The large picture has to be drawn after it. */
  quick(eye: Eye, { width, height }: Size): void {
    const { renderer, place, kept } = this;
    if (!place) return;
    const ratio = renderer.getPixelRatio();
    this.soft.drop();
    this.eye = eye;
    renderer.setViewport(0, 0, place.width, place.height); renderer.setScissor(0, 0, place.width, place.height); renderer.setScissorTest(true);
    this.around(() => renderer.render(this.scene, eye));
    renderer.setScissorTest(false); renderer.setScissor(0, 0, width, height); renderer.setViewport(0, 0, width, height);
    kept.setSize(Math.floor(place.width * ratio), Math.floor(place.height * ratio));
    renderer.initRenderTarget(kept);
    renderer.copyFramebufferToTexture(kept.texture);
    this.state = 'quick'; this.drawn = performance.now();
  }

  /** Begins to add up the soft light. */
  start(): void { this.soft.start(this.eye!, this.kept.width, this.kept.height); }

  /** One step of it. `drawn`: there is a better picture to lay. */
  step(): { drawn: boolean; done: boolean } {
    const step = this.soft.step(this.kept);
    if (step.done) this.state = 'soft';
    return step;
  }

  /** Lays it over the large picture. This is needed after every large picture: the screen keeps nothing. */
  lay({ width, height }: Size): void {
    const { renderer, place } = this;
    if (!place || !this.eye) return;
    this.copying.uniforms.picture!.value = this.kept.texture;
    renderer.setViewport(place.left, height - place.top - place.height, place.width, place.height);
    this.sheet.lay(this.copying, null);
    renderer.setViewport(0, 0, width, height);
  }

  /** Gives back what it takes from the graphics card. It can be drawn again later. */
  free(): void { this.soft.dispose(); this.kept.dispose(); this.copying.dispose(); this.sheet.dispose(); this.eye = null; this.state = 'old'; this.drawn = -Infinity; }
}
