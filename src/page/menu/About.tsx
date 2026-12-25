// What this page is, what it cannot do, who can see a link, and what it is made of.
import { useEffect, useMemo, useState } from 'react';
import { MAKER, SOURCE } from '../../name.ts';
import { useSay } from '../speak.tsx';
import type { WindowProps } from '../state.ts';
import { Dialog, Row } from '../ui.tsx';
import { licencesOf, type Part } from './licences.ts';
import { usePages } from './pages.ts';

const TITLES = { about: 'menu.about', limits: 'about.limits', link: 'about.link', parts: 'about.parts', licence: 'about.parts' } as const;
type AboutPage = { name: Exclude<keyof typeof TITLES, 'licence'> } | { name: 'licence'; part: Part };

const LIMITS = ['shape', 'way', 'guess', 'majlis', 'kept', 'build', 'slow', 'light', 'undo', 'doors', 'tried'] as const;
const FILE = 'THIRD-PARTY.md';

export function About({ onClose }: WindowProps) {
  const say = useSay(), parts = useParts(), { shown, lead, back } = usePages<AboutPage>({ name: 'about' });
  return (
    <Dialog title={say(TITLES[shown.name])} look="about" onBack={back} onClose={onClose}>
      {shown.name === 'about' && (
        <>
          <p>{say('about.text')}</p>
          {/* the one-file version is on the disk anyway */}
          <p>{say('about.promise')}{import.meta.env.MODE !== 'single' && ` ${say('about.offline')}`}</p>
          {(['limits', 'link', 'parts'] as const).map(name => <Row key={name} leads onClick={() => { lead({ name }); }}>{say(TITLES[name])}</Row>)}
          <div className="cut" />
          <Row icon="source" href={SOURCE}>{say('bar.source')}</Row>
          {MAKER && <Row href={MAKER.link}>{say('about.by', { name: MAKER.name })}</Row>}
        </>
      )}
      {shown.name === 'limits' && <ul>{LIMITS.map(limit => <li key={limit}>{say(`about.limit.${limit}`)}</li>)}</ul>}
      {shown.name === 'link' && <p>{say('about.link.text')}</p>}
      {shown.name === 'parts' && (
        <>
          <p>{say('about.own')}</p>
          {parts.map(part => <Row key={part.name} lang="en" leads onClick={() => { lead({ name: 'licence', part }); }}><bdi>{part.name}</bdi></Row>)}
          <Row icon="source" lang="en" href={`${SOURCE}/blob/main/${FILE}`}>{FILE}</Row>
        </>
      )}
      {shown.name === 'licence' && <Licence {...shown.part} />}
    </Dialog>
  );
}

/** Long and rarely read, so they come when this window opens. Without them the row that leads to GitHub is still there. */
function useParts(): Part[] {
  const [file, setFile] = useState('');
  useEffect(() => { import('../../../THIRD-PARTY.md?raw').then(({ default: text }) => { setFile(text); }, () => undefined); }, []);
  return useMemo(() => licencesOf(file), [file]);
}

/** A licence stays in its own words, and those are English. */
const Licence = ({ name, use, licence }: Part) => (
  <div lang="en" dir="ltr">
    <h3>{name}</h3>
    {use && <p>{use.split(/(https:\S+)/).map((part, i) => (i % 2 ? <a key={part} href={part} target="_blank" rel="noreferrer">{part}</a> : part))}</p>}
    <pre>{licence}</pre>
  </div>
);
