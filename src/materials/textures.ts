// Procedural textures at physical scale. Each generated image covers one pattern period (metres), so a
// surface whose UVs are in metres gets a consistent tile/plank size whatever its dimensions.
import * as THREE from 'three';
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

export interface TexResult { map: THREE.Texture; normal: THREE.Texture | null; period: number; roughness?: THREE.Texture | null }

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
function mulberry(seed: number) {
  let t = seed >>> 0;
  return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
/** Tileable value noise on a grid of n cells across the image. */
function valueNoise(size: number, n: number, seed: number): Float32Array {
  const rnd = mulberry(seed);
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
type Gen = { c: HTMLCanvasElement; height: Float32Array | null; period: number; normalStrength: number };

function genFlat(p: TexParams, size: number, plasterLike: boolean): Gen {
  const { c, ctx } = canvas(size); const base = hexToRgb(p.color);
  ctx.fillStyle = rgb(base); ctx.fillRect(0, 0, size, size);
  const n = fbm(size, 7, plasterLike ? 5 : 3, plasterLike ? 3 : 8);
  applyNoise(ctx, size, n, plasterLike ? 0.07 : 0.015);
  return { c, height: plasterLike ? n : null, period: p.scale || 1, normalStrength: 1.2 };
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

function drawGrain(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, base: [number, number, number], dark: [number, number, number], seed: number, vertical: boolean) {
  const rnd = mulberry(seed);
  const tone = mix(base, dark, rnd() * 0.5);
  ctx.fillStyle = rgb(tone, 0.94 + rnd() * 0.12); ctx.fillRect(x, y, w, h);
  const lines = Math.max(3, Math.round((vertical ? w : h) / 3));
  ctx.lineWidth = 1;
  for (let i = 0; i < lines; i++) {
    ctx.strokeStyle = rgb(mix(tone, dark, 0.3 + rnd() * 0.5), 0.9 + rnd() * 0.2); ctx.globalAlpha = 0.25 + rnd() * 0.35;
    ctx.beginPath();
    if (vertical) { const gx = x + rnd() * w; ctx.moveTo(gx, y); ctx.bezierCurveTo(gx + (rnd() - 0.5) * 6, y + h * 0.33, gx + (rnd() - 0.5) * 6, y + h * 0.66, gx + (rnd() - 0.5) * 4, y + h); }
    else { const gy = y + rnd() * h; ctx.moveTo(x, gy); ctx.bezierCurveTo(x + w * 0.33, gy + (rnd() - 0.5) * 6, x + w * 0.66, gy + (rnd() - 0.5) * 6, x + w, gy + (rnd() - 0.5) * 4); }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function genPlanks(p: TexParams, size: number): Gen {
  // period: width = 2 plank widths? We keep period square = plankLength (x) and the y period = plankLength too, with
  // rows of plank width; joints staggered by 1/3.
  const w = p.scale, L = p.plankLength ?? Math.max(1, w * 8);
  const period = L;
  const px = size / period; // pixels per metre
  const { c, ctx } = canvas(size);
  const base = hexToRgb(p.color), dark = hexToRgb(p.color2 ?? p.color);
  const height = new Float32Array(size * size).fill(1);
  const rows = Math.ceil(period / w) + 1;
  const rowH = w * px;
  let seed = 1;
  for (let r = -1; r < rows; r++) {
    const y = r * rowH;
    const offset = ((r % 3) + 3) % 3 * (L / 3) * px;
    for (let k = -2; k < 3; k++) {
      const x = k * L * px + offset;
      drawGrain(ctx, x, y, L * px, rowH, base, dark, seed++ + r * 31, false);
      // joints
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x, y, 1.5, rowH); ctx.fillRect(x, y, L * px, 1.5);
    }
  }
  // height: joints low
  const jointPx = Math.max(1, Math.round(0.003 * px));
  for (let r = 0; r <= rows; r++) { const y = Math.round(r * rowH) % size; for (let x = 0; x < size; x++) for (let j = 0; j < jointPx; j++) height[((y + j) % size) * size + x] = 0.3; }
  for (let r = -1; r < rows; r++) { const offset = ((r % 3) + 3) % 3 * (L / 3) * px; for (let k = -2; k < 3; k++) { const x = Math.round(k * L * px + offset); for (let yy = Math.round(r * rowH); yy < Math.round((r + 1) * rowH); yy++) { if (yy < 0 || yy >= size) continue; for (let j = 0; j < jointPx; j++) height[yy * size + (((x + j) % size) + size) % size] = 0.3; } } }
  const n = fbm(size, 5, 3, 12); applyNoise(ctx, size, n, 0.04);
  return { c, height, period, normalStrength: 4 };
}

/** Long, quiet grain without joints: for table tops, fronts and door leaves. */
function genGrain(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size);
  const base = hexToRgb(p.color), dark = hexToRgb(p.color2 ?? p.color);
  ctx.fillStyle = rgb(mix(base, dark, 0.12)); ctx.fillRect(0, 0, size, size);
  const rnd = mulberry(61);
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

function genHerringbone(p: TexParams, size: number): Gen {
  const w = p.scale, L = 2 * w; const period = 3 * w; const px = size / period;
  const { c, ctx } = canvas(size);
  const base = hexToRgb(p.color), dark = hexToRgb(p.color2 ?? p.color);
  const height = new Float32Array(size * size).fill(1);
  let seed = 100;
  const rects: [number, number, number, number][] = [];
  for (let s = -2; s < 3; s++) for (let k = -4; k < 9; k++) {
    rects.push([k * w + s * 3 * w, k * w, L, w]);       // horizontal plank
    rects.push([k * w + L + s * 3 * w, k * w, w, L]);   // vertical plank
  }
  for (const [x, y, rw, rh] of rects) {
    if (x > period + w || y > period + w || x + rw < -w || y + rh < -w) continue;
    drawGrain(ctx, x * px, y * px, rw * px, rh * px, base, dark, seed++, rh > rw);
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(x * px, y * px, rw * px, 1.5); ctx.fillRect(x * px, y * px, 1.5, rh * px);
    const x0 = Math.round(x * px), y0 = Math.round(y * px), x1 = Math.round((x + rw) * px), y1 = Math.round((y + rh) * px);
    for (let xx = x0; xx < x1; xx++) { const xi = ((xx % size) + size) % size; if (y0 >= 0 && y0 < size) height[y0 * size + xi] = 0.3; }
    for (let yy = y0; yy < y1; yy++) { const yi = ((yy % size) + size) % size; if (x0 >= 0 && x0 < size) height[yi * size + x0] = 0.3; }
  }
  const n = fbm(size, 9, 3, 12); applyNoise(ctx, size, n, 0.04);
  return { c, height, period, normalStrength: 4 };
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
    const rnd = mulberry(seed++);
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
      for (let i = 0, q = 0; i < d.length; i += 4, q++) { const k = 0.85 + n[(Math.floor(q / iw) * size + (q % iw)) % n.length] * 0.3; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
      ctx.putImageData(img, Math.max(0, Math.floor(X)), Math.max(0, Math.floor(Y)));
    }
    ctx.restore();
    // bevel
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1; ctx.strokeRect(X + 0.5, Y + 0.5, W - 1, H - 1);
    const x0 = Math.round(X), y0 = Math.round(Y), x1 = Math.round(X + W), y1 = Math.round(Y + H);
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const xi = ((xx % size) + size) % size, yi = ((yy % size) + size) % size; height[yi * size + xi] = style === 'stone' ? 0.85 + 0.15 * rnd() : 1; }
  }
  const n = fbm(size, 21, 3, 8); applyNoise(ctx, size, n, style === 'stone' ? 0.08 : style === 'marble' ? 0.02 : 0.03);
  return { c, height, period, normalStrength: style === 'stone' ? 5 : 3 };
}

function genConcrete(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size); const base = hexToRgb(p.color), c2 = hexToRgb(p.color2 ?? p.color);
  ctx.fillStyle = rgb(base); ctx.fillRect(0, 0, size, size);
  const n = fbm(size, 31, 5, 3); applyNoise(ctx, size, n, 0.12);
  const rnd = mulberry(77); ctx.fillStyle = rgb(c2, 0.8);
  for (let i = 0; i < 120; i++) { ctx.globalAlpha = 0.25 + rnd() * 0.4; ctx.beginPath(); ctx.arc(rnd() * size, rnd() * size, 0.5 + rnd() * 2, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
  return { c, height: n, period: p.scale, normalStrength: 1.5 };
}

function genCarpet(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size); const base = hexToRgb(p.color);
  ctx.fillStyle = rgb(base); ctx.fillRect(0, 0, size, size);
  const n = valueNoise(size, 128, 5); applyNoise(ctx, size, n, 0.14);
  const n2 = fbm(size, 8, 2, 32); applyNoise(ctx, size, n2, 0.04);
  return { c, height: n, period: p.scale, normalStrength: 1.6 };
}

function genFabric(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size); const base = hexToRgb(p.color);
  ctx.fillStyle = rgb(base); ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size); const d = img.data; const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const weave = ((x % 6 < 3) !== (y % 6 < 3)) ? 1.06 : 0.94; const i = (y * size + x) * 4;
    d[i] *= weave; d[i + 1] *= weave; d[i + 2] *= weave; h[y * size + x] = weave > 1 ? 1 : 0.6;
  }
  ctx.putImageData(img, 0, 0);
  const n = fbm(size, 17, 2, 48); applyNoise(ctx, size, n, 0.045);
  return { c, height: h, period: p.scale, normalStrength: 0.5 };
}

function genMetal(p: TexParams, size: number): Gen {
  const { c, ctx } = canvas(size); const base = hexToRgb(p.color);
  ctx.fillStyle = rgb(base); ctx.fillRect(0, 0, size, size);
  const rnd = mulberry(99);
  for (let y = 0; y < size; y++) { ctx.fillStyle = `rgba(255,255,255,${(rnd() * 0.08).toFixed(3)})`; ctx.fillRect(0, y, size, 1); ctx.fillStyle = `rgba(0,0,0,${(rnd() * 0.08).toFixed(3)})`; ctx.fillRect(0, (y + 3) % size, size, 1); }
  return { c, height: null, period: p.scale, normalStrength: 0 };
}

export function makeTextures(p: TexParams): TexResult {
  const key = JSON.stringify({ ...p, size: p.size ?? 0 });
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
  const size = p.size ?? 512;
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
    default: g = genFlat(p, size, false);
  }
  const res: TexResult = { map: finishMap(g.c), normal: g.height ? normalFromHeight(g.height, size, g.normalStrength) : null, period: g.period };
  cache.set(key, res);
  if (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  return res;
}

/** A small picture of a material for the picker. */
export function thumbnail(p: TexParams): string {
  return (makeTextures({ ...p, size: 96 }).map.image as HTMLCanvasElement).toDataURL('image/png');
}
