// What is behind the windows and above a courtyard while somebody walks: a soft change of colour without a horizon and without
// an end. It never pretends to show a real street.
import * as THREE from 'three';
import type { TimeOfDay } from '../design/types.ts';
import { SKY } from './look.ts';

export class Sky {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { above: { value: new THREE.Color() }, middle: { value: new THREE.Color() }, below: { value: new THREE.Color() } },
      vertexShader: /* glsl */ `
        varying vec3 vWay;
        void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vWay; uniform vec3 above; uniform vec3 middle; uniform vec3 below;
        void main() {
          float y = normalize( vWay ).y;
          gl_FragColor = vec4( y > 0.0 ? mix( middle, above, smoothstep( 0.0, 0.55, y ) ) : mix( middle, below, smoothstep( 0.0, 0.3, - y ) ), 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(45, 32, 24), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }

  paint(time: TimeOfDay): void {
    const { power, ...colors } = SKY[time];
    for (const [name, color] of Object.entries(colors)) this.mesh.material.uniforms[name]!.value.set(color).multiplyScalar(power);
  }

  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
