// What the materials of a home change in the light of three.js. No drawing happens here.
import * as THREE from 'three';

type Shader = Pick<THREE.WebGLProgramParametersWithUniforms, 'uniforms' | 'vertexShader' | 'fragmentShader'>;

/** What SceneLight tells all materials. `rooms`: how much the brightness of single rooms counts. `grain`: how far each point of the picture
 *  reads the shadows beside its own place, in widths of their edge, and which grain it takes for that. */
export interface Shades { rooms: { value: number }; grain: { value: THREE.Vector3 } }

/** Puts something in the place of a piece of a shader. If a new three.js words it differently, that must not go unnoticed. */
function swap(text: string, piece: string, by: string): string {
  if (!text.includes(piece)) throw new Error(`This version of three.js has no "${piece}" here`);
  return text.replace(piece, () => by);
}

/** The first directional light is the sun, the second one a ray of the sky, and many of these are added up (see SceneLight). The sky has
 *  no bright points, so on smooth things only the sun may shine. Bare metal is different: it shows nothing but what shines on it. */
function onlyTheSunShines(): string {
  const [before, loop] = THREE.ShaderChunk.lights_fragment_begin.split('DirectionalLight directionalLight;') as [string, string];
  const direct = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );', end = '#pragma unroll_loop_end';
  const kept = swap(loop, direct, `${direct}\n#if UNROLLED_LOOP_INDEX == 0\n shineOfTheSun = reflectedLight.directSpecular;\n#endif\n`);
  return `${before}vec3 shineOfTheSun; DirectionalLight directionalLight;${swap(kept, end, `${end}\nreflectedLight.directSpecular = mix( shineOfTheSun, reflectedLight.directSpecular, metalnessFactor );`)}`;
}
const LIGHTS = onlyTheSunShines();

/** three.js draws the edge of a wide shadow in five steps. On a wall the steps of many rays look like stripes. Read a little beside its
 *  place, in another way for each point and each ray, they melt into one another. */
const SHADOWS = swap(swap(THREE.ShaderChunk.shadowmap_pars_fragment, 'float getShadow(', `uniform vec3 grain;
float grainAt( vec2 place ) { return fract( 52.9829189 * fract( dot( place, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5; }
float getShadow(`), 'shadowCoord.z += shadowBias;', `shadowCoord.z += shadowBias;
shadowCoord.xy += grain.x * shadowRadius / shadowMapSize * vec2( grainAt( gl_FragCoord.xy + grain.yz ), grainAt( gl_FragCoord.yx + grain.zy ) );`);

/** Changes a shader of three.js. A shape can say with the number `open` how much more or less light of the sky it gets than the average
 *  floor. */
export function shade(shader: Shader, { rooms, grain }: Shades): void {
  Object.assign(shader.uniforms, { rooms, grain });
  shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', '#include <common>\nattribute float open; varying float vOpen;'), '#include <begin_vertex>', '#include <begin_vertex>\nvOpen = open;');
  let text = swap(shader.fragmentShader, '#include <common>', '#include <common>\nuniform float rooms; varying float vOpen;');
  text = swap(swap(text, '#include <shadowmap_pars_fragment>', SHADOWS), '#include <lights_fragment_begin>', LIGHTS);
  // bare metal mirrors the even light around it, or it would be black
  text = swap(text, '#include <lights_fragment_maps>', 'irradiance *= 1.0 + rooms * vOpen;\n#include <lights_fragment_maps>\nradiance += metalnessFactor * irradiance * RECIPROCAL_PI;');
  // holes in the picture of somebody's own are not holes in the thing
  shader.fragmentShader = swap(text, '#include <opaque_fragment>', 'diffuseColor.a = opacity;\n#include <opaque_fragment>');
}
