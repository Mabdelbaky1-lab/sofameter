// The home as a drawing on paper: until the 3D picture is there, and instead of it in a browser that shows no 3D.
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { drawn, fitFlat, flatPicture, outlineOf, type FlatView } from './flat.ts';
import { useFree } from './hooks.ts';
import { listenToPointer } from './pointer.ts';
import { useLang, useSay } from './speak.tsx';
import { useHome, usePage } from './state.ts';

export interface FlatHomeProps {
  /** Room names on the paper. Without them somebody else writes the names over it. */
  names?: boolean;
  /** What lies over the drawing, as parts of an SVG whose points are pixels of the window. */
  children?(view: FlatView): ReactNode;
}

/** The hand of the open place works in it as in the picture: see useHand(). */
export function FlatHome({ names = true, children }: FlatHomeProps) {
  const say = useSay(), lang = useLang(), home = useHome(s => s.home), design = useHome(s => s.design), selection = useHome(s => s.selection), tried = usePage(s => s.tried);
  const paper = useRef<HTMLDivElement>(null), free = useFree(), held = usePage(s => s.held), latest = useRef<FlatView | null>(null);
  // it stands still as long as something in it is held. Otherwise the drawing would run away under the pointer
  if (!held) latest.current = free && fitFlat(home, free);
  const view = latest.current;
  useEffect(() => listenToPointer(flatPicture(paper.current!, () => latest.current)), []);

  const { address, box: [x, y, width, height] } = useMemo(() => drawn(home, { ...design, furniture: [...design.furniture, ...tried] }, { lang, names }), [home, design, tried, lang, names]);
  const picked = view && selection && outlineOf(selection, { home, design })?.map(p => [view.left + p[0] * view.scale, view.top + p[1] * view.scale].join()).join(' ');

  return (
    <div ref={paper} className="flat" tabIndex={0} role="application" aria-label={say('a11y.flat')}>
      {view && home.rooms.length > 0 && (
        <img src={address} alt="" draggable={false} style={{ left: view.left + x * view.scale, top: view.top + y * view.scale, width: width * view.scale, height: height * view.scale }} />
      )}
      {view && <svg className="over" aria-hidden="true">{picked && <><polygon className="picked" points={picked} /><polygon className="picked" points={picked} /></>}{children?.(view)}</svg>}
    </div>
  );
}
