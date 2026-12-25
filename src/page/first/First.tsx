// The first visit: what this page is for, beside a small furnished home. Its sofa is carried in once, and the home can be turned
// and walked through at once.
import { useEffect, useState } from 'react';
import { getIn } from '../../getin/index.ts';
import { majlis } from '../../majlis/index.ts';
import type { Studio } from '../../scene/studio.ts';
import { useHand } from '../pointer.ts';
import { useLang, useSay } from '../speak.tsx';
import { go, home, openEmpty, openSampleHome, page, showLive, useHome, usePage, type PlaceProps } from '../state.ts';
import { Button, Icon } from '../ui.tsx';
import { GateSign } from './GateSign.tsx';
import { useAnyTouch, useSmallTurn, useTurned } from './motion.ts';
import { Welcome, type Wish } from './Welcome.tsx';

export function First({ studio }: PlaceProps) {
  const say = useSay(), calm = usePage(s => s.calm), loading = usePage(s => s.picture === 'loading'), ready = usePage(s => s.still === 'gone');
  const [waiting, setWaiting] = useState(false), [over, setOver] = useState(false), [round, setRound] = useState(0), turned = useTurned(studio);
  /** With less movement the sofa waits in the gate until somebody asks for the way. */
  const runs = !!getIn && ready && !over && (round > 0 || !calm), stop = (): void => { setOver(true); };
  useHand({ click: () => true });
  useAnyTouch(runs, stop);
  useSmallTurn(getIn || calm ? null : studio);
  // the film puts its sofa in place first. Without it the live picture shows the same as the still one
  useEffect(() => { if (studio && !getIn) showLive(); }, [studio]);
  useEffect(() => { if (waiting && !loading) { setWaiting(false); go('walk'); } }, [waiting, loading]);

  const wishes: Record<Wish, () => void> = { walk: () => { setWaiting(true); }, draw: openEmpty, seats: openMajlis };
  return (
    <>
      {studio && <Film key={round} studio={studio} stopped={over} onEnd={stop} />}
      <Welcome film={!!getIn} majlis={!!majlis} waiting={waiting} onWish={wish => { wishes[wish](); }}>
        {studio && (getIn || !turned) && (
          <div className="turn">
            {getIn && (
              <Button look="again" icon={runs ? 'pause' : 'play'} onClick={() => { if (!runs) setRound(round + 1); setOver(runs); }}>
                <span className="lbl">{say(runs ? 'first.stop' : 'first.again')}</span>
              </Button>
            )}
            {!turned && <span className="drag wide-only"><Icon name="orbit" />{say('first.turn')}</span>}
          </div>
        )}
      </Welcome>
      {getIn && (studio || loading) && <GateSign studio={studio}>{say('way.spare', { n: getIn.firstSpare })}</GateSign>}
    </>
  );
}

/** The sofa goes on from the still picture, which may go as soon as the live sofa stands in the same place. */
function Film({ studio, stopped, onEnd }: { studio: Studio; stopped: boolean; onEnd(): void }) {
  const lang = useLang(), plan = useHome(s => s.plan), design = useHome(s => s.design), calm = usePage(s => s.calm), ready = usePage(s => s.still === 'gone');
  const start = { shown: { plan, design }, onShown: showLive };
  return getIn && <getIn.First {...start} lang={lang} stage={studio} calm={calm} ready={ready} stopped={stopped} onEnd={onEnd} />;
}

/** The sample that has a majlis, with the question how many people sit in it. */
function openMajlis(): void {
  openSampleHome('family');
  page.setState({ majlisRoom: home.getState().plan.rooms.find(({ use }) => use === 'guest')!.id });
}
