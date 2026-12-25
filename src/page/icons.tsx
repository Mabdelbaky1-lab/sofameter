// The drawings of the page, all made for it. They stand on a field of 24 by 24: thin lines, and thick ones for what is a wall on a plan.
import type { Lang } from '../plan/words.ts';
import { say } from './texts.ts';

interface Drawing {
  line?: string;
  wall?: string;
  solid?: string;
}

const DRAWINGS = {
  about: { line: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M12 11v5.5M12 7.3v.3' },
  check: { line: 'M5 12.5l4.7 4.7L19.5 7' },
  close: { line: 'M6 6l12 12M18 6L6 18' },
  copy: { line: 'M8.5 8.5h11.7v11.7H8.5zM15.5 5.2V3.8H3.8v11.7h1.4' },
  cube: { line: 'M12 3.5l7.3 4.2v8.6L12 20.5l-7.3-4.2V7.7zM12 12v8.5M4.7 7.7L12 12l7.3-4.3' },
  day: { line: 'M7.8 12a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0-8.4 0M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7' },
  door: { line: 'M6.2 18.2V7.4M6.2 7.4a11.4 11.4 0 0 1 11.4 10.8', wall: 'M1.5 19h4.7M17.8 19h4.7' },
  down: { line: 'M6.5 9.5l5.5 5.5 5.5-5.5' },
  draw: { line: 'M4 20l1.1-4.6L16.6 3.9a1.6 1.6 0 0 1 2.3 0l1.2 1.2a1.6 1.6 0 0 1 0 2.3L8.6 18.9 4 20zM14.6 6l3.4 3.4' },
  drawing: { line: 'M4 4h16v16H4zM4 13h7M11 9.5V20M14 4v5.5' },
  evening: { line: 'M19.8 14.3A8.3 8.3 0 0 1 9.7 4.2a8.3 8.3 0 1 0 10.1 10.1z' },
  find: { line: 'M4.5 10.5a6 6 0 1 0 12 0a6 6 0 1 0-12 0M15 15l5.2 5.2' },
  furnish: { line: 'M5.6 17.8h12.8M12 7.8v10', wall: 'M4 18.6V6.2h16v12.4' },
  grow: { line: 'M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5' },
  height: { line: 'M12 7v10M9.3 9.5L12 6.9l2.7 2.6M9.3 14.5l2.7 2.6 2.7-2.6', wall: 'M3.5 4.2h17M3.5 19.8h17' },
  keys: { line: 'M3 6.5h18v11H3zM6.5 10h.1M10 10h.1M13.5 10h.1M17 10h.1M7.5 14h9' },
  link: { line: 'M10 14a4 4 0 0 0 5.7 0l3.3-3.3a4 4 0 0 0-5.7-5.7l-1.3 1.3M14 10a4 4 0 0 0-5.7 0L5 13.3A4 4 0 0 0 10.7 19l1.3-1.3' },
  list: { line: 'M8.5 6h11M8.5 12h11M8.5 18h11M4.5 6h.1M4.5 12h.1M4.5 18h.1' },
  measure: { line: 'M2.5 8h19v8h-19zM6.3 8v3M10.1 8v4.4M13.9 8v3M17.7 8v4.4' },
  menu: { line: 'M4 7h16M4 12h16M4 17h16' },
  minus: { line: 'M5.5 12h13' },
  more: { solid: 'M5 10.4h3.2v3.2H5zM10.4 10.4h3.2v3.2h-3.2zM15.8 10.4H19v3.2h-3.2z' },
  name: { line: 'M8 8H3.8v8H8M16 8h4.2v8H16M9.4 3.8c1.6 0 2.6.7 2.6 2v12.4c0 1.3 1 2 2.6 2M14.6 3.8c-1.6 0-2.6.7-2.6 2M9.4 20.2c1.6 0 2.6-.7 2.6-2' },
  next: { line: 'M9 6l6 6-6 6' },
  night: { line: 'M17.6 15.4A7 7 0 0 1 8.6 6.4a7 7 0 1 0 9 9zM17 4.2v3.6M15.2 6h3.6' },
  open: { line: 'M3.8 19V5.2h5.7l2 2.3h8.7V19z' },
  opening: { line: 'M9 8.5L6.7 12 9 15.5M15 8.5l2.3 3.5-2.3 3.5', wall: 'M1.5 12h4.7M17.8 12h4.7' },
  orbit: { line: 'M12 3.5l6.5 3.7v7.4L12 18.3l-6.5-3.7V7.2zM12 11v7.3M5.5 7.2L12 11l6.5-3.8M2.5 16.5c1.8 3 5.5 4.8 9.5 4.8s7.7-1.8 9.5-4.8' },
  pause: { solid: 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z' },
  picture: { line: 'M3.8 5h16.4v14H3.8zM3.8 16.2l4.7-4.7 4 4 2.8-2.8 4.9 4.7M14.2 9a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0' },
  play: { solid: 'M7.5 5.2v13.6L19 12z' },
  plus: { line: 'M12 5.5v13M5.5 12h13' },
  redo: { line: 'M15.5 6.2L20 10.7l-4.5 4.5M20 10.7H9.8a5 5 0 0 0 0 10h4.7' },
  remove: { line: 'M4 6.5h16M9 6.3V4h6v2.3M6.2 6.5l.9 13.7h9.8l.9-13.7M10 10.5v6M14 10.5v6' },
  room: { wall: 'M9.4 20.2H3.8V3.8h16.4v16.4h-5.6' },
  save: { line: 'M12 3.5v10.8M7.7 10l4.3 4.3L16.3 10', wall: 'M4.4 14.5v5.1h15.2v-5.1' },
  source: { line: 'M8 6.5L2.8 12 8 17.5M16 6.5l5.2 5.5-5.2 5.5M13.6 4.5l-3.2 15' },
  turn: { line: 'M19.6 12.6A7.7 7.7 0 1 1 17 6.5M17.6 2.6v4.3h-4.3' },
  undo: { line: 'M8.5 6.2L4 10.7l4.5 4.5M4 10.7h10.2a5 5 0 0 1 0 10H9.5' },
  walk: { solid: 'M8.1 9.7c1.9 0 3 1.7 2.8 4.1-.1 1.5-.6 2.4-.8 3.4l-4 .3c-.4-1.2-1-2.1-1-3.8 0-2.3 1.1-4 3-4zM6.4 18.7l3.6-.3c.2 1.6-.4 2.8-1.7 2.9-1.2.1-1.9-1-1.9-2.6zM15.9 2.7c-1.9 0-3 1.7-2.8 4.1.1 1.5.6 2.4.8 3.4l4 .3c.4-1.2 1-2.1 1-3.8 0-2.3-1.1-4-3-4zM17.6 11.7l-3.6-.3c-.2 1.6.4 2.8 1.7 2.9 1.2.1 1.9-1 1.9-2.6z' },
  way: { line: 'M12 21V4M8 8l4-4.2L16 8', wall: 'M1.5 12h4.2M18.3 12h4.2' },
  window: { line: 'M5.7 9.4h12.6v5.2H5.7zM5.7 12h12.6', wall: 'M1.5 12h4.2M18.3 12h4.2' },
  wrong: { line: 'M12 4l8.7 15.5H3.3zM12 10v4.5M12 16.9v.2' },
} satisfies Record<string, Drawing>;

/** app: the sign of the tool in its own colours. measure and tape are one drawing with two meanings. */
export type IconName = keyof typeof DRAWINGS | 'app' | 'tape';

/** Buttons "next" and "back" and the two arrows of undo point the other way in Arabic. A plan, a tape and a player never do. */
const MIRRORED: readonly IconName[] = ['next', 'undo', 'redo'];

export function Icon({ name, back }: { name: IconName; /** The arrow "next" as a way back. */ back?: boolean }) {
  if (name === 'app') {
    return (
      <svg className="i app" data-icon="app" viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="10" fill="#356B59" />
        <path d="M14 40V14h36v26" fill="none" stroke="#FBFCFA" strokeWidth="6" />
        <rect x="8" y="46" width="48" height="11" fill="#FFC629" />
        <path d="M14 57v-4M20 57v-6M26 57v-4M32 57v-7M38 57v-4M44 57v-6M50 57v-4" stroke="#16302B" strokeWidth="2" />
      </svg>
    );
  }
  const { line, wall, solid }: Drawing = DRAWINGS[name === 'tape' ? 'measure' : name];
  return (
    <svg className={`i${back ? ' back' : MIRRORED.includes(name) ? ' flip' : ''}`} data-icon={name} viewBox="0 0 24 24" aria-hidden="true">
      {wall && <path className="w" d={wall} />}
      {line && <path d={line} />}
      {solid && <path className="f" d={solid} />}
    </svg>
  );
}

const ARABIC_WORD = 'M456 0q-46 0-78-8q-31-7-50-24q-20-18-29-46q-9-27-9-68l0-17l-5 0q-14 45-47 67q-34 23-81 23q-67 0-105-36q-37-36-37-102q0-28 9-53q9-24 30-48q20-23 52-46q32-24 78-50l101-58l0-50l70 0l0 360q0 41 21 56q21 14 65 14l35 0l0 66zM172-159q61 0 87-17q26-18 26-63l0-146l-101 54q-53 29-76 53q-23 25-23 57q0 32 19 47q20 15 68 15zM317-599q-20 0-32-11q-12-12-12-38q0-26 12-38q12-11 32-11l11 0q20 0 32 11q12 12 12 38q0 26-12 38q-12 11-32 11zM188-599q-20 0-32-11q-12-12-12-38q0-26 12-38q12-11 32-11l11 0q20 0 32 11q12 12 12 38q0 26-12 38q-12 11-32 11zM456-66l20-20l35 0q85 0 85-85l0-158l70 0l0 158q0 85 85 85l35 0l0 66l-20 20q-138 0-162-98l-5 0q-11 55-43 76q-32 22-100 22zM690 200q-20 0-32-12q-12-11-12-37q0-26 12-37q12-12 32-12l11 0q20 0 32 12q12 11 12 37q0 26-12 37q-12 12-32 12zM561 200q-20 0-32-12q-12-11-12-37q0-26 12-37q12-12 32-12l11 0q20 0 32 12q12 11 12 37q0 26-12 37q-12 12-32 12zM766-66l20-20l15 0q66 0 95-16q30-17 30-64q0-18-2-46q-3-28-11-74l-14-83l70-11l12 83q7 49 10 80q3 31 3 51q0 84-50 125q-49 41-143 41l-35 0zM918 200q-20 0-32-12q-12-11-12-37q0-26 12-37q12-12 32-12l11 0q20 0 32 12q12 11 12 37q0 26-12 37q-12 12-32 12zM1019 154l37 0q55 0 90-16q35-16 55-42q20-27 28-62q8-36 8-75q0-29-3-61q-3-31-8-60l-21-113l70-14l13 76q6 35 10 66q3 31 5 61l95 0l0 66l-20 20l-76 0q-4 49-18 92q-15 44-44 77q-28 33-74 52q-45 19-110 19l-37 0zM1378-66l20-20l185 0l1-4l-141-174l0-86q44-23 95-36q52-12 101-12q91 0 141 37q51 37 51 103q0 26-7 46q-6 19-21 38q-15 19-39 39q-24 20-58 46l1 3l169 0l0 66l-20 20l-65 0q-40 0-77-12q-38-11-70-34q-32 23-70 34q-37 12-77 12l-119 0zM1510-288l141 168l11-9q24-20 42-35q19-15 32-28q13-14 20-26q7-13 7-28q0-32-33-49q-33-17-93-17q-29 0-61 4q-31 5-66 16zM1856-66l20-20l29 0q48 0 69-22q22-22 22-70l0-562l74 0l0 562q0 92-40 135q-39 43-125 43l-49 0zM2220-740l74 0l0 740l-74 0z';

/** The name of the other language, in its own letters. On the English page the Arabic word is a drawing, so that nobody loads a whole font for one word. */
export function LanguageWord({ lang }: { lang: Lang }) {
  const word = say(lang, 'bar.language');
  return lang === 'ar' ? <>{word}</> : <svg className="word" viewBox="0 -1085 2369 1500" role="img" aria-label={word}><path d={ARABIC_WORD} /></svg>;
}
