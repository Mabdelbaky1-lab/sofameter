// "More about this piece": what only some people need.
import { useId } from 'react';
import { freshItem } from '../../core/store.ts';
import type { FurnitureItem, Vec3 } from '../../design/types.ts';
import { catalogById, partNames, standOf } from '../../furniture/catalog.ts';
import { materialsById } from '../../materials/library.ts';
import { cm, sizeField, sizeText } from '../../units.ts';
import { Level } from '../Level.tsx';
import { home, smallUnit, useHome, usePage } from '../state.ts';
import { Button, Row, SizeField, Tick, useLang, useSay } from '../ui.tsx';
import { turnChosen } from './act.ts';
import { usualOf } from './colours.ts';
import { desk } from './desk.ts';
import { NumberField, TextField } from './fields.tsx';
import { currenciesFor, setCurrency } from './money.ts';
import { heightsFor } from './moves.ts';
import { framed, readPicture, resized } from './own.ts';
import { FileRow, tellRefused } from './OwnThings.tsx';

const DEAREST = 1e7;

export function Details({ item }: { item: FurnitureItem }) {
  const say = useSay(), lang = useLang(), { id, catalogId, rotationY } = item, def = catalogById.get(catalogId);
  const change = (patch: Partial<FurnitureItem>, gesture?: string): void => { home.getState().changeFurniture(id, patch, { gesture }); };
  return (
    <div className="details">
      <TextField label={say('item.name')} value={item.name ?? ''} most={80} placeholder={def?.names[lang]} onChange={(name, gesture) => { change({ name: name.trim() ? name : undefined }, gesture); }} />
      {standOf(item) === 'wall'
        ? <HeightOnWall item={item} onChange={position => { change({ position }); }} />
        : <NumberField label={say('item.angle')} value={Math.round(rotationY * 10) / 10} unit="°" onChange={angle => { turnChosen((angle ?? 0) - rotationY); }} />}
      <Tick checked={!!item.locked} onChange={on => { change({ locked: on || undefined }); }}>{say('item.lock')}</Tick>
      {catalogId === 'art-frame' && <OwnPicture item={item} />}
      <Parts item={item} />
      {def?.light && <Lamp item={item} usual={def.light} />}
      <Price value={item.price ?? null} onChange={price => { change({ price: price ?? undefined }); }} />
      <TextField label={say('item.note')} value={item.notes ?? ''} most={500} long onChange={(notes, gesture) => { change({ notes: notes.trim() ? notes : undefined }, gesture); }} />
      <UsualSize item={item} />
    </div>
  );
}

function HeightOnWall({ item, onChange }: { item: FurnitureItem; onChange(position: Vec3): void }) {
  const say = useSay(), [lowest, highest] = heightsFor(item, useHome(s => s.home)), [x, height, y] = item.position;
  return <SizeField label={say('item.up')} cm={cm(height - lowest)} min={0} max={cm(highest - lowest)} onChange={up => { onChange([x, lowest + up / 100, y]); }} />;
}

function OwnPicture({ item }: { item: FurnitureItem }) {
  const choose = async (file: File): Promise<void> => {
    try {
      const { size, materials } = framed(item, await readPicture(file, 'front'));
      home.getState().changeFurniture(item.id, { size, materials });
    } catch (problem) { tellRefused(problem); }
  };
  return <FileRow kind="picture" words="paint.image" onFile={file => { void choose(file); }} />;
}

function Parts({ item }: { item: FurnitureItem }) {
  const say = useSay(), lang = useLang(), parts = [...usualOf(item)];
  if (!parts.length) return null;
  return (
    <>
      <p className="lab">{say('item.parts')}</p>
      {parts.map(([part, usual]) => (
        <Row key={part} leads note={materialsById.get(item.materials?.[part]?.materialId ?? usual)?.names[lang]} onClick={() => { desk.setState({ materials: { part } }); }}>{partNames[part]?.[lang] ?? part}</Row>
      ))}
    </>
  );
}

/** Kelvin: from the light of a candle to a bright noon. */
const WARM = 2200, COOL = 6500;

function Lamp({ item, usual }: { item: FurnitureItem; usual: { kelvin: number; intensity: number } }) {
  const say = useSay(), shining = useHome(s => s.design.lighting.lamps), light = { on: true, ...usual, ...item.light }, on = shining && light.on;
  const change = (patch: Partial<typeof light>, gesture: string): void => {
    const { on, kelvin, intensity } = { ...light, ...patch };
    home.getState().changeFurniture(item.id, { light: { on, kelvin, intensity } }, { gesture });
  };
  const turn = (): void => {
    const { toggleLamp } = home.getState();
    toggleLamp(item.id);
    // the first one only brought the light back to the home, and this lamp was off by itself
    if (!shining && !light.on) toggleLamp(item.id);
  };
  return (
    <>
      <Tick checked={on} onChange={turn}>{say('lamp.on')}</Tick>
      <Level name={say('lamp.strength')} value={Math.round((light.intensity / usual.intensity) * 100)} max={200} step={5} words={v => `${v}%`} onChange={(v, gesture) => { change({ intensity: (usual.intensity * v) / 100 }, gesture); }} />
      <Level name={say('lamp.warm')} value={light.kelvin - WARM} max={COOL - WARM} step={100} words={v => say('lamp.kelvin', { n: v + WARM })} onChange={(v, gesture) => { change({ kelvin: v + WARM }, gesture); }} />
    </>
  );
}

function Price({ value, onChange }: { value: number | null; onChange(price: number | null): void }) {
  const say = useSay(), lang = useLang(), id = useId(), currency = useHome(s => s.design.currency);
  return (
    <>
      <NumberField label={say('item.price')} value={value} range={[0, DEAREST]} onChange={onChange} />
      <div className="size">
        <label htmlFor={id}>{say('item.currency')}</label>
        <select id={id} value={currency} onChange={e => { setCurrency(e.target.value); }}>{currenciesFor(currency, lang).map(({ code, name }) => <option key={code} value={code}>{name}</option>)}</select>
      </div>
    </>
  );
}

function UsualSize({ item }: { item: FurnitureItem }) {
  const say = useSay(), lang = useLang(), unit = usePage(smallUnit), size = item.catalogId === 'own-model' ? undefined : freshItem(item.catalogId)?.size;
  if (!size || size.join() === item.size.join()) return null;
  const [w, h, d] = size.map(cm);
  return (
    <Button kind="outline" onClick={() => { home.getState().changeFurniture(item.id, resized(item, size)); }}>
      {say('item.usual')}<small>{sizeField(w, unit)} × {sizeField(d, unit)} × {sizeText(h, unit, lang)}</small>
    </Button>
  );
}
