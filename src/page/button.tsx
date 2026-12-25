// Every button. It stands in a file of its own, because the first page is also built without the program (first/Early.tsx).
import type { ComponentPropsWithoutRef } from 'react';
import { Icon, type IconName } from './icons.tsx';

const LOOKS = { strong: 'btn fill', outline: 'btn edge', plain: 'tb' };

export interface ButtonProps extends Omit<ComponentPropsWithoutRef<'button'>, 'name' | 'type' | 'className' | 'onClick' | 'title'> {
  /** strong: one on each screen. outline: the other way. plain: everything else. */
  kind?: 'strong' | 'outline' | 'plain';
  /** Classes of the style sheet in place of the kind: "act", "pick", "more", "btn paper add". */
  look?: string;
  icon?: IconName;
  /** For a button without words. It is read out and shown under the mouse. */
  name?: string;
  pressed?: boolean;
  /** Pale and without effect, but the keyboard can still stand on it: "Undo" keeps the focus after the last step. */
  disabled?: boolean;
  onClick(): void;
}
export const Button = ({ kind = 'plain', look, icon, name, pressed, disabled, onClick, children, ...more }: ButtonProps) => (
  <button
    {...more} type="button" className={look ?? (children ? LOOKS[kind] : 'ib')} aria-label={name} title={name} aria-pressed={pressed} aria-disabled={disabled || undefined}
    onClick={() => { if (!disabled) onClick(); }}
  >
    {icon && <Icon name={icon} />}{children}
  </button>
);
