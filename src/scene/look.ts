// Every number of the light and of the mat, for each time of day and each way of looking at the home, in one place.
import { LIGHTING, type Lighting, type TimeOfDay } from '../design/types.ts';

/** What the light falls on: the model on its mat, the drawing seen from above, a room, or a courtyard with the sky above it. */
export type Place = 'model' | 'drawing' | 'room' | 'yard';

export interface Light {
  /** Where the sun stands, by night the moon: 0 = in the south, 90 = in the east, and the height above the ground, in degrees. */
  from: number; height: number;
  /** Its colour, its strength, and how large it is in the sky: a large one has soft shadows. */
  sun: string; power: number; size: number;
  /** Colours of the sky straight above and low above the ground, and its strength. */
  top: string; low: string; sky: number;
  /** The part of the sky, in degrees above the ground, that throws a shadow in a single picture. */
  throws: number;
  /** Colour and strength of the light that comes back from the ground. */
  ground: string; bounce: number;
  /** Strength of the reflections. */
  shine: number;
  exposure: number;
  /** A small step of contrast and of colour at the very end, see finish.ts. */
  grade: number;
}

const day: Light = { from: 60, height: 44, sun: '#fff1de', power: 2.6, size: 0.055, top: '#e6edf3', low: '#f8f3ea', sky: 2.3, throws: 90, ground: '#d2d2c4', bounce: 0.62, shine: 0.2, exposure: 1, grade: 0.06 };
const dayRoom: Light = { ...day, from: 38, height: 40, power: 3, top: '#f4f4f2', low: '#f6f0e6', sky: 7.4, ground: '#f8f1e6', bounce: 0.3, exposure: 1.3, grade: 0.2 };
const evening: Light = { from: -70, height: 30, sun: '#8fa9d6', power: 0.42, size: 0.12, top: '#86a6cf', low: '#a9a9bc', sky: 0.72, throws: 90, ground: '#6a6f78', bounce: 0.2, shine: 0.05, exposure: 1.22, grade: 0.06 };
const eveningRoom: Light = { ...evening, sky: 0.3, bounce: 0.1, exposure: 2.1, grade: 0.16 };
const night: Light = { from: 50, height: 38, sun: '#9db4e0', power: 0.16, size: 0.12, top: '#3a4866', low: '#4a5676', sky: 0.4, throws: 90, ground: '#2a2c33', bounce: 0.12, shine: 0.02, exposure: 1.1, grade: 0.06 };
const nightRoom: Light = { ...night, sky: 0.16, bounce: 0.06, exposure: 1.8, grade: 0.16 };

// seen from straight above, a shadow that falls straight down would hide below its own wall: on a drawing it falls to the side
export const LIGHT: Record<TimeOfDay, Record<Place, Light>> = {
  day: { model: day, drawing: { ...day, from: 118, height: 60, power: 1.7, size: 0.09, sky: 2.7, throws: 55 }, room: dayRoom, yard: { ...dayRoom, power: 2.6, sky: 5.4, exposure: 1.2 } },
  evening: { model: evening, drawing: { ...evening, sky: 0.95, throws: 55, bounce: 0.4 }, room: eveningRoom, yard: { ...eveningRoom, sky: 0.5, exposure: 2.6 } },
  night: { model: night, drawing: { ...night, sky: 0.8, throws: 55, bounce: 0.3 }, room: nightRoom, yard: { ...nightRoom, sky: 0.24, exposure: 2.2 } },
};

/** The light of a design at a place. What a person changes by hand counts from the usual light of that time of day,
 *  so a design that nobody has touched looks exactly like the numbers above. */
export function lightAt(set: Lighting, place: Place): Light {
  const look = LIGHT[set.time][place], usual = LIGHTING[set.time];
  /** Down to nothing in equal parts, and up as fast as by day: one step of a slider means the same at every time. */
  const strength = (now: number, before: number, here: number, byDay: number): number => (now <= before ? here * (now / before) : here + (now - before) * byDay);
  return {
    ...look,
    from: look.from - (set.sunFrom - usual.sunFrom),
    height: look.height + set.sunElevation - usual.sunElevation,
    power: strength(set.sunIntensity, usual.sunIntensity, look.power, LIGHT.day[place].power / LIGHTING.day.sunIntensity),
    sky: strength(set.skyIntensity, usual.skyIntensity, look.sky, LIGHT.day[place].sky / LIGHTING.day.skyIntensity),
    exposure: look.exposure * (set.exposure / usual.exposure),
  };
}

/** From one light to another, for somebody who walks out of a room into a courtyard or lifts the drawing up into a model. */
export function between(a: Light, b: Light, share: number): Light {
  const mix = (from: number, to: number): number => from * (1 - share) + to * share;
  const part = (color: string, at: number): number => parseInt(color.slice(at, at + 2), 16);
  const mixed = Object.entries(a).map(([key, from]) => {
    const to = b[key as keyof Light];
    return [key, typeof from === 'number' ? mix(from, to as number) : `#${[1, 3, 5].map(at => Math.round(mix(part(from, at), part(to as string, at))).toString(16).padStart(2, '0')).join('')}`];
  });
  return Object.fromEntries(mixed) as Light;
}

/** The cutting mat below the home: its colour, and how strongly the lines are printed at every metre and at every fifth one. */
export const MAT: Record<TimeOfDay, { base: string; line: string; metre: number; five: number }> = {
  day: { base: '#3d675c', line: '#bfdace', metre: 0.24, five: 0.4 },
  evening: { base: '#4a7e70', line: '#bfe0d4', metre: 0.24, five: 0.38 },
  night: { base: '#4a7e70', line: '#bfe0d4', metre: 0.2, five: 0.34 },
};

/** Behind the windows and above a courtyard while walking: a soft change of colour without a horizon, so it never pretends to be a real street. */
export const SKY: Record<TimeOfDay, { above: string; middle: string; below: string; power: number }> = {
  day: { above: '#bfd6e4', middle: '#f3ebdc', below: '#dcc9a6', power: 1.35 },
  evening: { above: '#24344f', middle: '#8a7f92', below: '#4a4552', power: 0.55 },
  night: { above: '#0b1020', middle: '#26304a', below: '#14161d', power: 0.5 },
};

/** The top of a wall that is cut, so that the walls read as a drawn plan. */
export const CUT_TOP = '#16302b';
export const TAPE = '#ffc629';
export const WRONG = '#b23325';
