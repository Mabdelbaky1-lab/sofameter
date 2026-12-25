// Procedural textures at physical scale. Each generated image covers one pattern period (metres), so a
// surface whose UVs are in metres gets a consistent tile/plank size whatever its dimensions.
import * as THREE from 'three';
import { dice } from '../geometry/round.ts';
import type { Generator, Pattern } from './library.ts';

export interface TexParams {
  generator: Generator;
  color: string;
  color2?: string;
  scale: number;            // tile size / plank width (m)
  plankLength?: number;
  groutWidth?: number;
  groutColor?: string;
  pattern?: Pattern;
  size?: number;            // pixels
}

/** `period`: how many metres the picture covers. `tall`: its height, if it is not square. `centred`: its middle lies on the middle of a body. */
export interface TexResult { map: THREE.Texture; normal: THREE.Texture | null; period: number; tall?: number; centred?: boolean }

const cache = new Map<string, TexResult>();
/** So many patterns stay in memory. The oldest go first; what is in use on screen is not touched. */
const KEEP = 48;

// ---------- small helpers ----------
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgb(c: [number, number, number], k = 1): string {
  return `rgb(${Math.max(0, Math.min(255, Math.round(c[0] * k)))},${Math.max(0, Math.min(255, Math.round(c[1] * k)))},${Math.max(0, Math.min(255, Math.round(c[2] * k)))})`;
}
function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
/** Tileable value noise on a grid of n cells across the image. */
function valueNoise(size: number, n: number, seed: number): Float32Array {
  const rnd = dice(seed);
  const g = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) g[i] = rnd();
  const out = new Float32Array(size * size);
  const s = n / size;
  for (let y = 0; y < size; y++) {
    const fy = y * s, y0 = Math.floor(fy), ty = fy - y0; const sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < size; x++) {
      const fx = x * s, x0 = Math.floor(fx), tx = fx - x0; const sx = tx * tx * (3 - 2 * tx);
      const a = g[(y0 % n) * n + (x0 % n)], b = g[(y0 % n) * n + ((x0 + 1) % n)], c = g[((y0 + 1) % n) * n + (x0 % n)], d = g[((y0 + 1) % n) * n + ((x0 + 1) % n)];
      out[y * size + x] = (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
    }
  }
  return out;
}
function fbm(size: number, seed: number, octaves = 4, base = 4): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = valueNoise(size, base << o, seed + o * 101);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    total += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function canvas(size: number) {
  const c = document.createElement('canvas'); c.width = size; c.height = size;
  return { c, ctx: c.getContext('2d')! };
}

/** Apply per-pixel multiplicative noise to a canvas. */
function applyNoise(ctx: CanvasRenderingContext2D, size: number, noise: Float32Array, amount: number) {
  const img = ctx.getImageData(0, 0, size, size); const d = img.data;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const k = 1 + (noise[p] - 0.5) * 2 * amount;
    d[i] = Math.min(255, d[i] * k); d[i + 1] = Math.min(255, d[i + 1] * k); d[i + 2] = Math.min(255, d[i + 2] * k);
  }
  ctx.putImageData(img, 0, 0);
}

/** Height map (0..1 Float32Array) -> normal map texture. */
function normalFromHeight(h: Float32Array, size: number, strength: number): THREE.Texture {
  const { c, ctx } = canvas(size);
  const img = ctx.createImageData(size, size); const d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const l = h[y * size + ((x - 1 + size) % size)], r = h[y * size + ((x + 1) % size)];
    const u = h[((y - 1 + size) % size) * size + x], dn = h[((y + 1) % size) * size + x];
    const dx = (r - l) * strength, dy = (dn - u) * strength;
    const len = Math.hypot(dx, dy, 1);
    const i = (y * size + x) * 4;
    d[i] = ((-dx / len) * 0.5 + 0.5) * 255; d[i + 1] = ((dy / len) * 0.5 + 0.5) * 255; d[i + 2] = (1 / len) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

function finishMap(c: HTMLCanvasElement): THREE.Texture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// ---------- generators (each returns { canvas, height?, period }) ----------
type Gen = Pick<TexResult, 'period' | 'tall' | 'centred'> & { c: HTMLCanvasElement; height: Float32Array | null; normalStrength: number };

/** Plain paint, or plaster that a hand has smoothed: a little uneven, without clouds. */
function genFlat(p: TexParams, size: number, plaster: boolean): Gen {
  const { c, ctx } = canvas(size);
  ctx.fillStyle = p.color; ctx.fillRect(0, 0, size, size);
  applyNoise(ctx, size, fbm(size, 7, plaster ? 5 : 3, plaster ? 3 : 8), 0.015);
  return { c, height: plaster ? fbm(size, 3, 3, 14) : null, period: p.scale || 1, normalStrength: 0.7 };
}

function genStripes(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size); const a = hexToRgb(p.color), b = hexToRgb(p.color2 ?? '#cccccc');
  // period = 2 stripes
  ctx.fillStyle = rgb(a); ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = rgb(b); ctx.fillRect(0, 0, size / 2, size);
  const n = fbm(size, 11, 3, 6); applyNoise(ctx, size, n, 0.03);
  return { c, height: null, period: p.scale * 2, normalStrength: 0 };
}

function genLattice(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size); const a = hexToRgb(p.color), b = hexToRgb(p.color2 ?? '#888');
  ctx.fillStyle = rgb(a); ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = rgb(b); ctx.lineWidth = size * 0.02;
  ctx.beginPath();
  for (const k of [-1, 0, 1, 2]) { ctx.moveTo(k * size, 0); ctx.lineTo((k + 1) * size, size); ctx.moveTo(k * size, size); ctx.lineTo((k + 1) * size, 0); }
  ctx.stroke();
  ctx.fillStyle = rgb(b);
  for (const [x, y] of [[0, 0], [size, 0], [0, size], [size, size], [size / 2, size / 2]]) { ctx.beginPath(); ctx.arc(x, y, size * 0.04, 0, Math.PI * 2); ctx.fill(); }
  const n = fbm(size, 13, 3, 6); applyNoise(ctx, size, n, 0.03);
  return { c, height: null, period: p.scale, normalStrength: 0 };
}

/** One board. Boards differ a little in tone, and the grain runs along x without shouting. */
function drawBoard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, base: [number, number, number], dark: [number, number, number], seed: number) {
  const rnd = dice(seed), light = mix(base, [255, 244, 222], 0.35), tone = rnd() < 0.3 ? mix(base, light, rnd() * 0.7) : mix(base, dark, rnd() * 0.42);
  ctx.fillStyle = rgb(tone, 0.98 + rnd() * 0.05); ctx.fillRect(x, y, w, h);
  for (let i = 0; i < Math.max(6, h / 3); i++) {
    const at = y + rnd() * h, sway = h * 0.1;
    ctx.strokeStyle = rgb(rnd() < 0.7 ? mix(tone, dark, 0.7) : light); ctx.globalAlpha = 0.06 + rnd() * 0.13; ctx.lineWidth = 0.7 + rnd() * 1.6;
    ctx.beginPath(); ctx.moveTo(x, at);
    ctx.bezierCurveTo(x + w * 0.33, at + (rnd() - 0.5) * sway, x + w * 0.66, at + (rnd() - 0.5) * sway, x + w, at + (rnd() - 0.5) * sway * 0.6); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Twelve rows with two boards each. The joints of a row lie a third of a board beside those of the row before. */
function genPlanks(p: TexParams, size: number): Gen {
  const long = p.plankLength ?? Math.max(1, p.scale * 8), rows = 12, period = 2 * long, tall = rows * p.scale, w = size / 2, h = size / rows;
  const { c, ctx } = canvas(size), base = hexToRgb(p.color), dark = hexToRgb(p.color2 ?? p.color), half = size >> 1, height = new Float32Array(half * half).fill(1);
  const across = Math.max(1, (0.0015 * size) / period), along = Math.max(1, (0.0015 * size) / tall);
  for (let r = 0; r < rows; r++) for (let k = 0; k < 2; k++) {
    const x = ((k + r * 0.382) * w) % size, y = r * h;
    // a board that leaves the picture on one side comes in again on the other
    for (const at of [x - size, x]) {
      drawBoard(ctx, at, y, w, h, base, dark, 1 + r * 2 + k);
      ctx.fillStyle = rgb(dark, 0.6); ctx.globalAlpha = 0.4; ctx.fillRect(at, y, across, h); ctx.fillRect(at, y, w, along); ctx.globalAlpha = 1;
    }
    const y0 = Math.round(y / 2), y1 = Math.round((y + h) / 2), x0 = Math.round(x / 2) % half;
    for (let q = y0; q < y1; q++) height[q * half + x0] = 0.3;
    for (let q = 0; q < w / 2; q++) height[y0 * half + ((x0 + q) % half)] = 0.3;
  }
  return { c, height, period, tall, normalStrength: 1.2 };
}

/** Long, quiet grain without joints: for table tops, fronts and door leaves. */
function genGrain(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size);
  const base = hexToRgb(p.color), dark = hexToRgb(p.color2 ?? p.color);
  ctx.fillStyle = rgb(mix(base, dark, 0.12)); ctx.fillRect(0, 0, size, size);
  const rnd = dice(61);
  for (let i = 0; i < size * 0.9; i++) {
    // the grain runs along v, so it stands upright on doors; every line closes at the edges of the picture
    const x = rnd() * size, sway = (rnd() - 0.5) * size * 0.03;
    ctx.strokeStyle = rgb(mix(base, dark, rnd() * 0.9), 0.95 + rnd() * 0.1);
    ctx.globalAlpha = 0.1 + rnd() * 0.22; ctx.lineWidth = 0.6 + rnd() * 1.8;
    for (const shift of [-size, 0, size]) {
      ctx.beginPath(); ctx.moveTo(x + shift, 0);
      ctx.bezierCurveTo(x + shift + sway, size * 0.33, x + shift - sway, size * 0.66, x + shift, size); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  return { c, height: null, period: p.scale, normalStrength: 0 };
}

/** How many times longer than wide a board of the herringbone floor is, and the side of its picture in widths of a board. */
export const BOARD = 5, HERRINGBONE = 2 * BOARD * Math.SQRT2;
const positive = (value: number, by: number): number => ((value % by) + by) % by;
const nameOf = (standing: boolean, row: number, turn: number): number => 4 * positive(row, 2 * BOARD) + 2 * positive(turn, 2) + Number(standing);

/** The board of a herringbone floor at a point, in widths of a board: a zigzag that runs down the picture. Each board has a number, and
 *  the numbers repeat with the picture. `standing`: the board leans to the other side. */
export function boardAt(x: number, y: number): { id: number; standing: boolean; along: number; across: number } {
  // in this turned grid all boards lie along one of its two directions
  const a = (x + y) * Math.SQRT1_2, b = (y - x) * Math.SQRT1_2, row = Math.floor(b), along = positive(a - row, 2 * BOARD);
  if (along < BOARD) return { id: nameOf(false, row, Math.round((a - row - along) / (2 * BOARD))), standing: false, along, across: b - row };
  const column = Math.floor(a), up = positive(b - column - 1, 2 * BOARD), foot = Math.round(b - up);
  return { id: nameOf(true, foot, Math.round((column + 1 - foot) / (2 * BOARD))), standing: true, along: up, across: a - column };
}

function genHerringbone(p: TexParams, size: number): Gen {
  const w = size / HERRINGBONE, { c, ctx } = canvas(size), base = hexToRgb(p.color), dark = hexToRgb(p.color2 ?? p.color), height = new Float32Array(size * size).fill(1);
  ctx.save(); ctx.rotate(Math.PI / 4);
  for (let row = -3 * BOARD; row <= 2 * BOARD; row++) for (let turn = -2; turn <= 3; turn++) for (const standing of [false, true]) {
    const x = row + turn * 2 * BOARD - Number(standing), across = (x - row) * Math.SQRT1_2, down = (x + row) * Math.SQRT1_2;
    if (Math.max(across, down) > HERRINGBONE + BOARD || Math.min(across, down) < -BOARD) continue;
    ctx.save(); ctx.translate(x * w, row * w);
    if (standing) { ctx.translate(w, 0); ctx.rotate(Math.PI / 2); }
    drawBoard(ctx, 0, 0, BOARD * w, w, base, dark, 100 + nameOf(standing, row, turn));
    ctx.fillStyle = rgb(dark, 0.55); ctx.globalAlpha = 0.6; ctx.fillRect(0, 0, BOARD * w, 1.5); ctx.fillRect(0, 0, 1.5, w);
    ctx.restore();
  }
  ctx.restore();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const { along, across } = boardAt(x / w, y / w);
    if (Math.min(along, BOARD - along, across, 1 - across) * w < 1) height[y * size + x] = 0.3;
  }
  return { c, height, period: HERRINGBONE * p.scale, normalStrength: 4 };
}

function tileCells(p: TexParams): { period: number; cells: [number, number, number, number][] } {
  const S = p.scale; const pattern = p.pattern ?? 'grid';
  if (pattern === 'brick') {
    // tiles 2S x S (subway-like) laid in running bond; period 2S x 2S
    const period = 2 * S;
    return { period, cells: [[0, 0, 2 * S, S], [-S, S, 2 * S, S], [S, S, 2 * S, S]] };
  }
  return { period: S, cells: [[0, 0, S, S]] };
}

function genTiles(p: TexParams, size: number, style: 'ceramic' | 'marble' | 'terrazzo' | 'stone'): Gen {
  const { period, cells } = tileCells(p); const px = size / period;
  const { c, ctx } = canvas(size);
  const grout = hexToRgb(p.groutColor ?? '#b0aca3'); const g = (p.groutWidth ?? 0.003) * px;
  const base = hexToRgb(p.color), c2 = hexToRgb(p.color2 ?? '#888');
  ctx.fillStyle = rgb(grout); ctx.fillRect(0, 0, size, size);
  const height = new Float32Array(size * size).fill(0.2);
  let seed = 400;
  for (const [x, y, w, h] of cells) {
    const rnd = dice(seed++);
    const X = x * px + g / 2, Y = y * px + g / 2, W = w * px - g, H = h * px - g;
    ctx.save(); ctx.beginPath(); ctx.rect(X, Y, W, H); ctx.clip();
    ctx.fillStyle = rgb(base, 0.97 + rnd() * 0.06); ctx.fillRect(X, Y, W, H);
    if (style === 'marble') {
      ctx.lineWidth = 1.2; ctx.globalAlpha = 0.55;
      for (let i = 0; i < 6; i++) {
        ctx.strokeStyle = rgb(mix(base, c2, 0.5 + rnd() * 0.5)); ctx.beginPath();
        let vx = X + rnd() * W, vy = Y; ctx.moveTo(vx, vy);
        for (let s = 0; s < 6; s++) { vx += (rnd() - 0.5) * W * 0.4; vy += H / 6; ctx.lineTo(vx, vy); }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (style === 'terrazzo') {
      const chips = Math.round(W * H / 180);
      const palette = [c2, mix(c2, base, 0.5), [40, 40, 44] as [number, number, number], [180, 150, 120] as [number, number, number], [200, 200, 205] as [number, number, number]];
      for (let i = 0; i < chips; i++) {
        const col = palette[Math.floor(rnd() * palette.length)]; ctx.fillStyle = rgb(col);
        ctx.beginPath(); ctx.ellipse(X + rnd() * W, Y + rnd() * H, 1 + rnd() * 5, 1 + rnd() * 4, rnd() * Math.PI, 0, Math.PI * 2); ctx.fill();
      }
    } else if (style === 'stone') {
      const n = valueNoise(size, 24, seed * 7); // mottle inside the clip
      const img = ctx.getImageData(Math.max(0, Math.floor(X)), Math.max(0, Math.floor(Y)), Math.max(1, Math.min(size, Math.ceil(W))), Math.max(1, Math.min(size, Math.ceil(H))));
      const d = img.data; const iw = img.width;
      for (let i = 0, q = 0; i < d.length; i += 4, q++) { const k = 0.96 + n[(Math.floor(q / iw) * size + (q % iw)) % n.length] * 0.08; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
      ctx.putImageData(img, Math.max(0, Math.floor(X)), Math.max(0, Math.floor(Y)));
    }
    ctx.restore();
    // bevel
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1; ctx.strokeRect(X + 0.5, Y + 0.5, W - 1, H - 1);
    const x0 = Math.round(X), y0 = Math.round(Y), x1 = Math.round(X + W), y1 = Math.round(Y + H);
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const xi = ((xx % size) + size) % size, yi = ((yy % size) + size) % size; height[yi * size + xi] = style === 'stone' ? 0.85 + 0.15 * rnd() : 1; }
  }
  const n = fbm(size, 21, 3, 8); applyNoise(ctx, size, n, style === 'stone' ? 0.03 : 0.02);
  return { c, height, period, normalStrength: style === 'stone' ? 2 : 3 };
}

function genConcrete(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size); const base = hexToRgb(p.color), c2 = hexToRgb(p.color2 ?? p.color);
  ctx.fillStyle = rgb(base); ctx.fillRect(0, 0, size, size);
  const n = fbm(size, 31, 5, 3); applyNoise(ctx, size, n, 0.12);
  const rnd = dice(77); ctx.fillStyle = rgb(c2, 0.8);
  for (let i = 0; i < 120; i++) { ctx.globalAlpha = 0.25 + rnd() * 0.4; ctx.beginPath(); ctx.arc(rnd() * size, rnd() * size, 0.5 + rnd() * 2, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
  return { c, height: n, period: p.scale, normalStrength: 1.5 };
}

function genCarpet(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size), n = valueNoise(size, 128, 5);
  ctx.fillStyle = p.color; ctx.fillRect(0, 0, size, size);
  applyNoise(ctx, size, n, 0.03);
  applyNoise(ctx, size, fbm(size, 8, 2, 32), 0.02);
  return { c, height: n, period: p.scale, normalStrength: 0.25 };
}

/** Plain cloth: an even weave without blotches. */
function genFabric(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size), rnd = dice(6), u = size / 64;
  ctx.fillStyle = p.color; ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const over = (x + y) % 2 === 0, [a, b] = over ? [0.06, 0.19] : [0.19, 0.06];
    ctx.globalAlpha = 0.05 + rnd() * 0.07; ctx.fillStyle = over ? '#ffffff' : '#000000';
    ctx.fillRect((x + a) * u, (y + b) * u, u * (1 - 2 * a), u * (1 - 2 * b));
  }
  ctx.globalAlpha = 1;
  return { c, height: null, period: p.scale, normalStrength: 0 };
}

function genMetal(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size); const base = hexToRgb(p.color);
  ctx.fillStyle = rgb(base); ctx.fillRect(0, 0, size, size);
  const rnd = dice(99);
  for (let y = 0; y < size; y++) { ctx.fillStyle = `rgba(255,255,255,${(rnd() * 0.03).toFixed(3)})`; ctx.fillRect(0, y, size, 1); ctx.fillStyle = `rgba(0,0,0,${(rnd() * 0.03).toFixed(3)})`; ctx.fillRect(0, (y + 3) % size, size, 1); }
  return { c, height: null, period: p.scale, normalStrength: 0 };
}

/** Pale slabs of stone, each a little different, every row half a slab beside the row before. */
function genPaving(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size), n = 4, u = size / n, joint = (size * (p.groutWidth ?? 0.004)) / (n * p.scale) / 2, base = hexToRgb(p.color), light = mix(base, [255, 250, 236], 0.6), dark = hexToRgb(p.color2 ?? p.color), rnd = dice(7);
  ctx.fillStyle = p.groutColor ?? p.color; ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < n; row++) for (let i = 0; i < n; i++) {
    ctx.fillStyle = rgb(base, [1, 0.97, 1.02, 0.945, 0.99][(i * 3 + row * 2) % 5]);
    const x = (i + (row % 2) / 2) * u;
    for (const at of [x, x - size]) ctx.fillRect(at + joint, row * u + joint, u - 2 * joint, u - 2 * joint);
  }
  for (let i = 0; i < 3400; i++) {
    const r = (0.7 + rnd() * 3.3) * (size / 1024);
    ctx.globalAlpha = 0.05 + rnd() * 0.07; ctx.fillStyle = rgb(rnd() < 0.5 ? dark : light);
    ctx.beginPath(); ctx.ellipse(rnd() * size, rnd() * size, r * 1.8, r, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  return { c, height: null, period: n * p.scale, normalStrength: 0 };
}

/** The face of a door from Najd: five carved boards, painted by hand. Around them there is plain wood, for doors that are wider or higher. */
function genDoor(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size), wide = 1.2, tall = 2.4, wood = hexToRgb(p.color), cream = '#e9d7b4', red = '#a8362a', green = '#3c6b52', board = rgb(mix(wood, [255, 190, 130], 0.12)), rnd = dice(9);
  ctx.scale(size / wide, size / tall); // from here on in metres
  ctx.fillStyle = p.color; ctx.fillRect(0, 0, wide, tall);
  for (let i = 0; i < 360; i++) {
    const x = rnd() * wide;
    ctx.globalAlpha = 0.12; ctx.strokeStyle = rgb(mix(wood, rnd() < 0.5 ? [30, 12, 2] : [205, 140, 95], 0.45)); ctx.lineWidth = 0.001 + rnd() * 0.002;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (rnd() - 0.5) * 0.02, tall); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const n = 5, w = 0.72, gap = 0.075, h = (1.98 - gap * (n - 1)) / n, x = (wide - w) / 2;
  for (let i = 0; i < n; i++) {
    const y = (tall - 1.98) / 2 + i * (h + gap), painted = i % 2 === 0;
    ctx.fillStyle = '#2b1710'; ctx.fillRect(x - 0.008, y - 0.008, w + 0.016, h + 0.016);
    ctx.fillStyle = painted ? red : board; ctx.fillRect(x, y, w, h);
    if (painted) for (let k = 0; k < 6; k++) for (const [edge, down] of [[y, 1], [y + h, -1]] as const) {
      const s = w / 6;
      ctx.fillStyle = k % 2 ? cream : green;
      ctx.beginPath(); ctx.moveTo(x + k * s, edge); ctx.lineTo(x + (k + 1) * s, edge); ctx.lineTo(x + (k + 0.5) * s, edge + down * s); ctx.fill();
    }
    // the rosette: stars with eight points, one in the other
    for (const [share, color] of [[1, cream], [0.82, painted ? board : green], [0.5, cream], [0.3, red]] as const) {
      ctx.fillStyle = color; ctx.beginPath();
      for (let a = 0; a < 16; a++) { const r = h * 0.3 * share * (a % 2 ? 0.72 : 1), t = (a / 8) * Math.PI; ctx.lineTo(x + w / 2 + Math.cos(t) * r, y + h / 2 + Math.sin(t) * r); }
      ctx.fill();
    }
  }
  return { c, height: null, period: wide, tall, centred: true, normalStrength: 0 };
}

/** Bands after the weaving of the Bedouin: triangles, diamonds and plain lines on a coloured ground. */
function genSadu(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size), u = size / 8, black = '#2a2321', white = '#eadfcb', rust = '#b47a55';
  ctx.fillStyle = p.color; ctx.fillRect(0, 0, size, size);
  const line = (y: number, tall: number, color: string): void => { ctx.fillStyle = color; ctx.fillRect(0, y, size, tall); };
  const teeth = (y: number, ground: string, color: string): void => {
    line(y, 0.8 * u, ground); ctx.fillStyle = color;
    for (let x = 0; x < size; x += u) { ctx.beginPath(); ctx.moveTo(x, y + 0.8 * u); ctx.lineTo(x + u / 2, y); ctx.lineTo(x + u, y + 0.8 * u); ctx.fill(); }
  };
  const diamonds = (y: number): void => {
    line(y, 2 * u, black);
    for (let x = u; x < size; x += 2 * u) for (const [share, color] of [[1, white], [0.62, p.color], [0.28, white]] as const) {
      ctx.fillStyle = color; ctx.beginPath();
      ctx.moveTo(x, y + u - u * share); ctx.lineTo(x + u * share, y + u); ctx.lineTo(x, y + u + u * share); ctx.lineTo(x - u * share, y + u); ctx.fill();
    }
  };
  let y = 1.3 * u;
  const band: [number, (y: number) => void][] = [
    [0.25, at => line(at, 0.25 * u, white)], [0.35, at => line(at, 0.35 * u, black)], [0.8, at => teeth(at, black, white)], [0.3, at => line(at, 0.3 * u, rust)], [2, diamonds],
    [0.3, at => line(at, 0.3 * u, rust)], [0.8, at => teeth(at, white, black)], [0.35, at => line(at, 0.35 * u, black)], [0.25, at => line(at, 0.25 * u, white)]];
  for (const [tall, draw] of band) { draw(y); y += tall * u; }
  ctx.fillStyle = black;
  for (let x = u / 2; x < size; x += u) ctx.fillRect(x - 0.18 * u, 0, 0.36 * u, 0.18 * u), ctx.fillRect(x - 0.18 * u, size - 0.18 * u, 0.36 * u, 0.18 * u);
  return { c, height: null, period: p.scale, centred: true, normalStrength: 0 };
}

/** Patterns of long boards, slabs and figures need more points than cloth and plaster. */
const FINE = new Set<Generator>(['planks', 'herringbone', 'paving', 'door', 'sadu']);

export function makeTextures(p: TexParams): TexResult {
  const key = JSON.stringify({ ...p, size: p.size ?? 0 });
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
  const size = p.size ?? (FINE.has(p.generator) ? 1024 : 512);
  let g: Gen;
  switch (p.generator) {
    case 'flat': g = genFlat(p, size, false); break;
    case 'plaster': g = genFlat(p, size, true); break;
    case 'stripes': g = genStripes(p, size); break;
    case 'lattice': g = genLattice(p, size); break;
    case 'planks': g = genPlanks(p, size); break;
    case 'grain': g = genGrain(p, size); break;
    case 'herringbone': g = genHerringbone(p, size); break;
    case 'tiles': g = genTiles(p, size, 'ceramic'); break;
    case 'marble': g = genTiles(p, size, 'marble'); break;
    case 'terrazzo': g = genTiles(p, size, 'terrazzo'); break;
    case 'stone': g = genTiles(p, size, 'stone'); break;
    case 'concrete': g = genConcrete(p, size); break;
    case 'carpet': g = genCarpet(p, size); break;
    case 'fabric': g = genFabric(p, size); break;
    case 'metal': g = genMetal(p, size); break;
    case 'paving': g = genPaving(p, size); break;
    case 'door': g = genDoor(p, size); break;
    case 'sadu': g = genSadu(p, size); break;
    default: g = genFlat(p, size, false);
  }
  const { height, period, tall, centred } = g, res: TexResult = { map: finishMap(g.c), normal: height ? normalFromHeight(height, Math.sqrt(height.length), g.normalStrength) : null, period, tall, centred };
  cache.set(key, res);
  if (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  return res;
}

/** A small picture of a material for the picker. */
export function thumbnail(p: TexParams): string {
  return (makeTextures({ ...p, size: 96 }).map.image as HTMLCanvasElement).toDataURL('image/png');
}
