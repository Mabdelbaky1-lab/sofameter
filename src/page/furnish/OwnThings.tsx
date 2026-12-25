// A person's own pictures and 3D models: from a file into the home.
import { useRef, useState, type ChangeEvent } from 'react';
import { freshItem } from '../../core/store.ts';
import { go, page, tell, type Message } from '../state.ts';
import { Icon, useSay, type IconName } from '../ui.tsx';
import type { TextKey } from '../texts.ts';
import { place } from './add.ts';
import { desk } from './desk.ts';
import { letGo, pickUp } from './hand.ts';
import { framed, readModel, readPicture, Refused } from './own.ts';

type Kind = 'picture' | 'model';
const ROWS: Record<Kind, { icon: IconName; words: TextKey; accept: string }> = {
  picture: { icon: 'picture', words: 'more.own.picture', accept: 'image/png,image/jpeg,image/webp' },
  model: { icon: 'cube', words: 'more.own.model', accept: '.glb,model/gltf-binary' },
};

export function OwnThings() {
  const [reading, setReading] = useState<Kind | null>(null);
  const take = async (kind: Kind, file: File, byKeys: boolean): Promise<void> => {
    setReading(kind);
    try {
      const item = kind === 'model' ? await readModel(file) : framed(freshItem('art-frame')!, await readPicture(file, 'front'));
      // a large file takes a moment, and somebody may have walked on
      if (page.getState().place !== 'furnish') go('furnish');
      desk.setState({ adding: false });
      if (kind === 'model' || byKeys) place(item); else { pickUp(item); askForWall(); }
    } catch (problem) { tellRefused(problem); } finally { setReading(null); }
  };
  return <>{(['picture', 'model'] as const).map(kind => <FileRow key={kind} kind={kind} busy={reading === kind} onFile={(file, byKeys) => { void take(kind, file, byKeys); }} />)}</>;
}

interface FileRowProps { kind: Kind; /** Other words than those of the list. */ words?: TextKey; busy?: boolean; onFile(file: File, byKeys: boolean): void }

export function FileRow({ kind, words = ROWS[kind].words, busy, onFile }: FileRowProps) {
  const say = useSay(), input = useRef<HTMLInputElement>(null), byKeys = useRef(false), { icon, accept } = ROWS[kind];
  const chosen = ({ target }: ChangeEvent<HTMLInputElement>): void => {
    const file = target.files?.[0];
    // the same file can be chosen again
    target.value = '';
    if (file) onFile(file, byKeys.current);
  };
  return (
    <>
      <button type="button" className="row-b" aria-disabled={busy || undefined} onClick={e => { byKeys.current = e.detail === 0; if (!busy) input.current!.click(); }}><Icon name={icon} /><span>{say(words)}</span></button>
      <input ref={input} type="file" accept={accept} hidden onChange={chosen} />
    </>
  );
}

/** The picture hangs on the pointer until somebody clicks a wall, or thinks better of it. */
function askForWall(): void {
  const message: Message = { key: page.getState().touch ? 'own.hang.touch' : 'own.hang', tone: 'said', stays: true, button: { key: 'menu.cancel', run: letGo } };
  tell(message);
  const stop = desk.subscribe(({ held }) => {
    if (held) return;
    stop();
    if (page.getState().message === message) tell(null);
  });
}

/** What is no fault of the file is the 3D part of the page: it is loaded to measure a model, and that needs a connection the first time. */
export const tellRefused = (problem: unknown): void => { tell({ ...(problem instanceof Refused ? problem.words : { key: 'error.picture' }), tone: 'wrong' }); };
