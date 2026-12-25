// Things that let what is behind them shine through.
import * as THREE from 'three';

/** Only the front of the things is drawn, with this share of their own colour: otherwise one would see all their inner parts. They throw
 *  no shadow. The function that comes back undoes it. */
export function pale(meshes: readonly THREE.Mesh[], share: number): () => void {
  const twins = new Map<THREE.Material, { front: THREE.Material; thin: THREE.Material }>();
  const undo = meshes.map(mesh => {
    const material = mesh.material as THREE.Material, { castShadow, renderOrder } = mesh, { front, thin } = twins.get(material) ?? twinsOf(material, share);
    twins.set(material, { front, thin });
    const first = new THREE.Mesh(mesh.geometry, front);
    first.renderOrder = 1; first.raycast = () => {};
    mesh.material = thin; mesh.castShadow = false; mesh.renderOrder = 2; mesh.add(first);
    return () => { mesh.material = material; mesh.castShadow = castShadow; mesh.renderOrder = renderOrder; mesh.remove(first); };
  });
  return () => { undo.forEach(back => back()); twins.forEach(({ front, thin }) => { front.dispose(); thin.dispose(); }); };
}

/** `front` draws nothing and only remembers how near the thing is. `thin` then shows what lies exactly there. */
function twinsOf(material: THREE.Material, share: number): { front: THREE.Material; thin: THREE.Material } {
  const twin = (look: Partial<THREE.Material>) => Object.assign(material.clone(), { onBeforeCompile: material.onBeforeCompile, transparent: true, blending: THREE.NormalBlending, forceSinglePass: true, ...look });
  return { front: twin({ colorWrite: false, depthWrite: true }), thin: twin({ opacity: material.opacity * share, depthWrite: false }) };
}
