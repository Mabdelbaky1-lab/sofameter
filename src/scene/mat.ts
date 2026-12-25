// What the home stands on: a green cutting mat with a thin line at every metre and a stronger one at every fifth.
// The lines are computed for every pixel instead of being a picture, so they stay sharp from near and quiet from far away.
import * as THREE from 'three';
import type { TimeOfDay } from '../design/types.ts';
import { GROUND } from '../geometry/parts.ts';
import { MAT } from './look.ts';

/** Width of the lines, in metres. */
const METRE = 0.014, FIVE = 0.03;

const LINES = /* glsl */ `
	varying vec2 vPlace;
	uniform vec3 lineColor; uniform vec2 lineShare; uniform vec3 pool; uniform float open;
	/** How much of this pixel a line covers that is printed at every step. */
	float printed( float step, float width ) {
		vec2 away = abs( fract( vPlace / step - 0.5 ) - 0.5 ) * step, pixel = fwidth( vPlace );
		vec2 line = 1.0 - smoothstep( vec2( width * 0.5 ) - pixel * 0.5, vec2( width * 0.5 ) + pixel * 0.5, away );
		line *= min( vec2( 1.0 ), vec2( width ) / max( pixel, vec2( 1e-4 ) ) * 1.2 );
		return max( line.x, line.y );
	}`;
const PRINT = /* glsl */ `
	float grain = fract( sin( dot( floor( vPlace * 260.0 ), vec2( 12.98, 78.23 ) ) ) * 43758.5 );
	diffuseColor.rgb *= 0.985 + 0.03 * grain;
	diffuseColor.rgb = mix( diffuseColor.rgb, lineColor, max( printed( 1.0, ${METRE} ) * lineShare.x, printed( 5.0, ${FIVE} ) * lineShare.y ) );
	// darker far away from the home, so the eye stays with it
	diffuseColor.rgb *= mix( 1.0, 0.62, smoothstep( 0.45, 1.5, length( vPlace - pool.xy ) / pool.z ) );`;

export class Mat {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private uniforms = { lineColor: { value: new THREE.Color() }, lineShare: { value: new THREE.Vector2() }, pool: { value: new THREE.Vector3(0, 0, 16) } };

  /** `open`: how much more of the sky the mat sees than a floor between walls. */
  constructor(open: { value: number }) {
    // level around the home and rising like a dish very far away, so that its end is never seen
    const geometry = new THREE.LatheGeometry([[600, 400], [300, 60], [150, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 48), up = geometry.attributes.normal!;
    for (let i = 0; i < up.count; i++) up.setXYZ(i, 0, 1, 0);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.96 });
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.uniforms, { open });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPlace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = ( modelMatrix * vec4( position, 1.0 ) ).xz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${LINES}`).replace('#include <color_fragment>', `#include <color_fragment>\n${PRINT}`).replace('#include <lights_fragment_maps>', 'irradiance *= open;\n#include <lights_fragment_maps>');
    };
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** The colours of a time of day. */
  paint(time: TimeOfDay): void {
    const { base, line, metre, five } = MAT[time];
    this.mesh.material.color.set(base);
    this.uniforms.lineColor.value.set(line);
    this.uniforms.lineShare.value.set(metre, five);
  }

  /** Lies below a home around this point. The lines do not move with it: they belong to the metres of the plan. */
  lay(x: number, z: number, radius: number): void {
    this.mesh.position.set(x, GROUND, z);
    this.uniforms.pool.value.set(x, z, Math.max(12, radius * 2.8));
  }

  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
