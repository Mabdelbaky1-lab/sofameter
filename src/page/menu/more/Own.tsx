// Pictures for the wall and 3D models from this device. They never leave it.
import { useState } from 'react';
import { Refused } from '../../furnish/own.ts';
import { useSay } from '../../speak.tsx';
import { tell } from '../../state.ts';
import { Button } from '../../ui.tsx';
import { useFile } from '../fields.tsx';
import { bringModel, bringPicture } from './bring.ts';

export function Own() {
  const say = useSay(), [reading, setReading] = useState(false);
  const read = (bring: (file: File) => Promise<void>) => (file: File): void => {
    setReading(true);
    // what is no fault of the file is the 3D part, which is loaded for measuring a model
    void bring(file).catch((e: unknown) => { tell({ ...(e instanceof Refused ? e.words : { key: 'error.picture' }), tone: 'wrong' }); }).finally(() => { setReading(false); });
  };
  // a phone may not know the ending of a model, and then it would not let anybody choose the file
  const picture = useFile(read(bringPicture), 'image/jpeg,image/png,image/webp'), model = useFile(read(bringModel));
  return (
    <>
      <h3>{say('more.own')}</h3>
      <div className="acts two2">
        <Button look="act" icon="picture" disabled={reading} onClick={picture.choose}>{say('more.own.picture')}</Button>
        <Button look="act" icon="cube" disabled={reading} onClick={model.choose}>{say('more.own.model')}</Button>
      </div>
      {picture.field}{model.field}
    </>
  );
}
