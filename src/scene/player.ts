// The walker: position, view direction, keys and touch stick, movement that cannot pass through anything, and the ways he goes by himself.
// Speeds do not depend on the frame rate. No three.js in here except for a type.
import type { PerspectiveCamera } from 'three';
import type { Home, Vec2 } from '../plan/home.ts';
import { roomAt } from '../plan/derive.ts';
import { blocked, distanceTo, resolveCircle, yielding, type Collider } from '../geometry/collision.ts';
import { Glide } from './way.ts';

export interface PlayerSettings { eyeHeight: number; radius: number; walkSpeed: number; runSpeed: number; sensitivity: number; headBob: boolean }

/** Radians per second while an arrow key is held. */
const TURN = 1.5;
/** On his way he looks this far ahead, and turns only when that place is about to leave the picture (radians). */
const AHEAD = 0.9, IN_SIGHT = 0.35;
/** He stops so many metres in front of a door that is not open yet, sees it that far before, and gives up after so many seconds. */
const STOP = 0.75, SEES = 2.2, PATIENCE = 2.5;

export class Player {
  x = 0;
  z = 0;
  /** Radians. 0 looks north on the plan; positive turns left. */
  yaw = 0;
  /** Radians; positive looks up. */
  pitch = 0;
  enabled = false;
  moving = false;
  settings: PlayerSettings = { eyeHeight: 1.6, radius: 0.23, walkSpeed: 1.6, runSpeed: 3.2, sensitivity: 1, headBob: false };
  /** The ids of everything touched during the last step. */
  touched: string[] = [];
  private keys = new Set<string>();
  private stick = { x: 0, y: 0 };
  private phase = 0;
  private glide: Glide | null = null;
  /** Somebody looks around on the way: the look is his from then on. */
  private looksAround = false;
  private waited = 0;
  /** The door on his way that is not open yet. */
  ahead: string | null = null;

  /** Puts the walker at the start point of a home, or at the nearest free place. */
  toStart(home: Home, colliders: readonly Collider[]): void {
    this.standAt(home.start.position[0], home.start.position[1], home, colliders);
    this.yaw = (home.start.yaw * Math.PI) / 180;
    this.pitch = 0;
    this.stop();
  }

  /** Stands at the free place nearest to a point. */
  standAt(x: number, z: number, home: Home, colliders: readonly Collider[]): void {
    [this.x, this.z] = freePlace(home, colliders, x, z, this.settings.radius);
  }

  /** Goes along a way by himself, `speed` metres per second, until he arrives or somebody takes over. */
  follow(way: readonly Vec2[], speed: number): void { this.stop(); this.glide = new Glide(way, speed); }

  look(dx: number, dy: number): void {
    this.looksAround = true;
    const k = 0.0022 * this.settings.sensitivity;
    this.yaw -= dx * k;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy * k));
  }

  key(code: string, down: boolean): void { if (down) this.keys.add(code); else this.keys.delete(code); }

  /** A touch stick or game controller: x to the right, y forward, both from -1 to 1. */
  push(x: number, y: number): void { this.stick = { x, y }; }

  /** Forgets all keys that are held, for example when the window loses the focus. */
  stop(): void { this.keys.clear(); this.stick = { x: 0, y: 0 }; this.moving = false; this.leave(); }

  private leave(): void { this.glide = null; this.ahead = null; this.looksAround = false; this.waited = 0; }

  private get isSteered(): boolean { return Math.hypot(this.stick.x, this.stick.y) > 0.05 || MOVE_KEYS.some(k => this.keys.has(k)); }

  get wantsToMove(): boolean { return this.enabled && (this.isSteered || !!this.glide); }

  /** Advances by `dt` seconds. */
  update(dt: number, colliders: readonly Collider[]): void {
    this.touched = [];
    this.moving = false;
    if (!this.wantsToMove) { this.phase = 0; return; }
    if (this.isSteered) this.leave(); else { this.goOn(dt, colliders); return; }
    const on = (...codes: string[]) => codes.some(c => this.keys.has(c)), turn = (on('ArrowLeft') ? 1 : 0) - (on('ArrowRight') ? 1 : 0);
    if (turn) { this.yaw += turn * TURN * dt; this.moving = true; }
    let right = this.stick.x + (on('KeyD') ? 1 : 0) - (on('KeyA') ? 1 : 0);
    let ahead = this.stick.y + (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0);
    const length = Math.hypot(right, ahead);
    if (length < 0.05) return;
    if (length > 1) { right /= length; ahead /= length; }
    this.moving = true;
    const speed = on('ShiftLeft', 'ShiftRight') ? this.settings.runSpeed : this.settings.walkSpeed;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const dx = (-s * ahead + c * right) * speed * dt, dz = (-c * ahead - s * right) * speed * dt;

    const r = this.settings.radius;
    const solid = yielding(this.x, this.z, r, colliders);
    // small steps: never further than half the walker's own radius at once, so no wall can be jumped over
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.5)));
    const p = { x: this.x, z: this.z };
    for (let i = 0; i < steps; i++) {
      const last = { ...p };
      p.x += dx / steps; p.z += dz / steps;
      for (const id of resolveCircle(p, r, solid)) if (!this.touched.includes(id)) this.touched.push(id);
      // squeezed between two things: stay where it was free
      if (blocked(p.x, p.z, r - 0.02, solid) && !blocked(last.x, last.z, r - 0.02, solid)) { p.x = last.x; p.z = last.z; break; }
    }
    this.x = p.x; this.z = p.z;
    this.phase = this.settings.headBob ? this.phase + dt * (speed > 2 ? 11 : 8) : 0;
  }

  /** One step along the way he goes by himself. */
  private goOn(dt: number, colliders: readonly Collider[]): void {
    const glide = this.glide!, doors = colliders.filter(c => c.kind === 'door'), r = this.settings.radius * 0.6;
    let open = Infinity;
    this.ahead = null;
    for (let gone = glide.gone; gone < Math.min(glide.length, glide.gone + SEES) && !this.ahead; gone += 0.05) {
      const at = glide.placeAt(gone), door = doors.find(d => distanceTo(...at, d) < r);
      if (door) { this.ahead = door.id; open = gone - STOP; }
    }
    const before = glide.gone, goesOn = glide.step(dt, open);
    [this.x, this.z] = glide.at;
    this.moving = glide.gone > before;
    this.waited = this.moving ? 0 : this.waited + dt;
    this.phase = this.settings.headBob && this.moving ? this.phase + dt * 11 : 0;
    if (!this.looksAround) this.turnTo(glide.placeAt(Math.min(glide.length, glide.gone + AHEAD)), dt);
    if (!goesOn || this.waited > PATIENCE) this.leave();
  }

  /** Turns softly to a place, but only until it is well in the picture: a way straight ahead does not move the look at all. */
  private turnTo([x, z]: Vec2, dt: number): void {
    if (Math.hypot(x - this.x, z - this.z) < 0.3) return;
    const by = ((((Math.atan2(this.x - x, this.z - z) - this.yaw) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI, over = Math.abs(by) - IN_SIGHT;
    if (over > 0) this.yaw += Math.sign(by) * Math.min(over, 2.6 * dt, over * (1 - Math.exp(-6 * dt)) + 0.2 * dt);
  }

  /** Puts the camera where the eyes are. */
  applyTo(camera: PerspectiveCamera, floor = 0): void {
    const bob = this.settings.headBob && this.moving ? Math.sin(this.phase) * 0.025 : 0;
    camera.position.set(this.x, floor + this.settings.eyeHeight + bob, this.z);
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

/** Tells which closed doors somebody has just come near to: once, and again only after he has gone away. */
export class Doorbell {
  private last = new Map<string, number>();
  private rung = new Set<string>();

  /** `far`: metres between him and the door. */
  near(doors: readonly { id: string; far: number; closed: boolean }[]): string[] {
    const now = doors.filter(({ id, far, closed }) => {
      const last = this.last.get(id) ?? far;
      this.last.set(id, far);
      if (far > 1.4) this.rung.delete(id);
      // whoever starts with a door in his back does not come near to it
      if (!closed || far > 0.9 || far > last - 0.001 || this.rung.has(id)) return false;
      this.rung.add(id);
      return true;
    });
    return now.map(d => d.id);
  }

  /** After a jump to another place nothing is known about before. */
  forget(): void { this.last.clear(); this.rung.clear(); }
}

/** The free place inside a room that is nearest to a point. When the whole home is full, the point itself. */
export function freePlace(home: Home, colliders: readonly Collider[], x: number, z: number, radius: number): [number, number] {
  const free = (px: number, pz: number) => roomAt(home, px, pz) !== null && !blocked(px, pz, radius, colliders);
  if (free(x, z)) return [x, z];
  for (let distance = 0.1; distance <= 6; distance += 0.1) {
    const count = Math.ceil((2 * Math.PI * distance) / 0.12);
    for (let i = 0; i < count; i++) {
      const a = (2 * Math.PI * i) / count, px = x + Math.cos(a) * distance, pz = z + Math.sin(a) * distance;
      if (free(px, pz)) return [px, pz];
    }
  }
  return [x, z];
}
