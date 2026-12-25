// The way from one way of looking to another. Between the model and the drawing the camera tilts around the middle of the picture. It
// comes down to a walker from above: over the walls, until it is above him, and only then it looks up.
import * as THREE from 'three';

/** Where a camera is, where it looks, and what its lens does: its length and the place of its middle, in pixels. */
export interface Sight { at: THREE.Vector3; yaw: number; pitch: number; length: number; x: number; y: number }

/** From so far above, in metres, everything stands as upright as on a drawing. */
const FAR_ABOVE = 400;
/** A walker looks at something that is so many metres ahead. Whoever looks down further than LEVEL looks at the floor. */
const AHEAD = 2.5, LEVEL = -0.3;
/** On its way down to a walker the camera looks down as steeply as this. */
const STEEP = -Math.PI / 3;

export const mix = THREE.MathUtils.lerp;
/** In equal steps of times larger, not of metres: a zoom looks even then. */
export const grow = (a: number, b: number, share: number): number => a * (b / a) ** share;
/** Slow at both ends. */
export const soft = (share: number): number => share * share * (3 - 2 * share);
const ahead = (yaw: number, pitch: number): THREE.Vector3 => new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

/** What a camera with perspective sees now. */
export function sightOf(camera: THREE.PerspectiveCamera, lens: { length: number; x: number; y: number }): Sight {
  const { x: pitch, y: yaw } = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
  return { at: camera.position.clone(), yaw, pitch, ...lens };
}

/** A drawing with `scale` pixels per metre around a point of the floor. */
export const drawingSight = ({ x, z }: THREE.Vector3, scale: number, middle: { x: number; y: number }): Sight =>
  ({ at: new THREE.Vector3(x, FAR_ABOVE, z), yaw: 0, pitch: -Math.PI / 2, length: scale * FAR_ABOVE, ...middle });

/** A part of the way from one sight to another. */
export function onTheWay(a: Sight, b: Sight, share: number): Sight {
  const down = b.pitch > LEVEL && a.pitch <= LEVEL;
  // away from a walker it is the same way backwards
  if (a.pitch > LEVEL && b.pitch <= LEVEL) return onTheWay(b, a, 1 - share);
  const from = middleOf(a), to = middleOf(b), aside = down ? soft(Math.min(1, share / 0.8)) : share, around = THREE.MathUtils.euclideanModulo(b.yaw - a.yaw + Math.PI, 2 * Math.PI) - Math.PI;
  const yaw = a.yaw + around * aside, pitch = down ? mix(mix(a.pitch, STEEP, aside), b.pitch, soft(Math.max(0, (share - 0.6) / 0.4))) : mix(a.pitch, b.pitch, share);
  const length = grow(a.length, b.length, down ? 1 - (1 - share) ** 2 : share), distance = length / grow(a.length / from.distance, b.length / to.distance, aside);
  return { at: from.point.lerp(to.point, aside).addScaledVector(ahead(yaw, pitch), -distance), yaw, pitch, length, x: mix(a.x, b.x, aside), y: mix(a.y, b.y, aside) };
}

/** What is in the middle of the picture, and how far away. */
function middleOf({ at, yaw, pitch }: Sight): { point: THREE.Vector3; distance: number } {
  const distance = pitch > LEVEL ? AHEAD : at.y / -Math.sin(pitch);
  return { point: at.clone().addScaledVector(ahead(yaw, pitch), distance), distance };
}

/** Gives a camera a place and a direction. The nearest and the farthest point that it draws follow its height. */
export function stand(camera: THREE.PerspectiveCamera, { at, yaw, pitch }: Sight): void {
  camera.position.copy(at);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  camera.near = Math.max(0.05, (at.y - 4) * 0.4); camera.far = at.y * 3 + 200;
}
