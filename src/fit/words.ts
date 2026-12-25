// The answer in plain words, in English and in Arabic as it is spoken in Riyadh. Nothing here promises anything: "passes" is
// true for the sizes that were typed, "stuck" is never the last word, and what was not looked at is always said.
import type { Assumption, PlanFault } from './from-plan.ts';
import type { Idea } from './ideas.ts';
import type { Answer, Code, NarrowPlace, Verdict } from './solve.ts';
import { COMFORT } from './solve.ts';
import type { Piece, Pose } from './types.ts';
import { ar, page } from './fit-words.ts';

export type Lang = 'en' | 'ar';
/** What the app calls its doors and rooms in this language, by the names in the problem: { 'door:d3': 'Kitchen door' }. */
export type Names = Record<string, string>;

export interface Explanation {
  headline: string;
  /** Where it gets stuck, or where it is tight. */
  places: string[];
  /** How it has to be held, why there is no number, or what can still help. */
  notes: string[];
  /** What the answer counts on. */
  counted: string[];
  /** Always there, and always to be shown. */
  unchecked: string;
}

/** A hall may be wide enough to carry the piece through, and too narrow to turn it or to tip it over. */
type Doing = 'carry' | 'turn' | 'tip';

export interface Words {
  passes(cm: number): string;
  tight(cm: number): string;
  stuck(cm: number): string;
  /** The number may be too careful. */
  stuckAtMost(cm: number): string;
  tooTall(cm: number): string;
  tooLong: string;
  noWay: string;
  unknown: string;
  tipped(poses: string): string;
  /** Between two ways to hold it. */
  then: string;
  stillPossible: string;
  tipping: string;
  unchecked: string;
  /** `doing`: what people do there with the piece, see below. */
  spare(place: string, cm: number, doing: Doing): string;
  only(place: string, cm: number, doing: Doing): string;
  narrow(cm: number, doing: Doing): string;
  low(cm: number, doing: Doing): string;
  place(place: string, trouble: string): string;
  stuckHere(place: string, trouble?: string): string;
  reason: Record<Exclude<Code, 'too-tall' | 'too-long' | 'at-most'>, string>;
  fault: Record<PlanFault, string>;
  held: Record<Pose | 'edge' | 'side', string>;
  leavesOff(doors: string, many: boolean): string;
  legsOff(cm: number): string;
  tipIt: string;
  thenIn: string;
  thenEasy: string;
  comma: string;
  someDoor: string;
  someRoom: string;
  outside: string;
  counted: { [C in Assumption['code']]: (assumption: Extract<Assumption, { code: C }>, door: string) => string };
}

const en: Words = {
  passes: cm => `It gets in, with ${cm} cm to spare.`,
  tight: cm => (cm ? `Tight: only ${cm} cm to spare.` : 'Tight: it just fits, with nothing to spare.'),
  stuck: cm => `It gets stuck: ${cm} cm too big.`,
  stuckAtMost: cm => `It gets stuck: up to ${cm} cm too big.`,
  tooTall: cm => `It gets stuck: ${cm} cm too tall.`,
  tooLong: 'It gets stuck: it is far too long.',
  noWay: 'There is no way in.',
  unknown: 'We cannot tell.',
  tipped: poses => `It has to be tipped over on the way. Carry it ${poses}.`,
  then: ', then ',
  stillPossible: 'This is not the last word: legs come off, cushions give way, beds and wardrobes come apart, and a door can be lifted off its hinges.',
  tipping: 'When you tip it over, let the bottom slide along. Otherwise it needs more floor than we checked.',
  unchecked: 'Not checked: the stairs, the lift and the landing in front of your door.',
  spare: (place, cm, doing) => `${place}: ${cm} cm to spare${{ carry: '', turn: ' when you turn it', tip: ' when you tip it over' }[doing]}.`,
  only: (place, cm, doing) =>
    `${place}: ${cm ? `only ${cm} cm` : 'nothing'} to spare${{ carry: '', turn: ' when you turn it', tip: ' when you tip it over' }[doing]}. Measure again here.`,
  narrow: (cm, doing) => `${cm} cm too narrow${{ carry: '', turn: ' to turn it', tip: ' to tip it over' }[doing]}`,
  low: (cm, doing) => `${cm} cm too low${doing === 'tip' ? ' to tip it over' : ''}`,
  place: (place, trouble) => `${place}: ${trouble}.`,
  stuckHere: (place, trouble) => `Stuck here: ${place}${trouble ? `, ${trouble}` : ''}.`,
  reason: {
    'bad-input': 'A size is missing or cannot be right. Please check the numbers.',
    'too-large': 'The plan or the piece is larger than we can check.',
    'no-start': 'There is no free floor in front of the front door to start from.',
    'no-goal': 'There is no free floor in this room.',
    'too-complex': 'This plan has so many corners and doors that the check would take too long.',
    stopped: 'The check was stopped before it was finished.',
    'no-way': 'You cannot get from the front door to this room. Is a door missing in the plan, or does an open door block the way?',
  },
  fault: {
    'unknown-door': 'This front door is not in the plan.',
    'unknown-room': 'This room is not in the plan.',
    'door-off-wall': 'The front door is not in a wall. Move it onto a wall first.',
    'door-inside': 'This door leads from one room to another. Pick the one that leads outside.',
  },
  held: { flat: 'the right way up', back: 'on its back', edge: 'on its long edge', end: 'standing on its end', side: 'on its side' },
  leavesOff: (doors, many) => (many ? `Lift these doors off their hinges: ${doors}.` : `Lift this door off its hinges: ${doors}.`),
  legsOff: cm => `Take the legs off, if that makes it at least ${cm} cm lower.`,
  tipIt: 'Tip it over on the way.',
  thenIn: 'Then it gets in.',
  thenEasy: 'Then there is enough room.',
  comma: ', ', someDoor: 'A door', someRoom: 'A room', outside: 'In front of the front door',
  counted: {
    'clear-way': ({ width, height }, door) => (width === undefined ? `${door}: we assume it is ${height} cm high inside the frame. Nobody has measured that.`
      : `${door}: we assume it is ${width} cm wide and ${height} cm high inside the frame. Nobody has measured it.`),
    'half-open': ({ width, height }, door) => `${door}: a sliding door opens only half. We assume an opening ${width} cm wide and ${height} cm high.`,
    'both-leaves': (_, door) => `${door}: this is a double door, and both sides are open.`,
    'leaf-off': (_, door) => `${door}: the door is lifted off its hinges.`,
    'narrower-than-measured': ({ width }, door) => `${door}: in the plan it is narrower than what you typed. We used the ${width} cm from the plan.`,
    'side-doors-open': (_, doors) => `These doors are open too, for more room to turn: ${doors}.`,
    'side-doors-shut': (_, doors) => `These doors are shut, because they would be in the way when open: ${doors}.`,
    'space-outside': ({ width, depth }) => `In front of the front door we assume free space, ${width} cm wide and ${depth} cm deep.`,
    'legs-off': ({ height }) => `The legs are off. Without them it is ${height} cm high.`,
    'way-cleared': () => 'Furniture in the way is moved aside.',
  },
};

export const WORDS: Record<Lang, Words> = { en: { ...en, ...page }, ar };

/** A name may be in the other language. These two marks keep it, and the numbers after it, in the right order. */
const apart = (name: string) => `\u2068${name}\u2069`;

const placeName = (name: string | undefined, words: Words, names: Names): string =>
  apart(names[name ?? ''] ?? (name === 'outside' ? words.outside : name?.startsWith('door:') ? words.someDoor : words.someRoom));

/** At a slant of less than 5 degrees nobody would say that it is being turned. */
const doingAt = ({ tipping, angle }: NarrowPlace): Doing =>
  (tipping ? 'tip' : Math.abs(angle - 90 * Math.round(angle / 90)) >= 5 ? 'turn' : 'carry');
const troubleAt = (place: NarrowPlace, words: Words): string => words[place.low ? 'low' : 'narrow'](-place.spare, doingAt(place));

export function placeText(place: NarrowPlace, lang: Lang, names: Names = {}): string {
  const words = WORDS[lang], name = placeName(place.name, words, names), { spare } = place;
  return spare < 0 ? words.place(name, troubleAt(place, words)) : words[spare < COMFORT ? 'only' : 'spare'](name, spare, doingAt(place));
}

const doorNames = (doors: readonly string[], words: Words, names: Names): string =>
  doors.map(door => placeName(`door:${door}`, words, names)).join(words.comma);

export function assumptionText(assumption: Assumption, lang: Lang, names: Names = {}): string {
  const words = WORDS[lang], doors = 'doors' in assumption ? assumption.doors : 'door' in assumption ? [assumption.door] : [];
  const say = words.counted[assumption.code] as (assumption: Assumption, door: string) => string;
  return say(assumption, doorNames(doors, words, names));
}

/** What to do, and what comes of it. `verdict` is the one without the idea. */
export function ideaText({ leafOff, lower, tipped }: Idea, verdict: Verdict, lang: Lang, names: Names = {}): string {
  const words = WORDS[lang], todo = [tipped && words.tipIt, lower > 0 && words.legsOff(lower), leafOff.length > 0 && words.leavesOff(doorNames(leafOff, words, names), leafOff.length > 1)];
  return [...todo.filter(Boolean), verdict === 'tight' ? words.thenEasy : words.thenIn].join(' ');
}

export const faultText = (fault: PlanFault, lang: Lang): string => WORDS[lang].fault[fault];

/** How it is held. A mattress on its "back" stands on its long edge, and a tall wardrobe on its "end" lies on its side. */
export const poseText = (pose: Pose, { length, depth, height }: Piece, lang: Lang): string =>
  WORDS[lang].held[pose === 'back' && height < depth / 2 ? 'edge' : pose === 'end' && height > length ? 'side' : pose];

/** Everything there is to say about an answer for this piece. */
export function explain(answer: Answer, piece: Piece, lang: Lang, names: Names = {}, assumptions: readonly Assumption[] = []): Explanation {
  const words = WORDS[lang], { verdict, code, spare, narrow, stuckAt } = answer, cm = Math.abs(spare ?? 0);
  const tipped = answer.poses.filter(pose => pose !== 'flat').map(pose => poseText(pose, piece, lang));
  const counted = [...assumptions.map(assumption => assumptionText(assumption, lang, names)), ...(tipped.length ? [words.tipping] : [])];
  const said = { counted, unchecked: words.unchecked }, notes = tipped.length ? [words.tipped(tipped.join(words.then))] : [];
  if (!narrow.length) {
    const why = code && code in words.reason ? [words.reason[code as keyof Words['reason']]] : [];
    return { headline: verdict === 'stuck' ? words.noWay : words.unknown, places: [], notes: why, ...said };
  }
  // two places may give the same sentence: once is enough
  const stuck = stuckAt && placeText(stuckAt, lang, names);
  const others = Array.from(new Set(narrow.map(place => placeText(place, lang, names)))).filter(text => text !== stuck);
  if (!stuckAt) return { headline: verdict === 'passes' ? words.passes(cm) : words.tight(cm), places: others, notes, ...said };
  const here = placeName(stuckAt.name, words, names), last = { notes: [...notes, words.stillPossible], ...said };
  if (code === 'too-long') return { headline: words.tooLong, places: [words.stuckHere(here)], ...last };
  const headline = code === 'too-tall' ? words.tooTall(-narrow[0].spare) : code === 'at-most' ? words.stuckAtMost(cm) : words.stuck(cm);
  return { headline, places: [words.stuckHere(here, troubleAt(stuckAt, words)), ...others], ...last };
}
