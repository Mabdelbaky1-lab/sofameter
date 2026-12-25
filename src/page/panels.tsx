// Sheets of paper over the picture, and dialogs, which take the whole attention until they are closed.
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { focusAgain, useFocusBack, useKeys } from './hooks.ts';
import { Icon } from './icons.tsx';
import { useSay } from './speak.tsx';

const names = (...all: (string | false | undefined)[]): string => all.filter(Boolean).join(' ');

function CloseButton({ onClose }: { onClose(): void }) {
  const say = useSay();
  return <button type="button" className="ib" aria-label={say('furnish.close')} title={say('furnish.close')} onClick={onClose}><Icon name="close" /></button>;
}

export interface SheetProps {
  title: string;
  /** start: lists and tools. end: cards. On a phone both come from below. */
  at: 'start' | 'end';
  /** More classes of the style sheet: "piece", "paint", "list", "short". */
  look?: string;
  /** Stands in place of the title and the close button. null: the sheet begins with its content, and the title is only read out. */
  head?: ReactNode;
  /** It covers nearly everything for a moment. The home stays where it is, instead of moving into the little that is left. */
  over?: boolean;
  /** With the button, or with Esc. */
  onClose?(): void;
  children: ReactNode;
}

/** The home moves aside for everything that has the mark data-covers. */
export function Sheet({ title, at, look, head, over, onClose, children }: SheetProps) {
  useFocusBack();
  useKeys({ Escape: () => { if (!onClose) return false; onClose(); } });
  return (
    <section className={names('sheet', at === 'end' && 'end', look)} aria-label={title} data-covers={over ? undefined : ''}>
      {head === undefined ? <div className="head"><h2 tabIndex={-1}>{title}</h2>{onClose && <CloseButton onClose={onClose} />}</div> : head}
      {children}
    </section>
  );
}

export interface DialogProps {
  title: string;
  /** middle: save, share, about. start: the menu, where its button is. */
  at?: 'middle' | 'start';
  look?: string;
  /** A way back to the dialog before this one, beside the title. */
  onBack?(): void;
  onClose(): void;
  children: ReactNode;
}

const REACHABLE = 'a[href], button, input, select, textarea, summary, [tabindex="0"]';

/** Everything behind it can neither be seen clearly nor reached. It closes with its button, with Esc, and with a click beside it. */
export function Dialog({ title, at = 'middle', look, onBack, onClose, children }: DialogProps) {
  const box = useRef<HTMLElement>(null), middle = at === 'middle';
  // Ctrl+S must not bring up the window of the browser either
  useKeys({ Escape: onClose, 'mod+KeyS': () => undefined }, true);
  useEffect(() => {
    const before = document.activeElement, behind = document.querySelector<HTMLElement>('.page'), dialog = box.current!;
    if (behind) behind.inert = true;
    // the first thing to do gets the focus, unless one would have to scroll down to it: then somebody wants to read first
    const all = [...dialog.querySelectorAll<HTMLElement>(REACHABLE)], first = all.find(e => !e.closest('.head')), { bottom } = dialog.getBoundingClientRect();
    (first && first.getBoundingClientRect().bottom <= bottom ? first : all[0])?.focus({ preventScroll: true });
    return () => {
      if (behind) behind.inert = false;
      focusAgain(before);
    };
  }, []);
  return createPortal(
    <>
      <div className={names('veil', !middle && 'light')} onClick={onClose} />
      <section ref={box} className={names(middle ? 'dialog' : 'sheet menu', look)} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        {onBack ? <div className="head"><button type="button" className="tb" onClick={onBack}><Icon name="next" back />{title}</button><CloseButton onClose={onClose} /></div>
          : middle && <div className="head"><h2 tabIndex={-1}>{title}</h2><CloseButton onClose={onClose} /></div>}
        {children}
      </section>
    </>, document.body);
}
