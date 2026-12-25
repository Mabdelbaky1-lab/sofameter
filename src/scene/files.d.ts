// The functions of Node that the test and the stamp of the still pictures use, so that the type check needs no other package.
declare module 'node:fs' {
  export function existsSync(path: URL): boolean;
  export function readdirSync(path: URL): string[];
  export function readFileSync(path: URL): Uint8Array;
  export function readFileSync(path: URL, encoding: 'utf8'): string;
}
