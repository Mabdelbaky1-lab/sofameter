// All the light of the picture. While something moves one simple picture has to do: the sun with its shadow, one ray of the sky from
// straight above for the shadow below the furniture, and everything else from all sides without a shadow. At rest many pictures are
// added up (soft.ts): in each of them the sun stands at a slightly different place and the ray of the sky comes from somewhere else.
import * as THREE from 'three';
import type { Shades } from '../materials/shading.ts';
import { exposureOf } from './finish.ts';
import type { Light } from './look.ts';
import { FREE, halton, skyRay, type Reach } from './rays.ts';
import { towards } from './view.ts';

export class SceneLight {
  readonly group = new THREE.Group();
  /** The sun, by night the moon. */
  readonly sun = new THREE.DirectionalLight();
  /** The one ray of the sky that throws a shadow. */
  readonly sky = new THREE.DirectionalLight();
  lamps: THREE.PointLight[] = [];
  /** What throws no shadow in the light of the sky right now. While something moves only furniture does. */
  spared = { walls: true, slabs: true };

  /** How much more of the sky the mat sees than a floor between walls. The mat reads it as a uniform. */
  readonly open = { value: 1 };
  /** In one picture each floor is as bright as the walls around it allow. In a sum the rays see to that, and there the shadows get a
   *  grain. */
  readonly shades: Shades = { rooms: { value: 0 }, grain: { value: new THREE.Vector3() } };

  /** How bright a floor is that so much of the sky reaches, beside the average floor. */
  compare: (reach: number) => number = () => 1;

  private around = new THREE.LightProbe();
  private light: Light | null = null;
  /** A sum has moved the sun and the ray of the sky. */
  private moved = false;
  private inside = false;
  private reach = FREE;
  private ray = new THREE.Vector3(0, 1, 0);
  private center = new THREE.Vector3();
  private away = 30;
  private top = new THREE.Color();
  private low = new THREE.Color();
  private ground = new THREE.Color();
  /** The way to the sun, and two ways across it to move it on its small disc. */
  private axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    for (const light of [this.sun, this.sky]) {
      light.castShadow = true;
      Object.assign(light.shadow, { bias: -0.0004, normalBias: 0.012, autoUpdate: false, needsUpdate: true });
    }
    this.sun.shadow.radius = 2.2;
    this.group.add(this.sun, this.sun.target, this.sky, this.sky.target, this.around);
  }

  /** `inside`: seen by somebody in a room. There walls and ceilings stop the sun, and light comes back from all sides. `reach`: how much
   *  of the sky gets into the rooms of the picture. */
  set(light: Light, inside: boolean, reach: Reach): void {
    this.light = light; this.inside = inside; this.reach = reach;
    this.ray.copy(towards(light.from, light.throws));
    this.top.set(light.top); this.low.set(light.low); this.ground.set(light.ground);
    this.sun.color.set(light.sun); this.sun.intensity = light.power;
    const [to, right, up] = this.axes;
    to.copy(towards(light.from, Math.max(2, light.height)));
    right.set(0, 1, 0).cross(to).normalize(); up.copy(to).cross(right);
    this.scene.environmentIntensity = light.shine;
    this.renderer.toneMappingExposure = exposureOf(light.exposure, light.grade);
    this.simple();
  }

  /** What the shadows have to cover: a circle on the ground. */
  aim(x: number, z: number, radius: number): void {
    this.center.set(x, 0, z);
    this.away = radius + 20;
    for (const light of [this.sun, this.sky]) {
      const box = light.shadow.camera;
      Object.assign(box, { left: -radius, right: radius, top: radius, bottom: -radius, near: 0.5, far: 2 * radius + 40 });
      box.updateProjectionMatrix();
      light.target.position.copy(this.center);
      light.target.updateMatrixWorld();
    }
    this.simple();
  }

  shadows(size: number): void {
    for (const [light, part] of [[this.sun, 1], [this.sky, 0.5]] as const) {
      light.shadow.mapSize.setScalar(size * part);
      this.freeShadow(light);
    }
  }

  /** All shadows have to be drawn anew: something that throws one has changed. */
  stale(): void { this.sun.shadow.needsUpdate = this.sky.shadow.needsUpdate = true; }

  /** As many lamps as the picture may show at the same time. The programs for the surfaces depend on this number. */
  setLamps(count: number): void {
    this.lamps.forEach(l => { l.removeFromParent(); l.dispose(); });
    this.lamps = Array.from({ length: count }, () => new THREE.PointLight('#ffffff', 0, 0, 1.7));
    this.group.add(...this.lamps);
  }

  /** The light of one picture that has to do alone comes back after a sum. */
  settle(): void { if (this.moved) this.simple(); }

  private simple(): void {
    if (!this.light) return;
    this.moved = false;
    const { sky, bounce } = this.light, share = this.inside ? 0.13 : 0.24;
    // the colours that floors, ceilings and walls get from all rays of a sum, see sample()
    const high = this.top.clone().lerp(this.low, 0.33), deep = this.ground.clone().lerp(this.low, 0.33), flat = this.inside ? high.clone().lerp(deep, 0.5) : high.clone();
    flat.lerp(this.low, 0.36);
    this.stand(this.sun, this.axes[0]);
    this.sky.color.copy(this.low); this.sky.intensity = share * sky;
    this.stand(this.sky, this.ray);
    this.blur(0.06);
    this.spared = { walls: true, slabs: true };
    const from = (reach: number): THREE.Color => this.top.clone().multiplyScalar(bounce).add(high.clone().multiplyScalar(sky * reach)), above = from(this.reach.floor), ray = this.low.clone().multiplyScalar(share * sky * this.ray.y);
    const below = this.ground.clone().multiplyScalar(bounce).add(deep.multiplyScalar(this.reach.ceiling * sky));
    const side = this.top.clone().add(this.ground).multiplyScalar(bounce / 2).add(flat.multiplyScalar(this.reach.wall * sky));
    // two walls of a room never have the same grey
    const lean = this.low.clone().multiplyScalar(this.inside ? 0.165 * this.reach.wall * sky : 0);
    // what comes through the ray of the sky is taken off again here, so only its shadow is left
    this.surround(above.sub(ray), side, below, lean);
    this.compare = reach => from(reach).sub(ray).g / above.g;
    this.open.value = this.compare(FREE.floor); this.shades.rooms.value = this.inside ? 0 : 1; this.shades.grain.value.set(0, 0, 0);
    this.stale();
  }

  /** The light of picture number `index` (0, 1, 2 …) of a sum. */
  sample(index: number): void {
    if (!this.light) return;
    this.moved = true;
    const { size, sky, bounce } = this.light, [to, right, up] = this.axes, n = index + 1;
    const out = Math.sqrt(halton(n, 5)) * size, turn = halton(n, 7) * Math.PI * 2;
    this.stand(this.sun, to.clone().addScaledVector(right, Math.cos(turn) * out).addScaledVector(up, Math.sin(turn) * out).normalize());
    const { way, strength, spares } = skyRay(index, this.inside), y = way[1];
    this.stand(this.sky, new THREE.Vector3(...way));
    // every ray leaves the outline of the furniture on the walls. Blurred this much, all of them melt into one soft shade
    this.blur(this.inside ? 0.25 : 0.06);
    this.sky.color.copy(this.low).lerp(y > 0 ? this.top : this.ground, Math.abs(y));
    this.sky.intensity = sky * strength;
    this.spared = { walls: spares, slabs: this.inside };
    this.open.value = 1; this.shades.rooms.value = 0; this.shades.grain.value.set(0.5, halton(n, 2) * 64, halton(n, 3) * 64);
    const above = this.top.clone().multiplyScalar(bounce), below = this.ground.clone().multiplyScalar(bounce);
    this.surround(above, above.clone().add(below).multiplyScalar(0.5), below, new THREE.Color(0, 0, 0));
    this.stale();
  }

  /** Leaves a body out of the shadow of the sky while `spared` says so. three.js can only ask for shadows of a body
   *  in general, not for each light, so the body is empty for a moment. */
  spare(body: THREE.Mesh, kind: keyof SceneLight['spared']): void {
    body.onBeforeShadow = (_renderer, _body, _camera, from, geometry, paint) => {
      // with both sides no light gets through the seam between two walls
      paint.side = THREE.DoubleSide;
      if (from === this.sky.shadow.camera && this.spared[kind]) geometry.setDrawRange(0, 0);
    };
    body.onAfterShadow = (_renderer, _body, _camera, _from, geometry) => geometry.setDrawRange(0, Infinity);
  }

  dispose(): void { for (const light of [this.sun, this.sky]) this.freeShadow(light); }

  private stand(light: THREE.DirectionalLight, to: THREE.Vector3): void {
    light.position.copy(this.center).addScaledVector(to, this.away);
    light.updateMatrixWorld();
  }

  /** Metres on both sides of the edge of a shadow of the sky. A point is measured so far away from its own face, or the face would
   *  throw a shadow on itself. */
  private blur(metres: number): void {
    const { shadow } = this.sky;
    shadow.radius = (metres * shadow.mapSize.x) / (shadow.camera.right - shadow.camera.left);
    shadow.normalBias = this.moved ? metres : 0.012;
  }

  private freeShadow({ shadow }: THREE.DirectionalLight): void {
    shadow.map?.dispose(); shadow.map = null; shadow.needsUpdate = true;
  }

  /** Light on faces that look up, to the side and down, with a change in between that has no edge. `lean`: a little more of it on the
   *  faces to the south. These are the nine numbers of a light probe for exactly this light. */
  private surround(above: THREE.Color, side: THREE.Color, below: THREE.Color, lean: THREE.Color): void {
    const numbers = this.around.sh.coefficients.map(() => [0, 0, 0]);
    (['r', 'g', 'b'] as const).forEach((c, i) => {
      const slope = (above[c] - below[c]) / 2, bend = side[c] - (above[c] + below[c]) / 2;
      numbers[0]![i] = (side[c] - bend / 3) / 0.886227;
      numbers[1]![i] = slope / 1.023328;
      numbers[2]![i] = (0.908 * lean[c]) / 1.023328;
      numbers[3]![i] = (0.419 * lean[c]) / 1.023328;
      numbers[6]![i] = bend / 2 / 0.743125;
      numbers[8]![i] = bend / 2 / 0.429043;
    });
    numbers.forEach((n, i) => this.around.sh.coefficients[i]!.fromArray(n));
  }
}
