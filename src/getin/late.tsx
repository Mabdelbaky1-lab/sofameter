// Parts that are only loaded when somebody needs them, so that the first picture does not wait for them.
import { useEffect, useState, type ComponentType } from 'react';
import type { TextKey } from '../page/texts.ts';
import { Sheet, useSay } from '../page/ui.tsx';

/** `Instead` is there when the part does not come, for example without a network. The rest of the page goes on. */
export function late<P extends object>(load: () => Promise<{ default: ComponentType<P> }>, Instead: ComponentType<P>): ComponentType<P> {
  let Part: ComponentType<P> | null = null;
  return function Late(props: P) {
    const [state, set] = useState<'waiting' | 'there' | 'failed'>('waiting');
    useEffect(() => {
      let wanted = true;
      const tell = (now: typeof state): void => { if (wanted) set(now); };
      if (!Part) load().then(loaded => { Part = loaded.default; tell('there'); }, () => tell('failed'));
      return () => { wanted = false; };
    }, []);
    if (Part) return <Part {...props} />;
    return state === 'failed' ? <Instead {...props} /> : null;
  };
}

/** Stands in for a card. */
export const notLoaded = (title: TextKey) => function NotLoaded({ onClose }: { onClose(): void }) {
  const say = useSay();
  return <Sheet title={say(title)} at="end" onClose={onClose}><p role="alert">{say('way.failed')}</p></Sheet>;
};
