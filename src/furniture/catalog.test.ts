import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS, materialsById } from '../materials/library.ts';
import { STYLES } from '../design/styles.ts';
import { CATALOG, partNames, partsOf, type Prim } from './catalog.ts';

test('every piece of furniture has names, known materials and known parts', () => {
  const ids = new Set<string>();
  for (const item of CATALOG) {
    assert.ok(!ids.has(item.id), `${item.id} is there twice`); ids.add(item.id);
    assert.ok(item.names.en && /[\u0600-\u06ff]/.test(item.names.ar), `${item.id} needs both names`);
    for (const p of item.build(item.size)) assert.ok(materialsById.has(p.mat), `${item.id} uses the unknown material ${p.mat}`);
    for (const part of partsOf(item)) assert.ok(partNames[part], `the part ${part} of ${item.id} has no name`);
    assert.ok(item.size.every(v => Math.abs(v * 100 - Math.round(v * 100)) < 1e-9), `${item.id}: whole centimetres`);
    if (item.stand === 'wall') assert.ok(item.mount !== undefined, `${item.id} needs a usual height`);
  }
});

/** Width, height and depth that a turned body takes up (rotation order YXZ, as in geometry/bodies.ts). */
function spread({ type, w, h, d, turn }: Prim): Pick<Prim, 'w' | 'h' | 'd'> {
  if (!turn) return { w, h, d };
  const [[cx, sx], [cy, sy], [cz, sz]] = turn.map(a => [Math.cos(a), Math.sin(a)]);
  const rows = [[cy * cz + sy * sx * sz, cz * sy * sx - cy * sz, cx * sy], [cx * sz, cx * cz, -sx], [cy * sx * sz - cz * sy, sy * sz + cy * cz * sx, cy * cx]];
  const [x, y, z] = rows.map(r => { const parts = [r[0] * w, r[1] * h, r[2] * d].map(Math.abs); return type === 'ball' ? Math.hypot(...parts) : parts[0] + parts[1] + parts[2]; });
  return { w: x, h: y, d: z };
}

test('every piece stays inside the size it says it has, also when it is made larger', () => {
  const slack = 0.06;
  // splashback and tap stand above the worktop on purpose
  const above: Record<string, number> = { 'base-cabinet-wide': 0.6, vanity: 0.2 };
  for (const item of CATALOG) for (const k of item.resizable ? [1, 1.4] : [1]) {
    const [w, h, d] = item.size.map(v => v * k) as [number, number, number];
    for (const body of item.build([w, h, d])) {
      const p = { ...body, ...spread(body) };
      const where = `${item.id} × ${k}, part ${p.part}`;
      assert.ok(Math.abs(p.x) + p.w / 2 <= w / 2 + slack, `${where}: too wide`);
      if (item.stand === 'ceiling') assert.ok(p.y + p.h / 2 <= 0.001 && p.y - p.h / 2 >= -h - slack, `${where}: hangs wrong`);
      else assert.ok(p.y - p.h / 2 >= -0.001 && p.y + p.h / 2 <= h + (above[item.id] ?? slack), `${where}: too high or below the floor`);
      const [z0, z1] = [p.z - p.d / 2, p.z + p.d / 2];
      if (item.stand === 'wall') assert.ok(z0 >= -0.03 && z1 <= d + slack, `${where}: not at the wall`);
      else assert.ok(z0 >= -d / 2 - slack && z1 <= d / 2 + slack, `${where}: too deep`);
    }
  }
});

test('every material has both names, a colour and a place where it can be used or is used', () => {
  const used = new Set(CATALOG.flatMap(i => i.build(i.size).map(p => p.mat)));
  for (const m of MATERIALS) {
    assert.match(m.color, /^#[0-9a-f]{6}$/); if (m.color2) assert.match(m.color2, /^#[0-9a-f]{6}$/);
    assert.ok(m.names.en && /[\u0600-\u06ff]/.test(m.names.ar), `${m.id} needs both names`);
    assert.ok(m.suits.length || used.has(m.id), `${m.id} is never used`);
  }
  for (const s of STYLES) {
    for (const id of [s.ceiling, ...Object.values(s.floors)]) assert.ok(materialsById.has(id), `${s.id}: ${id}`);
    for (const w of Object.values(s.walls)) assert.ok(materialsById.has(w.materialId), `${s.id}: ${w.materialId}`);
  }
});
