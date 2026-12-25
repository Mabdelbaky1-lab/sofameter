// The soft light at rest: many simple pictures of the same view are added up. In each of them the sun, the ray of the sky and the
// edges of the pixels lie at a slightly different place, so shadows and edges become soft. A graphics card needs nothing special for
// that, and it can stop after every picture.
import * as THREE from 'three';
import { materialsOf } from '../materials/build.ts';
import './finish.ts';
import type { SceneLight } from './light.ts';
import { FULL, halton } from './rays.ts';
import { Sheet, pass } from './sheet.ts';

/** Pictures in the sum of a device that needs longer. */
const SHORT = 32;
/** With so many pictures the sum is good enough to be shown for the first time and for the second time. */
const SHOWN = [8, 24];
/** Milliseconds for one step, so that the page can answer in between. */
const STEP = 8;
/** Slower than this for one picture, in milliseconds: the soft light is not worth the wait. */
const TOO_SLOW = 125;

export type Eye = THREE.PerspectiveCamera | THREE.OrthographicCamera;

export class Soft {
  /** Pictures in the present sum. */
  count = 0;

  /** One picture, and the sum. Never more than these two. */
  private one: THREE.WebGLRenderTarget | null = null;
  private sum: THREE.WebGLRenderTarget | null = null;
  private eye: Eye | null = null;
  private straight = new THREE.Matrix4();
  private sheet: Sheet;
  /** The sum keeps only eleven bits of each number. The same small error in every picture would grow into rings on an evenly lit wall; a
   *  grain as fine as the last bit turns it into noise that nobody sees. */
  private adding = pass(`gl_FragColor = texture2D( picture, at );
	vec3 lastBit = exp2( floor( log2( max( gl_FragColor.rgb * count, 0.0001 ) ) ) - 10.0 );
	gl_FragColor.rgb += ( rand( gl_FragCoord.xy + count * vec2( 17.0, 59.0 ) ) - 0.5 ) * lastBit;`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  /** The grain at the end hides the steps between two shades of a colour. */
  private showing = pass(`vec4 mean = texture2D( picture, at ) / count;
	vec3 color = mean.a > 0.0 ? mean.rgb / mean.a : vec3( 0.0 );
	gl_FragColor = vec4( dithering( sRGBTransferOETF( vec4( CustomToneMapping( color ), 1.0 ) ).rgb ) * mean.a, mean.a );`, { blending: THREE.NoBlending, dithering: true });

  private goal = FULL;
  private batch = 2;
  private began = 0;
  /** What the graphics card has not finished yet: since when, and how many pictures. */
  private sent: { mark: WebGLSync; at: number; pictures: number } | null = null;
  private failures = 0;
  /** Materials whose programs for a sum the graphics card does not know yet, each with a thing that shows it. */
  private untold = new Map<THREE.Material, THREE.Object3D>();

  /** `around` puts everything in its place for these pictures, lets them be drawn and puts it back. */
  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private lights: SceneLight, private around: (draw: () => void) => void = draw => draw()) {
    this.sheet = new Sheet(renderer);
  }

  /** Can this graphics card add up pictures? */
  get possible(): boolean { const { extensions } = this.renderer; return extensions.has('EXT_color_buffer_float') || extensions.has('EXT_color_buffer_half_float'); }
  /** And fast enough? If not, the picture on the screen keeps the simple light. */
  get able(): boolean { return this.failures < 2 && this.possible; }

  /** Another size or quality may be fast enough. */
  tryAgain(): void { this.failures = 0; }

  /** Begins a new sum: what `eye` sees, in a picture of this size. */
  start(eye: Eye, width: number, height: number): void {
    this.drop();
    this.targets(width, height);
    this.around(() => this.scene.traverseVisible(thing => { for (const m of materialsOf(thing)) if (!this.untold.has(m)) this.untold.set(m, thing); }));
    this.eye = eye.clone();
    this.eye.updateProjectionMatrix();
    this.straight.copy(this.eye.projectionMatrix);
    this.goal = FULL; this.batch = 2; this.began = performance.now();
  }

  /** The programs for these pictures are not the same ones as for the screen. The graphics card gets them bit by bit, so that the page can
   *  answer in between. True when all of them are ready. */
  private translate(milliseconds: number): boolean {
    const { renderer, untold } = this, end = performance.now() + milliseconds;
    renderer.setRenderTarget(this.one);
    for (const [material, thing] of untold) { renderer.compile(thing, this.eye!, this.scene); untold.delete(material); if (performance.now() > end) break; }
    renderer.setRenderTarget(null);
    return !untold.size && ((renderer.info.programs ?? []) as unknown as { isReady(): boolean }[]).every(p => p.isReady());
  }

  /** The view has changed: the sum does not fit any more. */
  drop(): void { this.forget(); this.count = 0; this.untold.clear(); }

  /** Adds pictures until there are `goal` of them or the time is over. */
  add(goal: number, milliseconds = Infinity): void {
    const { eye, renderer, one, sum } = this, end = performance.now() + milliseconds;
    if (!eye || !one || !sum) return;
    this.around(() => {
      do {
        const n = this.count + 1, e = eye.projectionMatrix.copy(this.straight).elements, at = eye instanceof THREE.PerspectiveCamera ? 8 : 12;
        e[at]! += (2 * halton(n, 2) - 1) / one.width; e[at + 1]! += (2 * halton(n, 3) - 1) / one.height;
        this.lights.sample(this.count);
        renderer.setRenderTarget(one);
        renderer.render(this.scene, eye);
        this.adding.uniforms.picture!.value = one.texture; this.adding.uniforms.count!.value = n;
        // the first picture takes the place of the old sum
        this.adding.blending = n === 1 ? THREE.NoBlending : THREE.CustomBlending;
        this.sheet.lay(this.adding, sum);
        this.count = n;
      } while (this.count < goal && performance.now() < end);
    });
    renderer.setRenderTarget(null);
  }

  /** Puts the sum on the screen or into a picture that can be read. */
  show(into: THREE.WebGLRenderTarget | null = null): void {
    if (!this.sum || !this.count) return;
    this.showing.uniforms.picture!.value = this.sum.texture; this.showing.uniforms.count!.value = this.count;
    into?.setSize(this.sum.width, this.sum.height);
    this.sheet.lay(this.showing, into);
    this.renderer.setRenderTarget(null);
  }

  /** One step, once per refresh of the screen. `drawn`: the screen, or `into`, shows a new picture. `done`: nothing is left to do. */
  step(into: THREE.WebGLRenderTarget | null = null): { drawn: boolean; done: boolean } {
    const wait = { drawn: false, done: false };
    if (!this.count && !this.translate(STEP)) return wait;
    if (this.sent) {
      // never more than one step ahead of the graphics card: so a touch waits for one step at most
      if (!this.arrived()) return wait;
      const took = performance.now() - this.sent.at, each = took / this.sent.pictures;
      this.forget();
      if (this.count <= 4 && each > TOO_SLOW) { this.failures++; return { drawn: false, done: true }; }
      this.batch = took < 25 ? Math.min(16, this.batch * 2) : took > 50 ? Math.max(1, this.batch >> 1) : this.batch;
      if (this.count >= SHOWN[0]! && ((performance.now() - this.began) / this.count) * FULL > 1600) this.goal = Math.max(SHORT, this.count);
    }
    if (this.count < this.goal) {
      const before = this.count, next = [...SHOWN, this.goal].find(n => n > before)!, at = performance.now();
      this.add(Math.min(next, before + this.batch), STEP);
      this.sent = { mark: this.mark(), at, pictures: this.count - before };
      if (this.count < next) return wait;
    }
    const done = this.count >= this.goal;
    if (done) { this.failures = 0; this.forget(); }
    this.show(into);
    return { drawn: true, done };
  }

  /** A whole sum for a picture of its own, as a data address. The page can answer in between. */
  async picture(eye: Eye, width: number, height: number, type: string, quality: number): Promise<string> {
    const { renderer } = this, lost = (): boolean => renderer.getContext().isContextLost(), until = async (so: () => boolean): Promise<void> => { while (!lost() && !so()) await new Promise(next => setTimeout(next, 4)); };
    this.start(eye, width, height);
    await until(() => this.translate(STEP));
    for (const goal = this.able ? FULL : SHORT; this.count < goal && !lost();) {
      this.add(goal, 3 * STEP);
      this.sent = { mark: this.mark(), at: 0, pictures: 0 };
      await until(() => this.arrived());
      this.forget();
    }
    const into = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false }), bytes = new Uint8Array(4 * width * height), canvas = Object.assign(document.createElement('canvas'), { width, height }), paper = canvas.getContext('2d')!, image = paper.createImageData(width, height);
    this.show(into);
    await renderer.readRenderTargetPixelsAsync(into, 0, 0, width, height, bytes);
    into.dispose();
    // the graphics card begins with the lowest line, and its colours are already multiplied by how much they cover
    for (let y = 0; y < height; y++) image.data.set(bytes.subarray((height - 1 - y) * 4 * width, (height - y) * 4 * width), y * 4 * width);
    for (let i = 3; i < image.data.length; i += 4) { const cover = image.data[i]! / 255; if (cover && cover < 1) for (let k = 1; k < 4; k++) image.data[i - k]! /= cover; }
    paper.putImageData(image, 0, 0);
    return canvas.toDataURL(type, quality);
  }

  /** Forgets the sum and gives its memory back. */
  free(): void {
    this.drop();
    this.one?.dispose(); this.sum?.dispose();
    this.one = this.sum = null; this.eye = null;
  }

  dispose(): void { this.free(); this.adding.dispose(); this.showing.dispose(); this.sheet.dispose(); }

  private get gl(): WebGL2RenderingContext { return this.renderer.getContext() as WebGL2RenderingContext; }
  private mark(): WebGLSync { const mark = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!; this.gl.flush(); return mark; }
  private arrived(): boolean { return !!this.sent && this.gl.getSyncParameter(this.sent.mark, this.gl.SYNC_STATUS) === this.gl.SIGNALED; }
  private forget(): void { if (this.sent) this.gl.deleteSync(this.sent.mark); this.sent = null; }

  private targets(width: number, height: number): { one: THREE.WebGLRenderTarget; sum: THREE.WebGLRenderTarget } {
    const options = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.one ??= new THREE.WebGLRenderTarget(width, height, options);
    this.sum ??= new THREE.WebGLRenderTarget(width, height, { ...options, depthBuffer: false });
    this.one.setSize(width, height); this.sum.setSize(width, height);
    return { one: this.one, sum: this.sum };
  }
}
