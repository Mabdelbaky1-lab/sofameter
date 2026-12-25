/// <reference types="vite/client" />

/** The texts that the first program does not need, see vite.config.ts. */
declare module '*.json?later' { const texts: object; export default texts; }
