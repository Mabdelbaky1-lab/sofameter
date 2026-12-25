// "All materials": the whole library by kind, with a search, favourites, own pictures, and the numbers of the material that is chosen.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { newGesture } from '../../core/store.ts';
import { STYLES } from '../../design/styles.ts';
import type { FurnitureItem, SurfaceAssignment } from '../../design/types.ts';
import { catalogById, partNames } from '../../furniture/catalog.ts';
import type { Surface } from '../../geometry/surfaces.ts';
import { categoryNames, materialsById, type MaterialDef, type SurfaceKind } from '../../materials/library.ts';
import { cm } from '../../units.ts';
import { home, usePage } from '../state.ts';
import { Button, Icon, Row, Sheet, useLang, useSay } from '../ui.tsx';
import { usualOf } from './colours.ts';
import { desk } from './desk.ts';
import { readPicture, type Lies } from './own.ts';
import { FileRow, tellRefused } from './OwnThings.tsx';
import { colourOf, groupsFor, kindOf, withMaterial } from './paint.ts';
import { Star } from './Star.tsx';
import { Swatch } from './Swatch.tsx';
import { Tuner } from './Tuner.tsx';

type OnPaint = (paint: SurfaceAssignment | null, gesture?: string) => void;

interface SurfaceMaterialsProps { surface: Surface; name: string; paint: SurfaceAssignment; onPaint: OnPaint }

export function SurfaceMaterials({ surface, name, paint, onPaint }: SurfaceMaterialsProps) {
  const say = useSay(), lang = useLang(), kind = kindOf(surface);
  return (
    <Materials name={name} kind={kind} paint={paint} lies="surface" width={1} onPaint={onPaint}>
      <h3>{say('paint.style')}</h3>
      <div className="kinds">{STYLES.map(({ id, names }) => <button key={id} type="button" onClick={() => { home.getState().applyStyle(id); }}>{names[lang]}</button>)}</div>
    </Materials>
  );
}

/** Half as high as wide or less: such a body is seen from above. */
const FLAT = 0.5;

export function PartMaterials({ item, part }: { item: FurnitureItem; part: string }) {
  const lang = useLang(), usual = usualOf(item).get(part)!, { size } = item;
  const [largest] = catalogById.get(item.catalogId)!.build(size).filter(body => body.part === part).sort((a, b) => b.w * b.h * b.d - a.w * a.h * a.d);
  const paint = (next: SurfaceAssignment | null, gesture?: string): void => { home.getState().paintPart(item.id, part, next, { gesture }); };
  return <Materials name={partNames[part]?.[lang] ?? part} kind="furniture" paint={item.materials?.[part] ?? { materialId: usual }} lies={largest.h < FLAT * Math.min(largest.w, largest.d) ? 'top' : 'front'} width={largest.w} onPaint={paint} />;
}

interface MaterialsProps {
  /** What gets the material. */
  name: string;
  kind: SurfaceKind;
  paint: SurfaceAssignment;
  /** For an own picture: how it lies there, and how wide it is at first, in metres. */
  lies: Lies;
  width: number;
  /** null: back to how it was at first. */
  onPaint: OnPaint;
  children?: ReactNode;
}

function Materials({ name, kind, paint, lies, width, onPaint, children }: MaterialsProps) {
  const say = useSay(), lang = useLang(), [text, setText] = useState(''), back = useRef<HTMLButtonElement>(null), favourites = usePage(s => s.settings.favourites.materials);
  const groups = groupsFor(kind, text), chosen = materialsById.get(paint.materialId)!, kept = groups.flatMap(g => g.materials).filter(m => favourites.includes(m.id));
  const close = (): void => { desk.setState({ materials: null }); };
  useEffect(() => { back.current!.focus({ preventScroll: true }); }, []);

  const choose = async (file: File): Promise<void> => {
    try { onPaint({ materialId: 'custom-image', textureAssetId: (await readPicture(file, lies)).id, textureSize: cm(width) / 100 }); } catch (problem) { tellRefused(problem); }
  };
  const tiles = (materials: readonly MaterialDef[]) => (
    <div className="floors">
      {materials.map(def => <button key={def.id} type="button" aria-pressed={def === chosen} onClick={() => { onPaint(withMaterial(paint, def.id), newGesture()); }}><Swatch def={def} color={def === chosen ? colourOf(paint) : undefined} /><span>{def.names[lang]}</span></button>)}
    </div>
  );
  return (
    <Sheet
      title={`${say('paint.more')}: ${name}`} at="end" look="paint materials" onClose={close}
      head={
        <div className="head">
          <button ref={back} type="button" className="tb" onClick={close}><Icon name="next" back />{say('paint.more')}</button>
          <Button icon="close" name={say('furnish.close')} onClick={() => { home.getState().select(null); }} />
        </div>
      }
    >
      <p className="tip">{name}</p>
      <label className="find"><Icon name="find" /><input type="search" enterKeyHint="search" autoComplete="off" aria-label={say('paint.find')} placeholder={say('paint.find')} value={text} onChange={e => { setText(e.target.value); }} /></label>
      {!text.trim() && (
        <>
          <div className="now"><Swatch def={chosen} color={colourOf(paint)} /><h3>{chosen.names[lang]}</h3>{chosen.generator !== 'custom' && <Star of="materials" id={chosen.id} name={chosen.names[lang]} />}</div>
          <Tuner paint={paint} onPaint={onPaint} />
          <FileRow kind="picture" words="paint.image" onFile={file => { void choose(file); }} />
          <Row icon="undo" onClick={() => { onPaint(null); }}>{say('paint.back')}</Row>
          {kept.length > 0 && <><h3>{say('fav.only')}</h3>{tiles(kept)}</>}
        </>
      )}
      {groups.map(({ category, materials }) => <div key={category}><h3>{categoryNames[category][lang]}</h3>{tiles(materials)}</div>)}
      <p className="tip" role="status">{!groups.length && say('furnish.none')}</p>
      {!text.trim() && children}
    </Sheet>
  );
}
