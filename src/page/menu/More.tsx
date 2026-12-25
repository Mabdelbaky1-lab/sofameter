// What is not needed every day, in eight groups. A row that leads on opens another page in the same window.
import { useStore } from 'zustand';
import { useMark } from '../hooks.ts';
import { useLang, useSay } from '../speak.tsx';
import { page, useHome, type WindowProps } from '../state.ts';
import { Dialog } from '../ui.tsx';
import { waiting } from './more/bring.ts';
import { Designs, NewDesign, OneDesign, useDesigns } from './more/Designs.tsx';
import { Hang } from './more/Hang.tsx';
import { AllKeys, Keys } from './more/Keys.tsx';
import { Light, LightByHand } from './more/Light.tsx';
import { Own } from './more/Own.tsx';
import { AllRooms, OneRoom, Rooms } from './more/Rooms.tsx';
import { SaveAs } from './more/SaveAs.tsx';
import { AllSettings, Settings, type Topic } from './more/Settings.tsx';
import { HowToWalk, Walking } from './more/Walking.tsx';
import { usePages } from './pages.ts';

const TITLES = {
  more: 'menu.more', light: 'more.byhand', newDesign: 'more.design.add', settings: 'more.set', walking: 'more.walk', rooms: 'more.rooms', keys: 'more.keys',
} as const;
/** The pages behind "More". The titles of two of them are names that somebody gave. */
export type MorePage = { name: Exclude<keyof typeof TITLES, 'settings'> | 'design' } | { name: 'settings'; start: Topic } | { name: 'room'; id: string };
export interface GroupProps { lead: ReturnType<typeof usePages<MorePage>>['lead'] }

const toMenu = (): void => { page.setState({ open: 'menu' }); };

export function More({ onClose }: WindowProps) {
  const picture = useStore(waiting, s => s.picture);
  return picture ? <Hang picture={picture} onClose={onClose} /> : <Pages onClose={onClose} />;
}

function Pages({ onClose }: WindowProps) {
  const say = useSay(), lang = useLang(), { shown, lead, back } = usePages<MorePage>({ name: 'more' }), designs = useDesigns(), active = useHome(s => s.active), rooms = useHome(s => s.home.roomsById);
  useMark('moring');
  const named = (name = ''): string => `\u2068${name}\u2069`;
  const title = shown.name === 'design' ? named(designs.find(d => d.id === active)?.name) : shown.name === 'room' ? named(rooms.get(shown.id)?.names[lang]) : say(TITLES[shown.name]);
  return (
    <Dialog title={title} at="start" onBack={back ?? toMenu} onClose={onClose}>
      {shown.name === 'more' && <><Light lead={lead} /><Designs lead={lead} /><SaveAs /><Own /><Settings lead={lead} /><Walking lead={lead} /><Rooms lead={lead} /><Keys lead={lead} /></>}
      {shown.name === 'light' && <LightByHand />}
      {shown.name === 'newDesign' && <NewDesign lead={lead} />}
      {shown.name === 'design' && <OneDesign lead={lead} onRemoved={back!} />}
      {shown.name === 'settings' && <AllSettings start={shown.start} />}
      {shown.name === 'walking' && <HowToWalk />}
      {shown.name === 'rooms' && <AllRooms lead={lead} />}
      {shown.name === 'room' && <OneRoom id={shown.id} onClose={onClose} />}
      {shown.name === 'keys' && <AllKeys />}
    </Dialog>
  );
}
