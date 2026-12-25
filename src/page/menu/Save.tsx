// Keeping the home as a file, because a browser may clear what it has saved.
import { useId } from 'react';
import { openFile, saveFile } from '../homes.ts';
import { useMark } from '../hooks.ts';
import { useSay } from '../speak.tsx';
import { page, type WindowProps } from '../state.ts';
import { Button, Dialog } from '../ui.tsx';
import { useFile } from './fields.tsx';

export function Save({ onClose }: WindowProps) {
  const say = useSay(), reason = useId(), plan = useFile(openFile);
  useMark('saving');
  return (
    <Dialog title={say('save.title')} onClose={onClose}>
      <p id={reason}>{say('save.text')}</p>
      <div className="two">
        <Button kind="strong" icon="save" aria-describedby={reason} onClick={() => { saveFile(); onClose(); }}>{say('save.file')}</Button>
        <Button kind="outline" icon="open" onClick={plan.choose}>{say('save.open')}</Button>
      </div>
      <Button icon="link" onClick={() => { page.setState({ open: 'share' }); }}>{say('save.link.title')}</Button>
      {plan.field}
    </Dialog>
  );
}
