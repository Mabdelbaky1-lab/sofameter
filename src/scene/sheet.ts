// A picture that is worked out from another picture, point by point, by a small program on the graphics card.
import * as THREE from 'three';

export class Sheet {
  private mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private flat = new THREE.Camera();

  constructor(private renderer: THREE.WebGLRenderer) { this.mesh.frustumCulled = false; }

  /** Draws over a whole picture, or over the part of the screen that the viewport names. What was there before is not cleared. */
  lay(material: THREE.ShaderMaterial, into: THREE.WebGLRenderTarget | null): void {
    const { renderer } = this, { autoClear } = renderer;
    this.mesh.material = material;
    renderer.autoClear = false;
    renderer.setRenderTarget(into);
    renderer.render(this.mesh, this.flat);
    renderer.autoClear = autoClear;
  }

  dispose(): void { this.mesh.geometry.dispose(); }
}

/** The program for a sheet: `main` sets gl_FragColor from the texture `picture` at the point `at`. */
export function pass(main: string, more: THREE.ShaderMaterialParameters): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { picture: { value: null }, count: { value: 1 } }, toneMapped: false, depthTest: false, depthWrite: false, ...more,
    vertexShader: 'varying vec2 at;\nvoid main() { at = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: `uniform sampler2D picture;\nuniform float count;\nvarying vec2 at;\n#include <common>\n#include <dithering_pars_fragment>\n#include <tonemapping_pars_fragment>\nvoid main() {\n\t${main}\n}`,
  });
}
