// Colours and strengths of the light at each time of day. The visual design can change them here, in one place.
import type { Lighting, TimeOfDay } from '../design/types.ts';

export interface Look {
  /** Behind the home in the view from outside. */
  backdrop: string;
  /** Sky above, sky at the horizon and the field around the home, seen while walking. They look exactly like this, whatever the light. */
  sky: string; horizon: string; ground: string;
  sun: string;
  /** Colours of the soft light from above and below. */
  above: string; below: string;
  /** Strength of the soft light and of the reflections. While walking there is more of both: inside, light comes back from every wall. */
  outside: { soft: number; shine: number }; inside: { soft: number; shine: number };
}

export const LOOK: Record<TimeOfDay, Look> = {
  day: { backdrop: '#dce2e1', sky: '#8fbbe0', horizon: '#eaf0f2', ground: '#cbc6b2', sun: '#fff0d8', above: '#eaf1fb', below: '#dccfbf', outside: { soft: 1.1, shine: 0.3 }, inside: { soft: 1.9, shine: 0.6 } },
  evening: { backdrop: '#e6d3c1', sky: '#7f8fb8', horizon: '#f6c79c', ground: '#a08d7c', sun: '#ffae6b', above: '#d9b9a6', below: '#8a7362', outside: { soft: 0.8, shine: 0.25 }, inside: { soft: 1.1, shine: 0.35 } },
  night: { backdrop: '#1b2130', sky: '#0b1020', horizon: '#26304a', ground: '#1a1e27', sun: '#9db4e0', above: '#3a4866', below: '#1c1a1c', outside: { soft: 0.6, shine: 0.1 }, inside: { soft: 0.5, shine: 0.1 } },
};

/** The view from above is a drawing: always lit the same way, from the upper left. */
export const PLAN_LIGHT: Lighting = { time: 'day', exposure: 1, sunFrom: 315, sunElevation: 58, sunIntensity: 1.7, skyIntensity: 1, lamps: false, lampLevel: 1 };
export const PLAN_BACKDROP = '#f3f3ef';
export const PLAN_WALL = 'paint-charcoal';

export const SELECTED = '#2f6fed';
export const HOVERED = '#7aa5f5';
export const CLASH = '#d8432b';
