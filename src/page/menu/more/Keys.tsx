// Everything that the keyboard can do.
import { useSay } from '../../speak.tsx';
import type { TextKey } from '../../texts.ts';
import { Row } from '../../ui.tsx';
import type { GroupProps } from '../More.tsx';

export function Keys({ lead }: GroupProps) {
  const say = useSay();
  return <Row icon="keys" leads onClick={() => { lead({ name: 'keys' }); }}>{say('more.keys')}</Row>;
}

const MAC = /Mac|iPhone|iPad/.test(navigator.userAgent), CTRL = MAC ? '⌘' : 'Ctrl';
/** The only keys whose name is translated: nobody has a word for them on the keyboard. */
const ARROWS = 'arrows';
/** What is pressed together stands in one string. */
const LIST: [TextKey, [TextKey, string[]][]][] = [
  ['keys.picture', [['keys.turn', [ARROWS]], ['keys.zoom', ['+', '−', '0']]]],
  ['keys.selected', [['keys.move', [ARROWS]], ['keys.piece', ['R', `${CTRL} D`, 'Delete']], ['keys.show', ['F']], ['keys.tape', [ARROWS, 'Page ↑', 'Page ↓']]]],
  ['more.walk', [['keys.walk', [ARROWS]], ['keys.side', ['W', 'A', 'S', 'D']], ['keys.door', ['Enter']], ['keys.front', ['R']]]],
  ['way.ask', [['keys.film', ['Space']], ['keys.film.step', [ARROWS]]]],
  ['keys.everywhere', [['keys.undo', [`${CTRL} Z`, MAC ? '⇧ ⌘ Z' : 'Ctrl Y']], ['keys.save', [`${CTRL} S`]], ['keys.lamps', ['L']], ['keys.esc', ['Esc']]]],
];

export function AllKeys() {
  const say = useSay();
  return LIST.map(([title, rows]) => (
    <section key={title}>
      <h3>{say(title)}</h3>
      <ul role="list" className="tight">
        {rows.map(([what, keys]) => (
          <li key={what}>
            <span>{say(what)}</span>
            <span className="keys">{keys.map(key => (key === ARROWS ? <kbd key={key}>{say('keys.arrows')}</kbd> : <kbd key={key} lang="en" dir="ltr">{key}</kbd>))}</span>
          </li>
        ))}
      </ul>
    </section>
  ));
}
