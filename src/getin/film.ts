// The way as a film in the 3D picture. Everything it changes there goes through FilmStage, and end() takes all of it back.
import * as THREE from 'three';
import type { Design, FurnitureItem, Vec3 } from '../design/types.ts';
import type { Picture } from '../fit/film.ts';
import type { Assumption } from '../fit/from-plan.ts';
import { held } from '../fit/layers.ts';
import type { Answer } from '../fit/solve.ts';
import type { FloorPart, Piece, Position, Problem, Rect } from '../fit/types.ts';
import { roomLeft } from '../fit/walls.ts';
import { standOf } from '../furniture/catalog.ts';
import { footprint } from '../plan/settle.ts';
import type { FilmStage, Outline } from '../scene/page.ts';
import type { GetInQuestion } from './types.ts';
import { run, taken, type Listener, type Showing, type Way } from './way.ts';

/** A question that has been answered. */
export interface Made { answer: Answer; problem: Problem; assumptions: readonly Assumption[] }

/** Centimetres: the walls are cut so low that every room can be seen. */
const LOW = 34;
/** Everything flatter than this lies on the floor, and closer than this is in the way. Centimetres. */
const FLAT = 5, CLOSE = 10;
/** Outlines closer together than this part of the length lie over each other, and a few clear ones say more. */
const APART = 0.75;
/** Where nothing moves the outlines are all there is of the way. Then a stop is only left out when another one is closer than this. Centimetres. */
const SAME = 50;
/** Seconds for the change from the last stop to the piece's own place. */
const CHANGE = 0.3;
/** Metres: how thick the edges of the box are, and how high the free floor outside lies, just above the ground. */
const EDGE = 0.03, OUTSIDE = -0.09;
const YELLOW = '#ffc629', RED = '#b23325', PLAIN = '#e6dcc8';

/**
 * The piece on its way. Until end() the picture belongs to the film; then it is as it was before. `first`: on the first visit it goes on from a
 * still picture of the home. So the walls stay as they are, the piece is seen without its box, and after its last stop it changes over to its own place.
 */
export function showWay(stage: FilmStage, design: Design, question: GetInQuestion, made: Made, way: Way, on: Listener, first = false): Showing {
  const { answer, problem: { piece, floor }, assumptions } = made, item = design.furniture.find(({ id }) => id === question.item), { open, off } = doorsFor(assumptions);
  const carried = carry(stage, item, question.size, piece, !first);
  const undo = [
    stage.open(open, off), stage.hide(item ? [item.id] : []), stage.pale(beside(answer.route, piece, design.furniture.filter(other => other !== item))),
    stage.add(carried.group), carried.free,
  ];
  if (!first) {
    const space = freeFloor(floor);
    undo.push(stage.cut(LOW, fromBehind(floor)), stage.add(space.mesh), space.free);
  }
  stage.setOutlines(outlinesOf(made, item, way.jumps));
  const film = run(way, step => stage.each(step), {
    second: now => {
      carried.to(way.at(now), answer.verdict === 'stuck' && now >= way.seconds);
      on.second(now);
    },
    end: () => { if (first && item) undo.push(changeOver(stage, carried.group, item, on.end)); else on.end(); },
  });
  return {
    ...film,
    end: () => {
      film.end();
      stage.setOutlines([]);
      undo.forEach(back => back());
    },
  };
}

/** The way ends in the room and not at the piece's own place, and nobody calculated how it gets from here to there. So one picture of it goes while the other one comes. */
function changeOver(stage: FilmStage, goes: THREE.Object3D, item: FurnitureItem, done: () => void): () => void {
  const comes = stage.piece(item), going = thinner(goes), coming = thinner(comes), out = stage.add(comes);
  let share = 0;
  const stop = stage.each(passed => {
    share = Math.min(1, share + passed / CHANGE);
    going.to(1 - share);
    coming.to(share);
    if (share < 1) return;
    stop();
    done();
  });
  return () => { stop(); out(); going.free(); coming.free(); };
}

/** The home shares its materials with every shape of a piece, so a shape that becomes thin needs copies of its own. */
function thinner(shape: THREE.Object3D): { to(share: number): void; free(): void } {
  const copies = new Map<THREE.Material, THREE.Material>(), copy = (material: THREE.Material): THREE.Material => {
    if (!copies.has(material)) copies.set(material, Object.assign(material.clone(), { transparent: true }));
    return copies.get(material)!;
  };
  shape.traverse(part => { if (part instanceof THREE.Mesh) part.material = Array.isArray(part.material) ? part.material.map(copy) : copy(part.material); });
  return {
    to: share => copies.forEach((mine, material) => { mine.opacity = material.opacity * share; }),
    free: () => copies.forEach(mine => mine.dispose()),
  };
}

/** What was counted on, for as long as the card is open: the doors as they stood then, and walls so low that they hide no doorway. */
export function showCounted(stage: FilmStage, { assumptions, problem: { floor } }: Omit<Made, 'answer'>): () => void {
  const { open, off } = doorsFor(assumptions), undo = [stage.cut(LOW, fromBehind(floor)), stage.open(open, off)];
  return () => undo.forEach(back => back());
}

/** The answer: the places on the way. Where it gets stuck the piece is not in the home. */
export function showAnswer(stage: FilmStage, made: Made, item: FurnitureItem | undefined, calm = false): () => void {
  const undo = stage.hide(item && made.answer.verdict === 'stuck' ? [item.id] : []);
  stage.setOutlines(outlinesOf(made, item, calm));
  return () => {
    stage.setOutlines([]);
    undo();
  };
}

/** Does the way begin behind the home? Its walls in the north and in the west would hide what happens in front of the door there. */
function fromBehind(floor: readonly FloorPart[]): boolean {
  const outside = floor.filter(({ name }) => name === 'outside').map(({ rect }) => rect);
  return floor.some(({ name, rect: [x0, y0, x1, y1] }) => name?.startsWith('door:') && outside.some(([left, top, right, bottom]) => (
    (Math.abs(bottom - y0) < 1 && left < x1 && right > x0) || (Math.abs(right - x0) < 1 && top < y1 && bottom > y0)
  )));
}

/** Which doors stand open and which have no leaf, exactly as it was counted. All others are shut. */
function doorsFor(assumptions: readonly Assumption[]): { open: string[]; off: string[] } {
  const off = assumptions.flatMap(one => (one.code === 'leaf-off' ? [one.door] : []));
  const open = assumptions.flatMap(one => (one.code === 'clear-way' || one.code === 'half-open' ? [one.door] : one.code === 'side-doors-open' ? one.doors : []));
  return { open: open.filter(door => !off.includes(door)), off };
}

/**
 * The outlines of the piece at its stops on the floor. The last one is where it stands in the home, or red and filled where it gets stuck.
 * `every`: for a picture in which nothing moves.
 */
export function outlinesOf({ answer: { route, verdict }, problem: { piece } }: Made, item: FurnitureItem | undefined, every = false): Outline[] {
  const last = route[route.length - 1], stuck = verdict === 'stuck', apart = every ? SAME : piece.length * APART, shown: Position[] = [];
  for (const stop of route) if ([last, ...shown].every(other => Math.hypot(other.x - stop.x, other.y - stop.y) > apart)) shown.push(stop);
  const stops = [...shown, ...last ? [last] : []].map((stop): Outline => {
    const wrong = stuck && stop === last;
    return { at: [stop.x, stop.y], size: held(piece, stop.pose).size, angle: -stop.angle, tone: wrong ? 'wrong' : 'measure', filled: wrong };
  });
  if (!item || stuck) return stops;
  return [...stops, { at: [item.position[0] * 100, item.position[2] * 100], size: [item.size[0] * 100, item.size[2] * 100], angle: item.rotationY, tone: 'measure' }];
}

/** The loose furniture that the piece touches or nearly touches on its way. */
export function beside(route: readonly Position[], piece: Piece, furniture: readonly FurnitureItem[]): string[] {
  const places = [...taken(route, piece)];
  return furniture.filter(item => {
    const around = footprint(item, standOf(item)).map(v => v * 100) as Rect, middle = (item.position[1] + middleOf(item)[1]) * 100, half = item.size[1] * 50;
    return middle + half > FLAT && places.some(({ size: [length, width], tall, at }) => tall > middle - half && roomLeft([around], [length / 2, width / 2], at) < 2 * CLOSE);
  }).map(({ id }) => id);
}

/** From the point that says where a thing stands, hangs or is fixed to its middle. */
function middleOf(item: FurnitureItem): Vec3 {
  const [, height, depth] = item.size, stand = standOf(item);
  return stand === 'wall' ? [0, 0, depth / 2] : [0, stand === 'ceiling' ? -height / 2 : height / 2, 0];
}

/** The piece, inside the yellow edges of its box if it is `boxed`. Its middle is where the film says. */
function carry(stage: FilmStage, item: FurnitureItem | undefined, { width, depth }: GetInQuestion['size'], piece: Piece, boxed: boolean) {
  const size: Vec3 = [width / 100, piece.height / 100, depth / 100], group = new THREE.Group(), shape = new THREE.Group();
  const own: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = [], undo: (() => void)[] = [];
  const mesh = <T extends { geometry: THREE.BufferGeometry; material: THREE.Material }>(thing: T): T => { own.push(thing); return thing; };
  if (item) {
    const thing = { ...item, position: [0, 0, 0] as Vec3, rotationY: 0, size }, real = stage.piece(thing), [x, y, z] = middleOf(thing);
    // add() lets go of the shape at the end. In between it hangs in our own group.
    undo.push(stage.add(real));
    real.position.set(-x, -y, -z);
    shape.add(real);
  } else {
    const box = mesh(new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshStandardMaterial({ color: PLAIN, roughness: 0.9 })));
    box.castShadow = box.receiveShadow = true;
    shape.add(box);
  }
  // the film counts with the length along x
  if (depth > width) shape.rotation.y = Math.PI / 2;
  const sides: Vec3 = [piece.length / 100, piece.height / 100, piece.depth / 100];
  const edges = mesh(edgesOf(sides)), red = mesh(new THREE.Mesh(new THREE.BoxGeometry(...sides), new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.35, depthWrite: false })));
  edges.visible = boxed;
  group.name = 'carried'; shape.name = 'shape'; edges.name = 'edges'; red.name = 'stuck';
  group.add(shape, edges, red);
  return {
    group,
    to({ x, y, up, turned }: Picture, wrong: boolean): void {
      group.position.set(x / 100, up / 100, y / 100);
      group.quaternion.set(...turned);
      edges.material.color.set(wrong ? RED : YELLOW);
      red.visible = wrong;
    },
    free(): void {
      undo.forEach(back => back());
      own.forEach(({ geometry, material }) => { geometry.dispose(); material.dispose(); });
    },
  };
}

/** The twelve edges of a box, inside of it. Lines would be one pixel thin. */
function edgesOf(sides: Vec3): THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial> {
  const edges = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: YELLOW, toneMapped: false }), 12), one = new THREE.Object3D();
  for (let along = 0, k = 0; along < 3; along++) for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    const across = [a, b];
    sides.forEach((side, axis) => {
      one.scale.setComponent(axis, axis === along ? side : EDGE);
      one.position.setComponent(axis, axis === along ? 0 : across.pop()! * (side - EDGE) / 2);
    });
    one.updateMatrix();
    edges.setMatrixAt(k++, one.matrix);
  }
  return edges;
}

/** The free floor in front of the door that was counted on. */
function freeFloor(floor: readonly FloorPart[]) {
  const shapes = floor.filter(({ name }) => name === 'outside').map(({ rect: [x0, y0, x1, y1] }) => (
    new THREE.Shape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => new THREE.Vector2(x / 100, -y / 100)))
  ));
  // LessDepth: where two parts lie over each other only one is drawn
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.16, depthFunc: THREE.LessDepth }));
  mesh.position.y = OUTSIDE;
  return { mesh, free: () => { mesh.geometry.dispose(); mesh.material.dispose(); } };
}
