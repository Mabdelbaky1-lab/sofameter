import type { ReactNode } from 'react';

/** One thing on parts.html, with its name above it. bare: it lies on the mat instead of on paper. */
export const Part = ({ name, bare, children }: { name: string; bare?: boolean; children: ReactNode }) => (
  <section className="part" data-part={name}><h2>{name}</h2>{bare ? children : <div className="on-paper">{children}</div>}</section>
);
