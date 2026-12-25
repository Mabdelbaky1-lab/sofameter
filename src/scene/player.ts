// The walker: position, view direction, keys and touch stick, and movement that cannot pass through anything.
// Speeds do not depend on the frame rate. No three.js in here except for a type.
import type { PerspectiveCamera } from 'three';
import type { Home } from '../plan/home.ts';
import { roomAt } from '../plan/derive.ts';
import { blocked, resolveCircle, yielding, type Collider } from '../geometry/collision.ts';

export interface PlayerSettings { eyeHeight: number; radius: number; walkSpeed: number; runSpeed: number; sensitivity: number; headBob: boolean }

export class Player {
  x = 0;
  z = 0;
  /** Radians. 0 looks north on the plan; positive turns left. */
  yaw = 0;
  /** Radians; positive looks up. */
  pitch = 0;
  enabled = false;
  moving = false;
  settings: PlayerSettings = { eyeHeight: 1.65, radius: 0.23, walkSpeed: 1.6, runSpeed: 3.2, sensitivity: 1, headBob: false };
  /** The ids of everything touched during the last step. */
  touched: string[] = [];
  private keys = new Set<string>();
  private stick = { x: 0, y: 0 };
  private phase = 0;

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

  look(dx: number, dy: number): void {
    const k = 0.0022 * this.settings.sensitivity;
    this.yaw -= dx * k;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy * k));
  }

  key(code: string, down: boolean): void { if (down) this.keys.add(code); else this.keys.delete(code); }

  /** A touch stick or game controller: x to the right, y forward, both from -1 to 1. */
  push(x: number, y: number): void { this.stick = { x, y }; }

  /** Forgets all keys that are held, for example when the window loses the focus. */
  stop(): void { this.keys.clear(); this.stick = { x: 0, y: 0 }; this.moving = false; }

  get wantsToMove(): boolean {
    return this.enabled && (Math.hypot(this.stick.x, this.stick.y) > 0.05 || MOVE_KEYS.some(k => this.keys.has(k)));
  }

  /** Advances by `dt` seconds. */
  update(dt: number, colliders: readonly Collider[]): void {
    this.touched = [];
    this.moving = false;
    if (!this.wantsToMove) { this.phase = 0; return; }
    const on = (...codes: string[]) => codes.some(c => this.keys.has(c));
    let right = this.stick.x + (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0);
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

  /** Puts the camera where the eyes are. */
  applyTo(camera: PerspectiveCamera, floor = 0): void {
    const bob = this.settings.headBob && this.moving ? Math.sin(this.phase) * 0.025 : 0;
    camera.position.set(this.x, floor + this.settings.eyeHeight + bob, this.z);
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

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
