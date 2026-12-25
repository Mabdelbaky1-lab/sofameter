// How light becomes colour, for every picture: the neutral curve of Khronos, then a small step of colour and one of contrast.
// The picture that moves and the one that is added up at rest go through the same curve, so nothing jumps between them.
import * as THREE from 'three';

/** three.js hands one number to every program: the exposure. The small step (0 to 0.99) travels along in its hundreds. */
export const exposureOf = (exposure: number, grade: number): number => exposure + 100 * Math.round(grade * 100);

const CURVE = /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
	float grade = floor( toneMappingExposure / 100.0 ) * 0.01;
	color *= mod( toneMappingExposure, 100.0 );
	float x = min( color.r, min( color.g, color.b ) );
	color -= x < 0.08 ? x - 6.25 * x * x : 0.04;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak > 0.76 ) {
		float top = 1.0 - 0.0576 / ( peak - 0.52 );
		color *= top / peak;
		color = mix( color, vec3( top ), 1.0 - 1.0 / ( 0.15 * ( peak - top ) + 1.0 ) );
	}
	color = mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, 1.0 + 0.7 * grade );
	color = sqrt( clamp( color, 0.0, 1.0 ) );
	color = mix( color, color * color * ( 3.0 - 2.0 * color ), grade );
	return color * color;
}`;

const chunk = THREE.ShaderChunk, plain = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
if (!chunk.tonemapping_pars_fragment.includes(plain)) throw new Error('This version of three.js keeps its own curve somewhere else.');
chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment.replace(plain, CURVE);
