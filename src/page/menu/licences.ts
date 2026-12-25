// The licences of everything that other people made, as THIRD-PARTY.md has them, in pieces that can be shown one by one.

export interface Part {
  /** With its version. */
  name: string;
  /** What it does here. */
  use: string;
  licence: string;
}

const PART = /^### (.*)\n([^]*?)^```text\n([^]*?)\n```$/gm;

export const licencesOf = (file: string): Part[] => [...file.matchAll(PART)].map(([, name, use, licence]) => ({ name, use: use.trim().replace(/\s*\n\s*/g, ' '), licence }));
