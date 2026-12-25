// Looks into a 3D model file before it is loaded. No three.js in here.
//
// A model may name pictures on other computers. Loading them would tell a stranger that this page is open, so only
// models that carry everything inside are accepted.

export type GlbProblem = 'not-a-model' | 'outside-files' | 'compressed' | 'too-heavy';

/** 25 MB and two million points: far more than a piece of furniture needs. */
export const GLB_LIMITS = { bytes: 25_000_000, points: 2_000_000 };
const COMPRESSED = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_texture_basisu'];

/** null when the file can be loaded. */
export function checkGlb(buffer: ArrayBuffer): GlbProblem | null {
  if (buffer.byteLength > GLB_LIMITS.bytes) return 'too-heavy';
  if (buffer.byteLength < 20) return 'not-a-model';
  const view = new DataView(buffer);
  const length = view.getUint32(12, true);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(16, true) !== 0x4e4f534a || 20 + length > buffer.byteLength) return 'not-a-model';
  let json: Record<string, unknown>;
  try { json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, length))); } catch { return 'not-a-model'; }
  if (typeof json !== 'object' || json === null) return 'not-a-model';
  const list = (key: string): Record<string, unknown>[] => (Array.isArray(json[key]) ? (json[key] as unknown[]).filter((e): e is Record<string, unknown> => typeof e === 'object' && e !== null) : []);
  for (const entry of [...list('images'), ...list('buffers')]) {
    if (entry.uri !== undefined && (typeof entry.uri !== 'string' || !/^data:/i.test(entry.uri))) return 'outside-files';
  }
  const needed = Array.isArray(json.extensionsRequired) ? json.extensionsRequired : [];
  if (needed.some(e => COMPRESSED.includes(String(e)))) return 'compressed';
  const points = list('accessors').reduce((sum, a) => sum + (typeof a.count === 'number' && a.count > 0 ? a.count : 0), 0);
  if (points > GLB_LIMITS.points) return 'too-heavy';
  return list('meshes').length ? null : 'not-a-model';
}

/** The bytes in a data URL such as "data:model/gltf-binary;base64,…". */
export function bytesOf(dataUrl: string): ArrayBuffer {
  const raw = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes.buffer;
}
