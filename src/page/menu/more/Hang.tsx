// A photo of one's own is chosen, and now it needs its wall. The home can be seen and turned, so this is a card and no dialog.
import { useEffect, useMemo, useRef, useState } from 'react';
import { freshItem } from '../../../core/store.ts';
import { clashes } from '../../../design/place.ts';
import { tidyItem, type FurnitureItem } from '../../../design/types.ts';
import { framed } from '../../furnish/own.ts';
import { useFree } from '../../hooks.ts';
import { useHand } from '../../pointer.ts';
import { useSay } from '../../speak.tsx';
import { home, usePage, view, type WindowProps } from '../../state.ts';
import { Button, Sheet, SizeField } from '../../ui.tsx';
import { hangAt, putSomewhere, type Waiting } from './bring.ts';

/** Centimetres: from a passport photo to a whole wall. */
const WIDTH = { usual: 70, least: 10, most: 600 };

export function Hang({ picture, onClose }: WindowProps & { picture: Waiting }) {
  const say = useSay(), touch = usePage(s => s.touch), free = useFree(), [width, setWidth] = useState(WIDTH.usual), [photo, setPhoto] = useState(''), choose = useRef<HTMLDivElement>(null);
  const frame = useMemo(() => tidyItem(framed(freshItem('art-frame')!, picture, width / 100)), [picture, width]);

  const preview = (item: FurnitureItem | null): void => {
    const { home: built, design } = home.getState();
    view.studio?.setGhost(item, !!item && clashes(item, design.furniture, built).length > 0);
  };
  useHand({
    hover: p => { preview(p && hangAt(frame, p)); },
    click: p => {
      const item = hangAt(frame, p);
      if (item) { onClose(); home.getState().addFurniture(item); }
      return true;
    },
  });
  // The 3D picture copies the materials in the moment it makes a preview, and a photo that it has never shown is not loaded by then. So it
  // gets the frame once before the pointer comes to a wall.
  useEffect(() => { view.studio?.setGhost(frame); view.studio?.setGhost(null); }, [frame]);
  useEffect(() => {
    choose.current!.querySelector('button')!.focus({ preventScroll: true });
    return () => { preview(null); };
  }, []);
  useEffect(() => {
    const url = URL.createObjectURL(picture.file);
    setPhoto(url);
    return () => { URL.revokeObjectURL(url); };
  }, [picture]);

  // the page leaves the home where it is as long as a window is open. For a card beside it, the home has to move aside
  useEffect(() => { if (free) view.studio?.setInsets(free.insets); }, [free]);

  return (
    <Sheet title={say('paint.image')} at="end" look="hang" onClose={onClose}>
      <div className="what">{photo && <img src={photo} alt="" />}<SizeField label={say('paint.image.width')} cm={width} min={WIDTH.least} max={WIDTH.most} onChange={setWidth} /></div>
      <p>{say(touch ? 'own.hang.touch' : 'own.hang')}</p>
      <div ref={choose}><Button look="btn edge" onClick={() => { onClose(); putSomewhere(frame); }}>{say('own.hang.auto')}</Button></div>
      <p className="tip">{say('own.stay')}</p>
    </Sheet>
  );
}
