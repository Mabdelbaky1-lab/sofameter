// Two fields that only the menus need: a name, and a file from this device.
import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface NameFieldProps {
  label: string;
  /** '' as long as nobody has named it. */
  value: string;
  /** The name that is shown until then. */
  placeholder: string;
  /** It comes in place of a button that was just pressed. */
  now?: boolean;
  onChange(name: string): void;
  /** Enter, Esc, or something else is used. */
  onEnd?(): void;
}
/** Enter and leaving the field keep the name, Esc takes back what was typed. */
export function NameField({ label, value, placeholder, now, onChange, onEnd }: NameFieldProps) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  const keep = (): void => {
    const name = draft.trim();
    setDraft(name);
    if (name !== value) onChange(name);
    onEnd?.();
  };
  return (
    <input
      type="text" className="name" dir="auto" autoComplete="off" enterKeyHint="done" maxLength={60} autoFocus={now} aria-label={label} placeholder={placeholder} value={draft}
      onChange={e => { setDraft(e.target.value); }} onFocus={e => { e.currentTarget.select(); }} onBlur={keep}
      onKeyDown={e => {
        // the focus may go on to a button, and this Enter must not press that, too
        if (e.key === 'Enter') { e.preventDefault(); keep(); }
        // the window stays open: only the field has something to take back
        if (e.key === 'Escape') { e.preventDefault(); setDraft(value); onEnd?.(); }
      }}
    />
  );
}

/** The window of the browser for choosing a file. The field belongs to the end of a window, where nobody sees it. */
export function useFile(onFile: (file: File) => void, accept?: string): { choose(): void; field: ReactNode } {
  const input = useRef<HTMLInputElement>(null);
  const take = (field: HTMLInputElement): void => {
    const file = field.files?.[0];
    // the same file can be chosen again
    field.value = '';
    if (file) onFile(file);
  };
  return { choose: () => { input.current!.click(); }, field: <input ref={input} type="file" accept={accept} hidden onChange={e => { take(e.currentTarget); }} /> };
}
