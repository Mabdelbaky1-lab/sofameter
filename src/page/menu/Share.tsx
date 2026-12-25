// A link that holds the whole home. When there can be none, the file takes its place.
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { linkOf, type HomeLink } from '../../link/home-link.ts';
import { codeOf, QR_READY } from '../../link/qr.ts';
import { PAGE } from '../../name.ts';
import type { Lang } from '../../plan/words.ts';
import { saveFile } from '../homes.ts';
import { useMark } from '../hooks.ts';
import { useLang, useSay } from '../speak.tsx';
import { home, homeTitle, tell, useHome, usePage, type WindowProps } from '../state.ts';
import type { TextKey } from '../texts.ts';
import { Button, Dialog } from '../ui.tsx';
import { codePicture } from './code.ts';

/** Where a link leads. A file on a disk has no address that another device could open. */
const ADDRESS = location.protocol === 'file:' ? PAGE : location.origin + location.pathname;

/** The link, or in words why there is none. */
type Made = HomeLink | { none: TextKey };

async function makeLink(): Promise<Made> {
  const { homeFile, active } = home.getState();
  try {
    const link = await linkOf(homeFile(), active, ADDRESS);
    return link.size === 'too-long' ? { none: 'share.toolong' } : link;
  } catch { return { none: 'share.failed' }; }
}

/** The link is ready before somebody presses a button: a browser only copies and sends in the very moment of the press. */
function useLink(): Made | null {
  const changes = useHome(s => s.revision), empty = useHome(s => !s.home.rooms.length), [link, setLink] = useState<Made | null>(null);
  useEffect(() => {
    let latest = true;
    void makeLink().then(made => { if (latest) setLink(made); });
    return () => { latest = false; };
  }, [changes]);
  return empty ? { none: 'mode.first' } : ADDRESS ? link : { none: 'share.none' };
}

/** Not every browser lets a page copy, and the small one inside a messenger often does not. */
async function copy(address: HTMLInputElement): Promise<void> {
  try { await navigator.clipboard.writeText(address.value); } catch {
    address.focus();
    address.setSelectionRange(0, address.value.length);
    if (!document.execCommand('copy')) { tell({ key: 'share.byhand', tone: 'wrong' }); return; }
  }
  tell({ key: 'save.link.done', tone: 'said' });
}

async function send(title: string, address: HTMLInputElement): Promise<void> {
  try { await navigator.share({ title, url: address.value }); } catch (error) {
    // somebody has changed their mind
    if ((error as Error).name !== 'AbortError') await copy(address);
  }
}

const listed = (words: string[], lang: Lang): string => new Intl.ListFormat(lang === 'ar' ? 'ar' : 'en-GB').format(words);

export function Share({ onClose }: WindowProps) {
  const say = useSay(), link = useLink(), buttons = useRef<HTMLDivElement>(null);
  useMark('saving');
  useMark('sharing');
  // the window has given the focus to the address. People come for the button
  useEffect(() => { buttons.current?.querySelector('button')?.focus({ preventScroll: true }); }, []);
  return (
    <Dialog title={say('save.link.title')} look={QR_READY ? 'share2' : 'share2 slim'} onClose={onClose}>
      {link && 'none' in link
        ? <><p>{say(link.none)}</p>{link.none !== 'mode.first' && <div className="two"><Button kind="strong" icon="save" onClick={saveFile}>{say('save.file')}</Button></div>}</>
        : <div className="cols"><TheLink link={link} buttons={buttons} />{QR_READY && link && <ForAnotherPhone url={link.url} />}</div>}
    </Dialog>
  );
}

function TheLink({ link, buttons }: { link: HomeLink | null; buttons: RefObject<HTMLDivElement> }) {
  const say = useSay(), lang = useLang(), reason = useId(), title = useHome(s => homeTitle(s, lang)), touch = usePage(s => s.touch), address = useRef<HTMLInputElement>(null);
  const left = link?.left.map(what => say(`share.left.${what}`)) ?? [], long = link?.size === 'long';
  return (
    <div>
      <p id={reason}>{say('share.text')}</p>
      <div className="addr"><input ref={address} readOnly aria-label={say('save.link.title')} value={link?.url ?? ''} onFocus={e => { e.currentTarget.select(); }} /></div>
      <div className="two" ref={buttons}>
        <Button kind="strong" icon="link" aria-describedby={reason} disabled={!link} onClick={() => { void copy(address.current!); }}>{say('save.link')}</Button>
        {touch && 'share' in navigator && <Button kind="outline" disabled={!link} onClick={() => { void send(title, address.current!); }}>{say('share.send')}</Button>}
      </div>
      {long && <p className="tip">{say('share.long')}</p>}
      <p className="tip">{left.length ? say('share.left.list', { list: listed(left, lang) }) : say('share.left')}</p>
      <Button icon="save" onClick={saveFile}>{say(long ? 'save.file' : 'share.file')}</Button>
    </div>
  );
}

/** Pixels for one square of the code: enough for a camera, also when there are many. A window as low as a phone held sideways has less room. */
const squareNow = (): number => (window.innerHeight < 560 ? 2 : 3);

function ForAnotherPhone({ url }: { url: string }) {
  const say = useSay(), picture = useMemo(() => { const code = codeOf(url); return code && codePicture(code, window.devicePixelRatio, squareNow()); }, [url]);
  return (
    <figure className="wide-only">
      {picture && <img src={picture.address} style={{ width: picture.side, height: picture.side }} alt={say('share.qr.name')} />}
      <figcaption>{say(picture ? 'share.qr' : 'share.qr.big')}</figcaption>
    </figure>
  );
}
