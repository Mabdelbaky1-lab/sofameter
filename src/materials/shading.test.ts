import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { shade } from './shading.ts';

test('the changes of the light find their places in the shaders of this three.js', () => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader, fragmentShader }, shades = { rooms: { value: 0 }, grain: { value: new THREE.Vector3() } };
  shade(shader, shades);
  assert.equal(shader.uniforms.rooms, shades.rooms); assert.equal(shader.uniforms.grain, shades.grain);
  assert.ok(shader.vertexShader.includes('vOpen = open;') && shader.fragmentShader.includes('1.0 + rooms * vOpen'));
  // the shine of the sun is kept inside the loop over the lights, right after its light was added, and put back after the loop
  const [, loop = ''] = shader.fragmentShader.split('NUM_DIR_LIGHTS; i ++'), kept = loop.indexOf('shineOfTheSun = reflectedLight'), end = loop.indexOf('#pragma unroll_loop_end'), back = loop.indexOf('mix( shineOfTheSun');
  assert.ok(loop.indexOf('RE_Direct(') < kept && kept < end && end < back, `${kept}, ${end}, ${back}`);
  assert.throws(() => shade({ uniforms: {}, vertexShader: '', fragmentShader }, shades));
  assert.ok(shader.fragmentShader.includes('diffuseColor.a = opacity;\n#include <opaque_fragment>'), 'only its own opacity makes a thing see-through');
  // the place is moved before the shadow is read there, and only the shadow of a lamp in the sky has five steps
  const [, shadow = ''] = shader.fragmentShader.split('float getShadow('), moved = shadow.indexOf('shadowCoord.xy += grain.x');
  assert.ok(moved > 0 && moved < shadow.indexOf('texture2DCompare('), `${moved}`);
});
