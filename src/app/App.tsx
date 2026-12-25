// The page around the 3D picture: header, panels, messages, keys.
import { useEffect, useRef } from 'react';
import type { ViewMode } from '../scene/studio.ts';
import { Panel, TABS } from './Panels.tsx';
import { Selection } from './Selection.tsx';
import { app, home, homeTitle, openFile, say, set, setMode, setSettings, startNew, useApp, useHome, useWords, view, words } from './state.ts';
import { Choice, Icon } from './ui.tsx';
import { Viewport } from './Viewport.tsx';
import { APP_NAME } from './words.ts';

export function App() {
  const w = useWords(), lang = useApp(s => s.settings.lang), mode = useApp(s => s.mode), tab = useApp(s => s.tab), save = useApp(s => s.save), welcome = useApp(s => s.welcome);
  const past = useHome(s => s.past.length), future = useHome(s => s.future.length), plan = useHome(s => s.plan), open = useHome(s => s.open), title = homeTitle({ plan, open });
  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; document.title = `${title} · ${APP_NAME[lang]}`; }, [lang, title]);
  useKeys();
  useDroppedFiles();
  const walking = mode === 'walk';
  return (
    <div className={`app${walking ? ' walking' : ''}`}>
      <Viewport />
      <header className="top" data-covers="">
        <div className="title"><strong><bdi>{title}</bdi></strong><small role="status">{open.sample ? <>{w.sample}<span className="more">. {w.sampleMore}</span></> : w[save]}</small></div>
        <div className="history">
          <button type="button" className="icon-button" aria-label={w.undo} title={w.undo} disabled={!past} onClick={() => home.getState().undo()}><Icon name="undo" /></button>
          <button type="button" className="icon-button" aria-label={w.redo} title={w.redo} disabled={!future} onClick={() => home.getState().redo()}><Icon name="redo" /></button>
          <button type="button" className="icon-button" aria-label={w.wholeHome} title={w.wholeHome} disabled={walking} onClick={() => view.studio?.frame()}><Icon name="fit" /></button>
        </div>
        <Choice<ViewMode> hidden label={w.views} value={mode} options={[['orbit', <><Icon name="cube" />{w.view3d}</>], ['plan', <><Icon name="plan" />{w.viewPlan}</>], ['walk', <><Icon name="walk" />{w.viewWalk}</>]]} onChange={setMode} />
        <button type="button" className="button language" lang={lang === 'ar' ? 'en' : 'ar'} onClick={() => setSettings({ lang: lang === 'ar' ? 'en' : 'ar' })}>{w.language}</button>
      </header>
      {!walking && <nav className="tabs" aria-label={w.tools} data-covers={tab ? undefined : ''}>{TABS.map(([t, icon]) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => set({ tab: t === tab ? null : t, tool: null, placing: null })}><Icon name={icon} />{w[t]}</button>)}</nav>}
      {!walking && tab && <Panel tab={tab} />}
      {!walking && <Selection />}
      {!walking && welcome && !tab && open.sample && <div className="welcome"><p>{w.invite}</p><button type="button" className="button main" onClick={() => setMode('walk')}>{w.walkIn}</button><button type="button" className="button" onClick={startNew}>{w.drawOwn}</button></div>}
      <Misfits />
      <Message />
    </div>
  );
}

function Misfits() {
  const w = useWords(), misfits = useHome(s => s.misfits);
  if (!misfits.length) return null;
  return <div className="misfits" role="status"><span>{w.misfits(misfits.length)}</span><button type="button" className="button" onClick={() => { if (home.getState().bringInside().length) say({ title: words().stillOutside }); }}>{w.bringInside}</button></div>;
}

function Message() {
  const w = useWords(), message = useApp(s => s.message);
  useEffect(() => { if (!message || message.stays) return; const t = window.setTimeout(() => say(null), 6000); return () => window.clearTimeout(t); }, [message]);
  if (!message) return null;
  return (
    <div className="message" role="alert">
      <strong>{message.title}</strong>
      {message.lines && <ul>{message.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
      <div className="buttons">{message.action && <button type="button" className="button" onClick={message.action.run}>{message.action.label}</button>}<button type="button" className="button" onClick={() => say(null)}>{w.ok}</button></div>
    </div>
  );
}

function useKeys(): void {
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      const t = e.target, s = home.getState(), a = app.getState(), ctrl = e.ctrlKey || e.metaKey;
      if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || a.mode === 'walk') return;
      if (ctrl && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); return; }
      if (ctrl && e.code === 'KeyY') { e.preventDefault(); s.redo(); return; }
      const piece = s.selection?.kind === 'furniture' ? s.design.furniture.find(f => f.id === s.selection!.id) : undefined;
      if (ctrl) { if (e.code === 'KeyD' && piece) { e.preventDefault(); s.copyFurniture(piece.id); } return; }
      if (e.code === 'Escape') { if (a.placing || a.tool) set({ placing: null, tool: null }); else s.select(null); }
      if (e.code === 'KeyR') { const turn = e.shiftKey ? 15 : 90; if (a.placing) set({ placing: { ...a.placing, rotationY: a.placing.rotationY + turn } }); else if (piece) s.changeFurniture(piece.id, { rotationY: piece.rotationY + turn }); }
      if ((e.code === 'Delete' || e.code === 'Backspace') && piece) { e.preventDefault(); s.removeFurniture([piece.id]); }
      if (e.code === 'KeyF') view.studio?.frame();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
}

/** A home file can be dropped anywhere on the page. */
function useDroppedFiles(): void {
  const busy = useRef(false);
  useEffect(() => {
    const over = (e: DragEvent): void => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    const drop = (e: DragEvent): void => { const f = e.dataTransfer?.files[0]; if (!f) return; e.preventDefault(); if (busy.current) return; busy.current = true; void openFile(f).finally(() => { busy.current = false; }); };
    window.addEventListener('dragover', over); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, []);
}
