// "Will it get in?" and the majlis in front of the real 3D picture, without the rest of the page. Never part of the published page.
//   npm run dev, then open /tests/pages/getin.html?lang=ar&home=house&item=sofa-3&room=bedroom
//   The sofa of the first visit: /tests/pages/getin.html?first
//   The seats along the walls:   /tests/pages/getin.html?home=visitor&majlis=living
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { create, useStore } from 'zustand';
import { createHomeStore, newGesture } from '../../src/core/store.ts';
import { readHome } from '../../src/design/file.ts';
import type { FurnitureItem } from '../../src/design/types.ts';
import { itemName } from '../../src/export/list.ts';
import { Flag } from '../../src/getin/Flag.tsx';
import type { GetInQuestion } from '../../src/getin/types.ts';
import { whole } from '../../src/getin/whole.tsx';
import { whole as majlis } from '../../src/majlis/whole.tsx';
import { cm } from '../../src/units.ts';
import type { Lang } from '../../src/plan/words.ts';
import { Button, Speak, useSay } from '../../src/page/ui.tsx';
import { openSample } from '../../src/samples/index.ts';
import { FIRST, placeFirst } from '../../src/scene/first.ts';
import { Studio, type Insets } from '../../src/scene/studio.ts';
import visitor from '../homes/my-new-home.home.json' with { type: 'json' };
import '../../src/page/page.css';

const wish = new URLSearchParams(location.search), sample = wish.get('home') ?? 'courtyard', lang: Lang = wish.get('lang') === 'ar' ? 'ar' : 'en';
const home = createHomeStore(sample === 'visitor' ? readHome(visitor).file! : openSample(sample), { sample }), view: { studio: Studio | null } = { studio: null };
interface Page {
  question: GetInQuestion | null;
  placed: GetInQuestion | null;
  majlisRoom: string | null;
  tried: FurnitureItem[];
  /** How far the first visit is. `hold` waits with the film until a test lets it go on. */
  first: { shown: boolean; ready: boolean; stopped: boolean; ended: number } | null;
}
const page = create<Page>(() => ({
  question: wish.has('first') || wish.has('majlis') ? null : questionAbout(wish.get('item'), wish.get('room') ?? 'living'), placed: null,
  majlisRoom: wish.get('majlis'), tried: [],
  first: wish.has('first') ? { shown: false, ready: false, stopped: false, ended: 0 } : null,
}));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// the same marks as in the real page, so that the same checks can look inside
Object.assign(window, { planner: {
  home, page, view,
  ask: (kind: string | null, room: string) => page.setState({ question: questionAbout(kind, room) }),
  sit: (room: string | null) => page.setState({ majlisRoom: room }),
} });
document.documentElement.lang = lang;
document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

/** About a piece in the home, by its kind, or about one from a shop: then nothing is typed yet. */
function questionAbout(kind: string | null, room: string): GetInQuestion {
  const { design } = home.getState(), item = design.furniture.find(({ catalogId }) => catalogId === kind);
  if (!item) return { item: null, name: null, size: { width: 0, depth: 0, height: 0 }, room };
  const [width, height, depth] = item.size.map(cm);
  return { item: item.id, name: itemName(item, lang), size: { width, depth, height }, room };
}

function Page() {
  const holder = useRef<HTMLDivElement>(null), [stage, setStage] = useState<Studio | null>(null), { plan, home: walls, design } = useStore(home), { question, majlisRoom, first } = page();
  useEffect(() => {
    try {
      const studio = view.studio = new Studio(holder.current!), state = home.getState();
      studio.setHome(state.home); studio.setDesign(state.design); studio.setMode('orbit'); studio.setSettings({ lang, walls: wish.has('majlis') ? 'low' : 'full' });
      const undo = [home.subscribe((now, old) => {
        if (now.home !== old.home) studio.setHome(now.home);
        if (now.design !== old.design) studio.setDesign(now.design);
      }), first ? likeTheStillPicture(studio) : followSheets(studio)];
      setStage(studio);
      return () => { undo.forEach(stop => stop()); studio.dispose(); };
    } catch { return undefined; }   // no 3D here
  }, []);
  return (
    <Speak lang={lang}>
      <div ref={holder} className="scene" />
      {question && (
        <whole.Card question={question} plan={plan} home={walls} design={design} lang={lang} stage={stage} calm={calm}
          onEdit={edit => home.getState().editPlan(edit)}
          onSize={size => {
            if (question.item) home.getState().changeFurniture(question.item, { size: [size.width / 100, size.height / 100, size.depth / 100] });
            page.setState({ question: { ...question, size } });
          }}
          onPlace={question.item ? undefined : room => page.setState({ question: null, placed: { ...question, room: room ?? question.room } })}
          onClose={() => page.setState({ question: null })} />
      )}
      {majlisRoom && (
        <majlis.Card home={walls} room={majlisRoom} design={design} lang={lang} stage={stage} calm={calm}
          onTry={tried => page.setState({ tried })}
          onDone={(items, instead = []) => {
            const { addFurniture, removeFurniture } = home.getState(), gesture = newGesture();
            removeFurniture([...instead]);
            for (const item of items) addFurniture(item, { gesture });
          }}
          onClose={() => page.setState({ majlisRoom: null })} />
      )}
      {first && stage && <Visit stage={stage} {...first} />}
    </Speak>
  );
}

/** What the first page does around the film: its sign, a button that shows it again, and a touch that ends it. */
function Visit({ stage, shown, ready, stopped, ended }: NonNullable<Page['first']> & { stage: Studio }) {
  const say = useSay(), { plan, design } = useStore(home), set = (now: Partial<NonNullable<Page['first']>>): void => page.setState(({ first }) => ({ first: { ...first!, ...now } }));
  // with less movement the sofa waits in the gate until somebody asks for the way, so there is nothing to stop yet
  const [asked, setAsked] = useState(!calm), rests = stopped || !asked;
  return (
    <>
      <whole.First key={String(asked)} lang={lang} stage={stage} calm={calm} ready={ready} stopped={stopped} shown={{ plan, design }}
        onShown={() => set(wish.get('first') === 'hold' ? { shown: true } : { shown: true, ready: true })} onEnd={() => set({ stopped: true, ended: ended + 1 })} />
      {shown && <div className="flags"><Flag ground={stage} at={whole.firstAt!}>{say('way.spare', { n: whole.firstSpare })}</Flag></div>}
      <div style={{ position: 'fixed', insetInlineEnd: 24, bottom: 24 }}>
        <Button kind="strong" icon={rests ? 'play' : undefined} onClick={() => { setAsked(true); set({ stopped: !rests }); }}>{say(rests ? 'first.again' : 'first.stop')}</Button>
      </div>
    </>
  );
}

/** The view of the still picture, in which the words stand beside the home. */
function likeTheStillPicture(studio: Studio): () => void {
  const { insets, still } = placeFirst(window.innerWidth, window.innerHeight, lang), [x0, y0, x1, y1] = home.getState().home.bounds.map(v => v * 100);
  studio.setSettings({ walls: 'low' });
  studio.setInsets(insets);
  // 300 cm in front of the home lies the big tape, and as much behind it the picture needs for the walls
  void studio.moveCamera(studio.cameraFor([[x0, y0 - 200], [x1, y0 - 200], [x1, y1 + 130], [x0, y1 + 130]], FIRST[still]), 0);
  return () => undefined;
}

/** The home stays in the middle of what the bars, the sheets and the player leave free of the picture. */
function followSheets(studio: Studio): () => void {
  const sheets = '.bar, .modes, .sheet, .player';
  const cover = (): void => {
    const insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 }, { innerWidth: width, innerHeight: height } = window;
    for (const { left, top, right, bottom } of Array.from(document.querySelectorAll(sheets), sheet => sheet.getBoundingClientRect()).filter(({ width }) => width)) {
      // each belongs to the edge at which it takes the smallest share
      const edges = [['top', bottom / height, bottom], ['bottom', 1 - top / height, height - top], ['left', right / width, right], ['right', 1 - left / width, width - left]] as const;
      const [edge, , pixels] = edges.reduce((least, one) => (one[1] < least[1] ? one : least), edges[0]);
      insets[edge] = Math.max(insets[edge], pixels + 12);
    }
    studio.setInsets(insets);
  };
  const sizes = new ResizeObserver(cover), parts = new MutationObserver(() => {
    sizes.disconnect();
    document.querySelectorAll(sheets).forEach(sheet => sizes.observe(sheet));
    cover();
  });
  parts.observe(document.body, { childList: true, subtree: true });
  cover();
  return () => { sizes.disconnect(); parts.disconnect(); };
}

createRoot(document.getElementById('root')!).render(<Page />);
