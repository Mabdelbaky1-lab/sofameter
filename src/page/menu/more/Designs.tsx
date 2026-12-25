// Several ways to furnish the same home.
import { DESIGN_LIMITS } from '../../../design/types.ts';
import { useSay } from '../../speak.tsx';
import { home, tellUndo, useHome } from '../../state.ts';
import { Button, Row } from '../../ui.tsx';
import { NameField } from '../fields.tsx';
import type { GroupProps } from '../More.tsx';

const MOST = DESIGN_LIMITS.designs;

interface Named { id: string; name: string }
/** All designs of this home with the names that are shown. The first one often has no name of its own. */
export function useDesigns(): Named[] {
  const say = useSay(), designs = useHome(s => s.designs);
  return designs.map(({ id, name }, i) => ({ id, name: name || (i ? say('more.design.n', { n: i + 1 }) : say('more.design.a')) }));
}

export function Designs({ lead }: GroupProps) {
  const say = useSay(), designs = useDesigns(), active = useHome(s => s.active), switchDesign = useHome(s => s.switchDesign);
  return (
    <>
      <h3>{say('more.designs')}</h3>
      <ul role="list" aria-label={say('more.designs')}>
        {designs.map(({ id, name }) => {
          const shown = id === active;
          return <li key={id}><Row icon={shown ? 'check' : undefined} current={shown} leads={shown} onClick={() => { if (shown) lead({ name: 'design' }); else switchDesign(id); }}><bdi>{name}</bdi></Row></li>;
        })}
      </ul>
      <Row icon="plus" leads onClick={() => { lead({ name: 'newDesign' }); }}>{say('more.design.add')}</Row>
    </>
  );
}

/** What a new design is called until somebody names it. It is a real name, so that it stays when another design is removed. */
function useFreeName(designs: readonly Named[]): string {
  const say = useSay();
  for (let n = designs.length + 1; ; n++) { const name = say('more.design.n', { n }); if (!designs.some(d => d.name === name)) return name; }
}

/** A copy of the shown design, or the same home without furniture. */
function Begin({ lead, ways }: GroupProps & { ways: readonly ('copy' | 'empty')[] }) {
  const say = useSay(), designs = useDesigns(), name = useFreeName(designs), addDesign = useHome(s => s.addDesign);
  if (designs.length >= MOST) return <p className="tip">{say('design.most', { n: MOST })}</p>;
  return ways.map(way => <Row key={way} icon={way === 'copy' ? 'copy' : 'plus'} onClick={() => { addDesign(name, way === 'copy'); lead({ name: 'design' }, true); }}>{say(`design.${way}`)}</Row>);
}

export const NewDesign = ({ lead }: GroupProps) => <Begin lead={lead} ways={['copy', 'empty']} />;

export function OneDesign({ lead, onRemoved }: GroupProps & { onRemoved(): void }) {
  const say = useSay(), designs = useDesigns(), { id, name } = useHome(s => s.design), shown = designs.find(d => d.id === id)!.name;
  const remove = (): void => {
    home.getState().removeDesign(id);
    onRemoved();
    tellUndo({ key: 'design.removed', values: { name: shown } });
  };
  return (
    <>
      <div className="row-b"><NameField key={id} label={say('design.name')} value={name} placeholder={shown} onChange={to => { home.getState().nameDesign(id, to); }} /></div>
      <Begin lead={lead} ways={['copy']} />
      {designs.length > 1 && <Button look="tb remove" icon="remove" onClick={remove}>{say('design.remove')}</Button>}
    </>
  );
}
