// The home as a picture, a drawing, a list or a 3D model.
import { useSay } from '../../speak.tsx';
import { Button } from '../../ui.tsx';
import { saveAs } from '../exports.ts';

export function SaveAs() {
  const say = useSay();
  return (
    <>
      <h3>{say('more.export')}</h3>
      <div className="acts four" role="group" aria-label={say('more.export')}>
        {(['picture', 'drawing', 'list', 'model'] as const).map(format => (
          <Button key={format} look="act" icon={format === 'model' ? 'cube' : format} onClick={() => { void saveAs(format); }}>{say(`more.${format}`)}</Button>
        ))}
      </div>
    </>
  );
}
