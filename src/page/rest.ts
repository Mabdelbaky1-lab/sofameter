// Everything that the first page does not need: the other places, their cards, and the windows of the bar. In the built page this is
// a file of its own that comes after the first picture, so that the picture does not wait for it. The words of these parts come along.
import LATER from './texts.json?later';
import { addTexts } from './texts.ts';

export { Cards } from './Cards.tsx';
export { Draw } from './draw/index.tsx';
export { FlatHome } from './FlatHome.tsx';
export { Furnish } from './furnish/index.tsx';
export { HiddenList } from './Hidden.tsx';
export { About } from './menu/About.tsx';
export { Menu } from './menu/Menu.tsx';
export { More } from './menu/More.tsx';
export { Save } from './menu/Save.tsx';
export { Share } from './menu/Share.tsx';
export { Shared } from './menu/Shared.tsx';
export { keepOffline } from './offline.ts';
export { Walk } from './walk/Walk.tsx';

addTexts(LATER);
