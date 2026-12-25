// The small place of example.tsx inside the real page: the bar, the 3D picture, the hidden list and the strip that speaks stand
// around it. npm run dev, then /tests/pages/place.html. Only for tests/browser/parts/place.mjs and for people who build a place.
import '../../src/page/page.css';
import { createRoot } from 'react-dom/client';
import { Bar, Places, Windows } from '../../src/page/Frame.tsx';
import { HiddenList } from '../../src/page/Hidden.tsx';
import { myHomes, removeHome, start } from '../../src/page/homes.ts';
import { useMark } from '../../src/page/hooks.ts';
import { listenToKeys, setKeys } from '../../src/page/keys.ts';
import { MessageLine } from '../../src/page/Message.tsx';
import * as rest from '../../src/page/rest.ts';
import { shortcuts } from '../../src/page/shortcuts.ts';
import { Speak } from '../../src/page/speak.tsx';
import { Stage } from '../../src/page/Stage.tsx';
import { go, home, page, usePage, view } from '../../src/page/state.ts';
import { ExamplePlace } from './example.tsx';

function Trial() {
  const lang = usePage(s => s.settings.lang);
  useMark('drawing');
  return <Speak lang={lang}><div className="page"><Bar /><main><ExamplePlace /></main><Places /><Stage /><HiddenList /></div><Windows /><MessageLine /></Speak>;
}

setKeys(shortcuts);
listenToKeys(window);
page.setState({ rest });
await start();
go('draw');
Object.assign(window, { planner: { home, page, view }, homes: { myHomes, removeHome } });
createRoot(document.getElementById('root')!).render(<Trial />);
