// The home as a picture, as a drawing with all sizes, as a list for a spreadsheet and as a 3D model.
import { planDrawing } from '../../export/drawing.ts';
import { download, fileName, toModel, toPng } from '../../export/download.ts';
import { furnitureList } from '../../export/list.ts';
import { bytesOf } from '../../furniture/glb.ts';
import { home, homeTitle, page, tell, tellNoPicture, view } from '../state.ts';

export type Format = 'picture' | 'drawing' | 'list' | 'model';
const ENDINGS: Record<Format, string> = { picture: 'png', drawing: 'plan.png', list: 'csv', model: 'glb' };

async function make(format: Format): Promise<Blob> {
  const { home: built, design } = home.getState(), { studio } = view, { lang } = page.getState().settings;
  if (format === 'model') return toModel(studio!);
  if (format === 'list') return new Blob([furnitureList(built, design, lang)], { type: 'text/csv;charset=utf-8' });
  if (format === 'picture' && studio) return new Blob([bytesOf(await studio.still(2400, 1500, 'image/png'))], { type: 'image/png' });
  // without 3D the picture is the drawing that stands on the page, too
  return toPng(planDrawing(built, design, { lang, sizes: format === 'drawing' }));
}

/** A picture can take a slow phone some seconds, and nobody wants it twice. */
const making = new Set<Format>();

/** The file goes to the downloads. The page says so at once, and also when it did not work. */
export async function saveAs(format: Format): Promise<void> {
  const s = home.getState(), { lang } = page.getState().settings;
  if (!s.home.rooms.length) { tell({ key: 'mode.first', tone: 'wrong' }); return; }
  if (format === 'model' && !view.studio) { tellNoPicture(); return; }
  if (making.has(format)) return;
  making.add(format);
  tell({ key: 'save.done', tone: 'said' });
  try {
    download(fileName(homeTitle(s, lang), ENDINGS[format]), await make(format));
  } catch {
    tell({ key: 'save.failed', tone: 'wrong' });
  } finally {
    making.delete(format);
  }
}
