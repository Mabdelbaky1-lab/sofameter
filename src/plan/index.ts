// The plan of a home: reading, checking, deriving, editing and writing it. No browser, no packages.
export * from './types.ts';
export * from './home.ts';
export { readPlan, cleanText, type ReadResult } from './read.ts';
export { checkPlan, hasErrors } from './check.ts';
export { explain, centimetres } from './messages.ts';
export { homeOf, roomAt, BUILD } from './derive.ts';
export { LANGS, roomName, describe, isFeminine, useNames, fixtureNames, sideNames, type Lang } from './words.ts';
export { planFields, writePlan, layOut } from './format.ts';
export * from './edit.ts';
export * from './snap.ts';
export { settle, carryPaint, bringInside, footprint, roomOf, spaceOf, wallOf, type Settled, type Stand, type Thing } from './settle.ts';
