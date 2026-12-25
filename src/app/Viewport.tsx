// Connects the 3D picture to the store, and lays the few things over it that belong to it: grid, sketch, crosshair.
import { useEffect, useRef, useState } from 'react';
import type { State } from '../core/store.ts';
import type { Hit, Insets } from '../scene/studio.ts';
import { Studio, isLamp } from '../scene/studio.ts';
import { attachPointer, useIt, type Stick } from './pointer.ts';
import { app, home, say, set, setMode, useApp, useHome, useWords, view, words } from './state.ts';

export function Viewport() {
  const holder = useRef<HTMLDivElement>(null), grid = useRef<HTMLDivElement>(null), room = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false), [stick, setStick] = useState<Stick | null>(null), [ahead, setAhead] = useState<Hit | null>(null), [hint, setHint] = useState(true), [ready, setReady] = useState(false);
  const walked = useRef({ x: 0, z: 0, way: 0 });
  const w = useWords(), mode = useApp(s => s.mode), tab = useApp(s => s.tab), tool = useApp(s => s.tool), touch = window.matchMedia('(pointer: coarse)').matches;

  // the page is painted first: making the scene takes a moment, on a new device a longer one
  useEffect(() => {
    let stop: (() => void) | undefined, wait: number | undefined;
    const frame = requestAnimationFrame(() => { wait = window.setTimeout(() => { stop = begin(); }); });
    return () => { cancelAnimationFrame(frame); window.clearTimeout(wait); stop?.(); };
  }, []);

  const begin = (): (() => void) | undefined => {
    let studio: Studio, looked = 0, later: number | undefined;
    /** What stands in front of the walker. Not for every picture: it takes time, and nobody reads that fast. */
    const look = (): void => {
      looked = performance.now(); later = undefined;
      const hit = app.getState().mode === 'walk' ? view.studio?.lookTarget(2.4) ?? null : null;
      setAhead(old => (old?.target.id === hit?.target.id ? old : hit));
    };
    const drawn = (): void => {
      const s = view.studio, { sketch, mode: now } = app.getState();
      if (!s) return;
      setReady(true);
      if (now === 'plan' && grid.current) {
        const zero = s.toScreen(0, 0) ?? [0, 0];
        grid.current.style.backgroundSize = `${s.planScale}px ${s.planScale}px`;
        grid.current.style.backgroundPosition = `${zero[0]}px ${zero[1]}px`;
      }
      if (room.current) {
        room.current.hidden = !sketch;
        if (sketch) {
          const a = s.toScreen(sketch[0] / 100, sketch[1] / 100)!, b = s.toScreen(sketch[2] / 100, sketch[3] / 100)!;
          Object.assign(room.current.style, { left: `${a[0]}px`, top: `${a[1]}px`, width: `${b[0] - a[0]}px`, height: `${b[1] - a[1]}px` });
          room.current.textContent = `${sketch[2] - sketch[0]} × ${sketch[3] - sketch[1]}`;
        }
      }
      if (now === 'walk') {
        const { x, z } = s.player, w = walked.current;
        if (performance.now() - looked > 150) look(); else later ??= window.setTimeout(look, 160);
        // whoever has walked a few steps no longer needs to be told how
        w.way += Math.min(0.5, Math.hypot(x - w.x, z - w.z)); w.x = x; w.z = z;
        if (w.way > 3) setHint(false);
      }
    };
    try { studio = new Studio(holder.current!, { drawn, lost: gone => say(gone ? { title: words().lost, stays: true } : null) }, id => home.getState().pictures[id]); } catch { setFailed(true); return; }
    view.studio = studio;

    const show = (now: State, old?: State): void => {
      // the same home under a new name in the storage is no reason to move the camera
      const fresh = !old || (now.open.id !== old.open.id && now.plan !== old.plan);
      if (fresh || now.home !== old.home) studio.setHome(now.home, { frame: fresh });
      if (fresh || now.design !== old.design) studio.setDesign(now.design, { fresh });
      if (fresh || now.selection !== old.selection) studio.setSelection(now.selection);
    };
    const { settings, mode: first } = app.getState();
    studio.setSettings(settings);
    studio.setMode(first);
    show(home.getState());
    const stops = [
      home.subscribe(show),
      app.subscribe((now, old) => {
        if (now.settings !== old.settings) studio.setSettings(now.settings);
        if (now.mode !== old.mode) studio.setMode(now.mode);
        if (!now.placing && old.placing) studio.setGhost(null);
        if (now.sketch !== old.sketch) studio.wake();
      }),
      attachPointer(studio, setStick),
    ];

    // panels cover a part of the picture; the home stays in the middle of the rest
    const cover = (): void => {
      const box = holder.current!.getBoundingClientRect(), insets = coveredBy(box);
      if (insets.top + insets.bottom < box.height * 0.8 && insets.left + insets.right < box.width * 0.8 && studio.setInsets(insets)) showSelected();
    };
    const sizes = new ResizeObserver(cover), parts = new MutationObserver(() => { sizes.disconnect(); document.querySelectorAll('[data-covers]').forEach(e => sizes.observe(e)); cover(); });
    parts.observe(document.getElementById('root')!, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-covers', 'dir'] });
    sizes.observe(holder.current!);
    document.querySelectorAll('[data-covers]').forEach(e => sizes.observe(e));
    cover();
    studio.frame();
    return () => { window.clearTimeout(later); stops.forEach(stop => stop()); sizes.disconnect(); parts.disconnect(); studio.dispose(); view.studio = null; };
  };

  // keys of the walker
  useEffect(() => {
    if (mode !== 'walk') return;
    const key = (e: KeyboardEvent): void => {
      if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
      const s = view.studio;
      if (e.type === 'keydown' && e.code === 'KeyE' && !e.repeat && s) { useIt(s.lookTarget(2.4)); return; }
      if (e.type === 'keydown' && e.code === 'Escape' && !document.pointerLockElement) { setMode('orbit'); return; }
      if (/^(Arrow|Key[WASD]$|Shift)/.test(e.code)) { e.preventDefault(); s?.player.key(e.code, e.type === 'keydown'); s?.wake(); }
    };
    const stop = (): void => view.studio?.player.stop();
    window.addEventListener('keydown', key); window.addEventListener('keyup', key); window.addEventListener('blur', stop);
    view.studio?.canvas.focus({ preventScroll: true });
    walked.current = { x: view.studio?.player.x ?? 0, z: view.studio?.player.z ?? 0, way: 0 };
    setHint(true);
    const later = window.setTimeout(() => setHint(false), 15000);
    return () => {
      window.clearTimeout(later);
      window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); window.removeEventListener('blur', stop);
      if (document.pointerLockElement) document.exitPointerLock();
      setAhead(null); setStick(null);
    };
  }, [mode]);

  const usable = useUsable(ahead);
  return (
    <main className={`viewport mode-${mode}`} aria-label={w.view3d}>
      <div ref={holder} className="holder" />
      {failed ? <p className="no-graphics">{w.noWebgl}</p> : !ready && <p className="no-graphics preparing" role="status">{w.preparing}</p>}
      <div ref={grid} className="grid" hidden={mode !== 'plan' || tab !== 'rooms'} />
      <div ref={room} className="sketch" dir="ltr" hidden />
      {tool && <p className="hint" role="status">{{ room: w.drawHint, door: w.doorHint, window: w.windowHint }[tool]} <button type="button" className="link" onClick={() => set({ tool: null })}>{w.cancel}</button></p>}
      {mode === 'walk' && <>
        <span className="crosshair" aria-hidden="true" />
        {usable && !touch && <p className="usable"><kbd>{w.use_}</kbd> {usable}</p>}
        {hint && <p className="hint walk-hint">{touch ? w.walkTouch : w.walkKeys} <button type="button" className="button" onClick={() => setMode('orbit')}>{w.leave}</button></p>}
        {stick && <span className="stick" style={{ left: stick.x, top: stick.y }}><span style={{ transform: `translate(${stick.dx}px, ${stick.dy}px)` }} /></span>}
      </>}
    </main>
  );
}

/** How far panels reach into the picture from each side. `more`: a panel that is not marked with data-covers. */
export function coveredBy(box: DOMRect, more?: HTMLElement | null): Insets {
  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const e of [...document.querySelectorAll<HTMLElement>('[data-covers]'), ...(more ? [more] : [])]) {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.width > box.width * 0.6) { if (r.top < box.top + box.height / 3) insets.top = Math.max(insets.top, r.bottom - box.top); else insets.bottom = Math.max(insets.bottom, box.bottom - r.top); } else if (r.left + r.width / 2 < box.left + box.width / 2) insets.left = Math.max(insets.left, r.right - box.left); else insets.right = Math.max(insets.right, box.right - r.left);
  }
  return insets;
}

/** The picture stands still when something is selected, unless the panel about it would hide it. */
export function showSelected(): void {
  const { studio } = view, { selection } = home.getState(), panel = document.querySelector<HTMLElement>('.selection');
  if (studio && selection && panel) studio.reveal(selection, coveredBy(studio.canvas.getBoundingClientRect(), panel));
}

/** What the E key would do now. */
function useUsable(hit: Hit | null): string | null {
  const w = useWords(), open = useHome(s => s.design.openDoors), doors = useHome(s => s.home.doorsById), items = useHome(s => s.design.furniture);
  if (!hit) return null;
  if (hit.target.kind === 'surface') { const door = doors.get(hit.target.id.split('.')[0]); return door && door.kind !== 'open' ? (open.includes(door.id) ? w.closeIt : w.openIt) : null; }
  const id = hit.target.id, item = items.find(f => f.id === id);
  return item && isLamp(item) ? w.switchIt : null;
}
