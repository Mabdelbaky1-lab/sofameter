// The currency of the prices.
import type { Lang } from '../../plan/words.ts';
import { home } from '../state.ts';

const KNOWN = ['SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'EGP', 'JOD', 'USD', 'EUR', 'GBP'];

/** What can be chosen, with the names that people know. `own`: the currency of this design, which may be a rare one from a file. */
export function currenciesFor(own: string, lang: Lang): { code: string; name: string }[] {
  const names = new Intl.DisplayNames([lang], { type: 'currency' });
  return (KNOWN.includes(own) ? KNOWN : [own, ...KNOWN]).map(code => ({ code, name: names.of(code) ?? code }));
}

/** One step for "Undo". The store has an action for every other change of a design, but none for this one. */
export function setCurrency(currency: string): void {
  const { plan, designs, active, design, past, open, revision } = home.getState();
  if (design.currency === currency || open.link) return;
  const next = { ...design, currency };
  home.setState({
    design: next, designs: designs.map(d => (d === design ? next : d)), open: { id: open.id }, revision: revision + 1,
    past: [...past, { name: 'furniture-change', snapshot: { plan, designs, active } }], future: [],
  });
}
