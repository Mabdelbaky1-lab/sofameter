// Drawing without 3D: the same signs, tools and sheets over a flat drawing.
import { FlatHome } from '../FlatHome.tsx';
import { Overlay } from './Overlay.tsx';

export const Flat = () => <FlatHome names={false}>{view => <Overlay view={view} live={false} />}</FlatHome>;
