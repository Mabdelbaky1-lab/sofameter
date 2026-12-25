// The four panels: homes, rooms, furniture, look.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { StoredHome } from '../core/storage.ts';
import { freshItem } from '../core/store.ts';
import type { FurnitureItem, TimeOfDay } from '../design/types.ts';
import { STYLES } from '../design/styles.ts';
import { download, fileName, toModel, toPng } from '../export/download.ts';
import { planDrawing } from '../export/drawing.ts';
import { itemDrawing } from '../export/itemDrawing.ts';
import { furnitureList } from '../export/list.ts';
import { CATALOG, furnitureCategories, type FurnitureCategory } from '../furniture/catalog.ts';
import { bytesOf } from '../furniture/glb.ts';
import { measureModel } from '../furniture/ownModel.ts';
import { homeOf } from '../plan/derive.ts';
import { addFixture, remove, resizeRoom, setHome, setRoom, setStart, type Edit } from '../plan/edit.ts';
import type { Room } from '../plan/home.ts';
import { FIXTURE_KINDS, LIMITS, ROOM_USES, type PlanRoom, type RoomUse } from '../plan/types.ts';
import { fixtureNames, useNames } from '../plan/words.ts';
import { SAMPLES, openSample } from '../samples/index.ts';
import type { Quality } from '../scene/studio.ts';
import { placeItem } from '../design/place.ts';
import { cm, number, roomSize } from '../units.ts';
import { app, deleteStored, home, homeTitle, lines, listHomes, openFile, openStored, saveFile, say, set, setMode, setSettings, startNew, startSample, useApp, useHome, useWords, view, words, type Tab } from './state.ts';
import { Choice, Icon, NumberField, Section, SelectField, TextField } from './ui.tsx';

export const TABS: [Tab, 'home' | 'rooms' | 'sofa' | 'look'][] = [['homes', 'home'], ['rooms', 'rooms'], ['furniture', 'sofa'], ['look', 'look']];

export function Panel({ tab }: { tab: Tab }) {
  const w = useWords();
  return (
    <aside className="panel" data-covers="" aria-label={w[tab]}>
      <header><h2>{w[tab]}</h2><button type="button" className="icon-button" aria-label={w.close} onClick={() => set({ tab: null, tool: null })}><Icon name="close" /></button></header>
      <div className="panel-body">{{ homes: <Homes />, rooms: <Rooms />, furniture: <Furniture />, look: <Look /> }[tab]}</div>
    </aside>
  );
}

const svgUrl = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
/** Takes over a changed plan, or says in plain words why it does not work. */
export function change(edit: Edit | null): boolean {
  const result = home.getState().editPlan(edit);
  if (!result.ok) say({ title: words().refused, lines: lines(result.issues.filter(i => i.level === 'error'), edit!.plan, 2) });
  return result.ok;
}

// --- homes -----------------------------------------------------------------------------------------------------------

function Homes() {
  const w = useWords(), lang = useApp(s => s.settings.lang), stamp = useApp(s => s.homes), open = useHome(s => s.open), plan = useHome(s => s.plan), designs = useHome(s => s.designs), active = useHome(s => s.active);
  const [stored, setStored] = useState<Pick<StoredHome, 'id' | 'name' | 'updatedAt'>[]>([]), [busy, setBusy] = useState(false), chooser = useRef<HTMLInputElement>(null);
  useEffect(() => { listHomes().then(setStored, () => setStored([])); }, [stamp, open.id]);
  const samples = useMemo(() => SAMPLES.map(s => { const f = openSample(s.id); return { ...s, picture: svgUrl(planDrawing(homeOf(f.plan), f.designs[0], { lang, names: false })) }; }), [lang]);
  const title = homeTitle({ plan, open }), s = home.getState;
  const make = async (run: () => Promise<void> | void): Promise<void> => { setBusy(true); try { await run(); } finally { setBusy(false); } };
  return <>
    <TextField label={w.name} value={plan.name} placeholder={title} onChange={name => change(setHome(plan, { name }))} />
    <div className="buttons">
      <button type="button" className="button" onClick={saveFile}>{w.saveFile}</button>
      <button type="button" className="button" onClick={() => chooser.current?.click()}>{w.openFile}</button>
      <button type="button" className="button" onClick={startNew}>{w.newHome}</button>
      <input ref={chooser} type="file" accept=".json,application/json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void openFile(f); e.target.value = ''; }} />
    </div>
    <p className="note">{w.private}</p>
    <Section title={w.samples}>
      <div className="cards">{samples.map(x => <button key={x.id} type="button" className="card" aria-pressed={open.sample === x.id} onClick={() => startSample(x.id)}><img src={x.picture} alt="" /><strong>{x.names[lang]}</strong><span>{x.hint[lang]}</span></button>)}</div>
    </Section>
    {stored.length > 0 && <Section title={w.mine}>
      <ul className="list">{stored.map(h => <li key={h.id}>
        <button type="button" aria-pressed={h.id === open.id} onClick={() => void openStored(h.id)}><bdi>{h.name || w.myHome}</bdi><small>{new Date(h.updatedAt).toLocaleString(lang === 'ar' ? 'ar-u-nu-latn-ca-gregory' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</small></button>
        <button type="button" className="icon-button" aria-label={`${w.remove}: ${h.name || w.myHome}`} onClick={() => { if (window.confirm(w.deleteHome)) void deleteStored(h.id); }}><Icon name="close" /></button>
      </li>)}</ul>
    </Section>}
    <Section title={w.designs}>
      <ul className="list">{designs.map((d, i) => <li key={d.id}>
        <button type="button" aria-pressed={d.id === active} onClick={() => s().switchDesign(d.id)}><bdi>{d.name || w.design(i + 1)}</bdi></button>
        {designs.length > 1 && <button type="button" className="icon-button" aria-label={`${w.remove}: ${d.name || w.design(i + 1)}`} onClick={() => s().removeDesign(d.id)}><Icon name="close" /></button>}
      </li>)}</ul>
      <div className="buttons"><button type="button" className="button" onClick={() => s().addDesign('', true)}>{w.addDesign}</button><button type="button" className="button" onClick={() => s().addDesign('', false)}>{w.emptyDesign}</button></div>
    </Section>
    <Section title={w.export}>
      <div className="buttons" aria-busy={busy}>
        <button type="button" className="button" onClick={() => void make(async () => download(fileName(title, 'png'), new Blob([bytesOf(view.studio!.snapshot(2400, 1500))], { type: 'image/png' })))}>{w.picture}</button>
        <button type="button" className="button" onClick={() => void make(async () => download(fileName(title, 'plan.png'), await toPng(planDrawing(s().home, s().design, { lang, sizes: true }))))}>{w.drawing}</button>
        <button type="button" className="button" onClick={() => download(fileName(title, 'csv'), furnitureList(s().home, s().design, lang), 'text/csv;charset=utf-8')}>{w.list}</button>
        <button type="button" className="button" onClick={() => void make(async () => download(fileName(title, 'glb'), await toModel(view.studio!)))}>{w.model}</button>
      </div>
    </Section>
  </>;
}

// --- rooms -----------------------------------------------------------------------------------------------------------

function Rooms() {
  const w = useWords(), lang = useApp(s => s.settings.lang), tool = useApp(s => s.tool), plan = useHome(s => s.plan), rooms = useHome(s => s.home.rooms), issues = useHome(s => s.issues), selection = useHome(s => s.selection);
  const id = selection?.kind === 'surface' ? selection.id.split('.')[0] : null, room = rooms.find(r => r.id === id), own = plan.rooms.find(r => r.id === id);
  const start = (t: typeof tool): void => { home.getState().select(null); setMode('plan'); set({ tab: 'rooms', tool: tool === t ? null : t }); };
  const cmUnit = lang === 'ar' ? 'سم' : 'cm';
  return <>
    <div className="buttons tools" role="group" aria-label={w.tools}>
      <button type="button" className="button" aria-pressed={tool === 'room'} onClick={() => start('room')}><Icon name="plus" />{w.drawRoom}</button>
      <button type="button" className="button" aria-pressed={tool === 'door'} onClick={() => start('door')}><Icon name="plus" />{w.addDoor}</button>
      <button type="button" className="button" aria-pressed={tool === 'window'} onClick={() => start('window')}><Icon name="plus" />{w.addWindow}</button>
    </div>
    {!room && <p className="note">{w.planHint}</p>}
    {room && own && <RoomFields key={own.id} room={room} own={own} />}
    <ul className="list">{rooms.map(r => <li key={r.id}><button type="button" aria-pressed={r.id === id} onClick={() => home.getState().select(r.id === id ? null : { kind: 'surface', id: `${r.id}.floor` })}><bdi>{r.names[lang]}</bdi><small>{roomSize(r, lang)}</small></button></li>)}</ul>
    <Section title={w.measures}>
      <div className="fields">
        <NumberField label={w.ceiling} unit={cmUnit} value={plan.ceiling} min={LIMITS.ceiling[0]} max={LIMITS.ceiling[1]} onChange={ceiling => change(setHome(plan, { ceiling }))} />
        <NumberField label={w.outerWall} unit={cmUnit} value={plan.walls.outer} min={LIMITS.wall[0]} max={LIMITS.wall[1]} onChange={outer => change(setHome(plan, { outer }))} />
      </div>
    </Section>
    {issues.length > 0 && <Section title={w.notes}><ul className="issues">{lines(issues, plan).map((l, i) => <li key={i}>{l}</li>)}</ul></Section>}
  </>;
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Everything about one room. */
function RoomFields({ room, own }: { room: Room; own: PlanRoom }) {
  const w = useWords(), lang = useApp(s => s.settings.lang), plan = useHome(s => s.plan), cmUnit = lang === 'ar' ? 'سم' : 'cm';
  return <Section title={room.names[lang]}>
      <SelectField label={w.use} value={own.use} options={ROOM_USES.map(u => [u, useNames[lang][u]])} onChange={use => change(setRoom(plan, own.id, { use: use as RoomUse }))} />
      <TextField label={w.name} value={own.name ?? ''} placeholder={room.names[lang]} onChange={name => change(setRoom(plan, own.id, { name }))} />
      <div className="fields">
        <NumberField label={w.width} unit={cmUnit} value={cm(room.bounds[2] - room.bounds[0])} min={50} max={3000} onChange={width => change(resizeRoom(plan, own.id, { width }))} />
        <NumberField label={w.depth} unit={cmUnit} value={cm(room.bounds[3] - room.bounds[1])} min={50} max={3000} onChange={depth => change(resizeRoom(plan, own.id, { depth }))} />
        {room.ceiling !== null && <NumberField label={w.ceiling} unit={cmUnit} value={own.ceiling ?? plan.ceiling} min={LIMITS.ceiling[0]} max={LIMITS.ceiling[1]} onChange={v => change(setRoom(plan, own.id, { ceiling: v === plan.ceiling ? null : v }))} />}
      </div>
      <p className="label">{w.addFixture}</p>
      <div className="buttons">{FIXTURE_KINDS.map(kind => <button key={kind} type="button" className="button" onClick={() => change(addFixture(plan, kind, [cm(room.labelPos[0]), cm(room.labelPos[1])]))}>{capital(fixtureNames[lang][kind])}</button>)}</div>
      <div className="buttons"><button type="button" className="button" onClick={() => change(setStart(plan, { at: [cm(room.labelPos[0]), cm(room.labelPos[1])], look: plan.start?.look ?? 0 }))}>{w.startHere}</button><button type="button" className="button danger" onClick={() => { if (change(remove(plan, [own.id]))) home.getState().select(null); }}>{w.removeRoom}</button></div>
    </Section>;
}

// --- furniture -------------------------------------------------------------------------------------------------------

/** A finger has no pointer to follow, so the piece goes to the middle of the picture and is moved from there. */
function take(item: FurnitureItem): void {
  if (!window.matchMedia('(pointer: coarse)').matches) { set({ placing: item, tool: null, ...(app.getState().mode === 'walk' ? { mode: 'orbit' } : {}) }); return; }
  const s = home.getState(), room = s.selection?.kind === 'surface' ? s.home.roomsById.get(s.selection.id.split('.')[0]) : undefined, middle = view.studio?.middle() ?? null;
  const [x, y] = room?.labelPos ?? middle ?? s.home.center, { id: _, ...placed } = placeItem(item, x, y, s.home, { others: s.design.furniture });
  s.addFurniture(placed);
  set({ tab: null });
}

function Furniture() {
  const w = useWords(), lang = useApp(s => s.settings.lang), placing = useApp(s => s.placing), [group, setGroup] = useState<FurnitureCategory | 'all'>('all'), chooser = useRef<HTMLInputElement>(null);
  const groups = [...new Set(CATALOG.filter(c => c.id !== 'own-model').map(c => c.category))];
  const model = async (file: File): Promise<void> => {
    try {
      const url = `data:model/gltf-binary;base64,${await base64(file)}`, size = await measureModel(await file.arrayBuffer()), item = freshItem('own-model')!;
      take({ ...item, size, name: file.name.replace(/\.glb$/i, '').slice(0, 80), modelId: home.getState().addPicture(url) });
    } catch { say({ title: words().modelBad }); }
  };
  return <>
    {placing && <p className="note strong">{w.placeHint}</p>}
    <div className="chips" role="group" aria-label={w.furniture}><button type="button" aria-pressed={group === 'all'} onClick={() => setGroup('all')}>{w.all}</button>{groups.map(g => <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}>{furnitureCategories[g][lang]}</button>)}</div>
    <div className="cards small">{CATALOG.filter(c => c.id !== 'own-model' && (group === 'all' || c.category === group)).map(c =>
      <button key={c.id} type="button" className="card" aria-pressed={placing?.catalogId === c.id} onClick={() => take(freshItem(c.id)!)}>
        <img src={svgUrl(itemDrawing(c))} alt="" loading="lazy" /><strong>{c.names[lang]}</strong><span>{c.size.map(v => number(cm(v), lang)).filter((_, i) => i !== 1).join(' × ')}</span>
      </button>)}</div>
    <div className="buttons"><button type="button" className="button" onClick={() => chooser.current?.click()}>{w.ownModel}</button><input ref={chooser} type="file" accept=".glb,model/gltf-binary" hidden onChange={e => { const f = e.target.files?.[0]; if (f) { if (f.size > 24e6) say({ title: w.modelBad }); else void model(f); } e.target.value = ''; }} /></div>
  </>;
}

export const base64 = (file: Blob): Promise<string> => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1] ?? ''); r.onerror = () => reject(r.error); r.readAsDataURL(file); });

// --- look ------------------------------------------------------------------------------------------------------------

function Look() {
  const w = useWords(), settings = useApp(s => s.settings), lighting = useHome(s => s.design.lighting), s = home.getState;
  return <>
    <Section title={w.light}>
      <Choice<TimeOfDay> hidden label={w.light} value={lighting.time} options={[['day', w.day], ['evening', w.evening], ['night', w.night]]} onChange={t => s().setLight(t)} />
      <Choice label={w.lamps} value={lighting.lamps ? 'on' : 'off'} options={[['on', w.on], ['off', w.off]]} onChange={v => s().setLight({ lamps: v === 'on' })} />
    </Section>
    <Section title={w.styles}><div className="buttons">{STYLES.map(x => <button key={x.id} type="button" className="button" onClick={() => s().applyStyle(x.id)}>{x.names[settings.lang]}</button>)}</div><p className="note">{w.paintHint}</p></Section>
    <Section title={w.shown}>
      <Choice label={w.walls} value={settings.walls} options={[['full', w.full], ['low', w.low]]} onChange={walls => setSettings({ walls })} />
      <Choice label={w.labels} value={settings.labels ? 'on' : 'off'} options={[['on', w.visible], ['off', w.hidden]]} onChange={v => setSettings({ labels: v === 'on' })} />
      <Choice<Quality> label={w.quality} value={settings.quality} options={[['low', w.qualityLow], ['medium', w.qualityMedium], ['high', w.qualityHigh]]} onChange={quality => setSettings({ quality })} />
    </Section>
  </>;
}
