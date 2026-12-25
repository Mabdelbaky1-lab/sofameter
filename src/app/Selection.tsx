// What can be done with the thing that is selected: a piece of furniture, a wall, a floor, a door, a window, a fixture.
import { useEffect, useMemo, useRef, useState } from 'react';
import { isPicture } from '../design/file.ts';
import { clashes } from '../design/place.ts';
import type { SurfaceAssignment } from '../design/types.ts';
import { usualMaterial } from '../design/styles.ts';
import { itemName } from '../export/list.ts';
import { catalogById, partNames, partsOf } from '../furniture/catalog.ts';
import { surfaceName, surfacesOf, type Surface } from '../geometry/surfaces.ts';
import { materialThumb, resolve } from '../materials/build.ts';
import { MATERIALS, categoryNames, materialsById, type MaterialCategory, type SurfaceKind } from '../materials/library.ts';
import { moveOpening, remove, setDoor, setWindow, turnFixture } from '../plan/edit.ts';
import { oppositeSide } from '../plan/outline.ts';
import { wallSpot } from '../plan/snap.ts';
import { LIMITS, type DoorKind } from '../plan/types.ts';
import { cm, currencyName } from '../units.ts';
import { newGesture } from '../core/store.ts';
import { base64, change } from './Panels.tsx';
import { home, say, useApp, useHome, useWords, words } from './state.ts';
import { Choice, Icon, NumberField, TextField } from './ui.tsx';
import { showSelected } from './Viewport.tsx';

export function Selection() {
  const selection = useHome(s => s.selection), tab = useApp(s => s.tab), mode = useApp(s => s.mode), home_ = useHome(s => s.home), lang = useApp(s => s.settings.lang), w = useWords();
  useEffect(showSelected, [selection?.kind, selection?.id, mode]);
  if (!selection) return null;
  const surface = selection.kind === 'surface' ? surfacesOf(home_).get(selection.id) : undefined, item = selection.kind === 'furniture' ? home.getState().design.furniture.find(f => f.id === selection.id) : undefined;
  // while the rooms are being changed, the panel of the rooms shows the room itself
  if ((!surface && !item) || (tab === 'rooms' && surface?.room && !surface.owner)) return null;
  const title = surface ? surfaceName(home_, surface, lang) : itemName(item!, lang);
  return (
    <aside className="selection" aria-label={title}>
      <header><h2><bdi>{title}</bdi></h2><button type="button" className="icon-button" aria-label={w.close} onClick={() => home.getState().select(null)}><Icon name="close" /></button></header>
      <div className="panel-body">{surface ? <SurfaceBody surface={surface} key={surface.id} /> : <ItemBody id={selection.id} key={selection.id} />}</div>
    </aside>
  );
}

function ItemBody({ id }: { id: string }) {
  const w = useWords(), lang = useApp(s => s.settings.lang), item = useHome(s => s.design.furniture.find(f => f.id === id)), items = useHome(s => s.design.furniture), home_ = useHome(s => s.home), currency = useHome(s => s.design.currency);
  const parts = useMemo(() => (item ? partsOf(catalogById.get(item.catalogId)!) : []), [item?.catalogId]), [part, setPart] = useState(parts[0]);
  if (!item) return null;
  const s = home.getState(), def = catalogById.get(item.catalogId)!, unit = lang === 'ar' ? 'سم' : 'cm', size = (k: 0 | 1 | 2) => (v: number) => { const next = [...item.size] as typeof item.size; next[k] = v / 100; s.changeFurniture(id, { size: next }); };
  const usual = def.build(item.size).find(p => p.part === part)?.mat ?? 'paint-white', shown = parts.includes(part) ? part : parts[0];
  return <>
    {clashes(item, items, home_).length > 0 && <p className="note strong">{w.inTheWay}</p>}
    <div className="fields">
      <NumberField label={w.width} unit={unit} value={cm(item.size[0])} min={1} max={1200} onChange={size(0)} />
      <NumberField label={w.depth} unit={unit} value={cm(item.size[2])} min={1} max={1200} onChange={size(2)} />
      <NumberField label={w.height} unit={unit} value={cm(item.size[1])} min={1} max={1200} onChange={size(1)} />
      {def.stand !== 'wall' && <NumberField label={w.angle} unit="°" value={Math.round(item.rotationY)} min={-360} max={360} step={15} onChange={rotationY => s.changeFurniture(id, { rotationY })} />}
      {def.stand === 'wall' && <NumberField label={w.above} unit={unit} value={cm(item.position[1])} min={0} max={590} onChange={v => s.changeFurniture(id, { position: [item.position[0], v / 100, item.position[2]] })} />}
      <NumberField label={w.price} unit={currencyName(currency, lang)} value={item.price ?? 0} min={0} max={1e7} onChange={v => s.changeFurniture(id, { price: v || undefined })} />
    </div>
    <div className="buttons">
      {def.stand !== 'wall' && <button type="button" className="button" onClick={() => s.changeFurniture(id, { rotationY: item.rotationY + 90 })}>{w.turn}</button>}
      <button type="button" className="button" onClick={() => s.copyFurniture(id)}>{w.copy}</button>
      <button type="button" className="button" aria-pressed={!!item.locked} onClick={() => s.changeFurniture(id, { locked: item.locked ? undefined : true })}>{item.locked ? w.unlock : w.lock}</button>
      {def.light && <button type="button" className="button" aria-pressed={item.light?.on ?? true} onClick={() => s.toggleLamp(id)}>{w.lampOn}</button>}
      <button type="button" className="button danger" onClick={() => s.removeFurniture([id])}>{w.remove}</button>
    </div>
    <TextField label={w.name} value={item.name ?? ''} placeholder={def.names[lang]} onChange={v => s.changeFurniture(id, { name: v.trim() || undefined })} />
    <TextField label={w.note} value={item.notes ?? ''} onChange={v => s.changeFurniture(id, { notes: v.trim() || undefined })} />
    {!item.modelId && <>
      <div className="chips" role="group" aria-label={w.parts}>{parts.map(p => <button key={p} type="button" aria-pressed={p === shown} onClick={() => setPart(p)}>{partNames[p]?.[lang] ?? p}</button>)}</div>
      <MaterialPicker key={shown} value={item.materials?.[shown]} usual={usual} kind="furniture" onChange={(paint, gesture) => s.paintPart(id, shown, paint, { gesture })} />
    </>}
  </>;
}

function SurfaceBody({ surface }: { surface: Surface }) {
  const w = useWords(), lang = useApp(s => s.settings.lang), plan = useHome(s => s.plan), home_ = useHome(s => s.home), open = useHome(s => s.design.openDoors), paint = useHome(s => s.design.surfaces[surface.id]);
  const s = home.getState(), unit = lang === 'ar' ? 'سم' : 'cm', id = surface.owner ?? '', door = plan.doors.find(d => d.id === id), pane = plan.windows.find(x => x.id === id), fixture = plan.fixtures.find(f => f.id === id), opening = door ?? pane;
  const width = opening ? Math.abs(opening.to[0] - opening.from[0]) + Math.abs(opening.to[1] - opening.from[1]) : 0;
  const setWidth = (v: number): void => { const spot = opening && wallSpot(plan, [(opening.from[0] + opening.to[0]) / 2, (opening.from[1] + opening.to[1]) / 2], v, { moving: id, outside: !!pane }); if (spot) change(moveOpening(plan, id, spot)); else say({ title: words().refused }); };
  const kind: SurfaceKind = surface.type === 'glass' ? 'glass' : surface.type === 'wall' || surface.type === 'outside' ? 'wall' : surface.type === 'floor' ? 'floor' : surface.type === 'ceiling' ? 'ceiling' : 'furniture';
  const siblings = surface.type === 'wall' ? home_.roomsById.get(surface.room!)!.walls.map(f => f.id) : null;
  return <>
    {door && <>
      {door.kind !== 'open' && <div className="buttons"><button type="button" className="button main" onClick={() => s.toggleDoor(id)}>{open.includes(id) ? w.closeDoor : w.openDoor}</button></div>}
      <Choice<DoorKind> label={w.kind} value={door.kind} options={[['swing', w.swing], ['slide', w.slide], ['open', w.open]]} onChange={k => { if (change(setDoor(plan, id, { kind: k }))) s.select({ kind: 'surface', id: `${id}.${k === 'slide' ? 'glass' : 'leaf'}` }); }} />
      <div className="fields"><NumberField label={w.width} unit={unit} value={width} min={LIMITS.doorWidth[0]} max={LIMITS.doorWidth[1]} onChange={setWidth} /><NumberField label={w.height} unit={unit} value={door.height} min={LIMITS.doorHeight[0]} max={LIMITS.doorHeight[1]} onChange={height => change(setDoor(plan, id, { height }))} /></div>
      {door.kind === 'swing' && <div className="buttons"><button type="button" className="button" onClick={() => change(setDoor(plan, id, { hinge: door.hinge === 'from' ? 'to' : 'from' }))}>{w.otherHinge}</button><button type="button" className="button" onClick={() => change(setDoor(plan, id, { opens: oppositeSide[door.opens] }))}>{w.otherWay}</button></div>}
    </>}
    {pane && <div className="fields"><NumberField label={w.width} unit={unit} value={width} min={30} max={1000} onChange={setWidth} /><NumberField label={w.sill} unit={unit} value={pane.sill} min={0} max={500} onChange={sill => change(setWindow(plan, id, { sill }))} /><NumberField label={w.top} unit={unit} value={pane.top} min={30} max={600} onChange={top => change(setWindow(plan, id, { top }))} /></div>}
    {fixture && <div className="buttons"><button type="button" className="button" onClick={() => change(turnFixture(plan, id))}>{w.turn}</button></div>}
    {(opening || fixture) && <div className="buttons"><button type="button" className="button danger" onClick={() => change(remove(plan, [id]))}>{w.remove}</button></div>}
    {surface.editable && <MaterialPicker value={paint} usual={usualMaterial(home_, surface)} kind={kind} onChange={(p, gesture) => s.paintSurfaces([surface.id], p, { gesture })} />}
    {siblings && <div className="buttons"><button type="button" className="button" onClick={() => s.paintSurfaces(siblings, paint ?? { materialId: usualMaterial(home_, surface) })}>{w.wholeRoom}</button></div>}
  </>;
}

function MaterialPicker({ value, usual, kind, onChange }: { value: SurfaceAssignment | undefined; usual: string; kind: SurfaceKind; onChange: (paint: SurfaceAssignment | null, gesture?: string) => void }) {
  const w = useWords(), lang = useApp(s => s.settings.lang), now = resolve(value, usual), chooser = useRef<HTMLInputElement>(null), gesture = useRef('');
  const fitting = MATERIALS.filter(m => m.suits.includes(kind) && m.generator !== 'custom'), groups = [...new Set(fitting.map(m => m.category))], [group, setGroup] = useState<MaterialCategory>(groups.includes(now.def.category) ? now.def.category : groups[0]);
  const patterned = ['tiles', 'planks', 'herringbone', 'stone', 'marble', 'terrazzo', 'lattice', 'stripes'].includes(now.def.generator), unit = lang === 'ar' ? 'سم' : 'cm';
  const picture = async (file: File): Promise<void> => {
    const url = file.size <= 8e6 ? `data:${file.type};base64,${await base64(file)}` : '';
    if (!isPicture(url)) { say({ title: words().pictureBad }); return; }
    onChange({ materialId: 'custom-image', textureAssetId: home.getState().addPicture(url), textureSize: 1 });
  };
  return (
    <section className="section materials">
      <h3>{w.material}</h3>
      <div className="chips" role="group" aria-label={w.material}>{groups.map(g => <button key={g} type="button" aria-pressed={g === group} onClick={() => setGroup(g)}>{categoryNames[g][lang]}</button>)}</div>
      <div className="swatches">{fitting.filter(m => m.category === group).map(m => {
        const thumb = materialThumb(m);
        return <button key={m.id} type="button" title={m.names[lang]} aria-label={m.names[lang]} aria-pressed={m.id === now.def.id} style={{ backgroundColor: m.color, backgroundImage: thumb ? `url(${thumb})` : undefined }} onClick={() => onChange({ materialId: m.id })} />;
      })}</div>
      <p className="note"><bdi>{(materialsById.get(now.def.id) ?? now.def).names[lang]}</bdi></p>
      <div className="fields">
        {now.def.generator !== 'custom' && <div className="field"><label htmlFor="paint-colour">{w.color}</label><input id="paint-colour" type="color" value={now.color} onPointerDown={() => { gesture.current = newGesture(); }} onChange={e => onChange({ ...(value ?? { materialId: usual }), color: e.target.value }, gesture.current || (gesture.current = newGesture()))} onBlur={() => { gesture.current = ''; }} /></div>}
        {patterned && <NumberField label={w.tileSize} unit={unit} value={Math.round(now.scale * 1000) / 10} step={0.5} min={2} max={300} onChange={v => onChange({ ...(value ?? { materialId: usual }), scale: v / 100 })} />}
        {now.def.generator === 'custom' && <NumberField label={w.pictureWidth} unit={unit} value={cm(now.pictureWidth)} min={5} max={2000} onChange={v => onChange({ ...value!, textureSize: v / 100 })} />}
      </div>
      <div className="buttons">
        {value && <button type="button" className="button" onClick={() => onChange(null)}>{w.usual}</button>}
        {kind !== 'glass' && <button type="button" className="button" onClick={() => chooser.current?.click()}>{w.ownPicture}</button>}
        <input ref={chooser} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void picture(f); e.target.value = ''; }} />
      </div>
    </section>
  );
}
