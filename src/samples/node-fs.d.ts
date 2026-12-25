// Just enough of Node's file system for the tests that look through the folders of the project. The page itself never reads a file this way.
declare module 'node:fs' {
  export function readdirSync(folder: URL, options?: { recursive: boolean }): string[];
  export function readFileSync(file: URL, encoding: 'utf8'): string;
  export function statSync(file: URL): { isDirectory(): boolean };
}
