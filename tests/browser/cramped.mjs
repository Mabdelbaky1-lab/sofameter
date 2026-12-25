// Runs inside the page, sent there as text by run.mjs. It looks at everything that can be read or pressed, as a careful person would.

/**
 * Says what is wrong, in one sentence each: something runs out of the window or lies over something else, a button is too small for
 * its words, or, with `touch`, too small for a finger. Nothing wrong gives an empty list.
 */
export function cramped(touch) {
  const PANELS = '[data-covers], [role=dialog]', PRESSED = 'button, a, input, select, summary', READ = 'h1, h2, h3, p, li', FINGER = 44;
  const nameOf = e => (e.getAttribute('aria-label') || e.innerText || e.value || e.className).replace(/\s+/g, ' ').slice(0, 50), wrong = [];
  const where = ([left, top, right, bottom]) => [left, top, right, bottom].map(Math.round).join(', ');
  const { clientWidth: width, clientHeight, scrollHeight } = document.documentElement;
  // the page with all parts scrolls as a whole, the real one never does
  const height = getComputedStyle(document.body).overflowY === 'auto' ? scrollHeight : clientHeight;
  const leaves = ([left, top, right, bottom]) => left < -0.5 || top < -0.5 || right > width + 0.5 || bottom > height + 0.5;
  /** Pixels that can be hit beyond the edge of a small button: a ::after that lies around it. */
  const reach = e => { const { content, position, top } = getComputedStyle(e, '::after'); return content !== 'none' && position === 'absolute' ? Math.max(0, -parseFloat(top)) : 0; };

  /** Some words stand outside of their button. A long name that ends in dots does not count, nor does what only decorates the button.
   *  The line of a font may be much higher than its letters: these are about as high as the size of the font. */
  const spills = e => {
    const { left, top, right, bottom } = e.getBoundingClientRect(), walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), range = document.createRange();
    const ends = p => p !== e && (getComputedStyle(p).overflow !== 'visible' || ends(p.parentElement));
    while (walk.nextNode()) {
      if (!walk.currentNode.data.trim() || ends(walk.currentNode.parentElement)) continue;
      range.selectNode(walk.currentNode);
      const half = parseFloat(getComputedStyle(walk.currentNode.parentElement).fontSize) / 2;
      if ([...range.getClientRects()].some(r => r.left < left - 1 || r.right > right + 1 || (r.top + r.bottom) / 2 - half < top - 1 || (r.top + r.bottom) / 2 + half > bottom + 1)) return true;
    }
    return false;
  };

  /** The box of an element, what a list that scrolls leaves of it, and whether it stands in a row that somebody swipes. */
  const boxes = e => {
    const { left, top, right, bottom } = e.getBoundingClientRect(), whole = [left, top, right, bottom], seen = [...whole];
    let swiped = false;
    for (let p = e; p.parentElement && getComputedStyle(p).position !== 'fixed'; ) {
      p = p.parentElement;
      const { overflowY, scrollbarWidth } = getComputedStyle(p);
      if (overflowY === 'visible') continue;
      // only such a row has no scroll bar, and the words at its end may be cut off
      swiped ||= scrollbarWidth === 'none';
      const r = p.getBoundingClientRect();
      seen[0] = Math.max(seen[0], r.left); seen[1] = Math.max(seen[1], r.top); seen[2] = Math.min(seen[2], r.right); seen[3] = Math.min(seen[3], r.bottom);
    }
    return { whole, seen, swiped };
  };
  // what lies behind a dialog, or is only read out, does not count
  const things = [...document.querySelectorAll(`${PRESSED}, ${READ}`)].filter(e => e.getClientRects().length && getComputedStyle(e).visibility === 'visible' && !e.closest('[inert], .quiet')).map(e => ({ e, name: nameOf(e), ...boxes(e) }))
    .filter(({ seen: [left, top, right, bottom] }) => right - left > 1 && bottom - top > 1);

  for (const panel of document.querySelectorAll(PANELS)) {
    const { left, top, right, bottom } = panel.getBoundingClientRect(), box = [left, top, right, bottom];
    if (right > left && leaves(box)) wrong.push(`the panel "${nameOf(panel)}" runs out of the window: ${where(box)}`);
    if (panel.scrollWidth > panel.clientWidth) wrong.push(`the panel "${nameOf(panel)}" can be pushed to the side: ${panel.scrollWidth} in ${panel.clientWidth}`);
  }
  for (const { e, name, whole: [left, top, right, bottom], seen, swiped } of things) {
    if (leaves(seen)) wrong.push(`"${name}" runs out of the window: ${where(seen)}`);
    else if (!swiped && (left < seen[0] - 1 || right > seen[2] + 1)) wrong.push(`"${name}" is cut off at its side: ${where([left, top, right, bottom])}`);
    if (e.matches(PRESSED) && spills(e)) wrong.push(`"${name}" is too small for its words`);
    if (e.matches('input') && getComputedStyle(e).textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 1) wrong.push(`"${e.value}" is cut off in its field`);
    // a field is pressed together with what stands around it, and a link in the middle of a sentence is as high as its line
    const box = ((e.matches('input, select') && e.closest('label, .val')) || e).getBoundingClientRect(), [w, h] = [box.width, box.height].map(size => size + 2 * reach(e));
    if (touch && e.matches(PRESSED) && !e.matches(':is(p, li) a') && Math.min(w, h) < FINGER - 0.5) wrong.push(`"${name}" is only ${Math.round(w)} × ${Math.round(h)}`);
  }
  /** What stays in sight while the rest of its list scrolls away behind it. */
  const staysOver = (e, other) => { for (let p = e; p; p = p.parentElement) if (getComputedStyle(p).position === 'sticky') return p.parentElement.contains(other); return false; };
  things.forEach((a, i) => things.slice(i + 1).forEach(b => {
    if (a.e.contains(b.e) || b.e.contains(a.e) || staysOver(a.e, b.e) || staysOver(b.e, a.e)) return;
    if (Math.min(a.seen[2], b.seen[2]) - Math.max(a.seen[0], b.seen[0]) > 1 && Math.min(a.seen[3], b.seen[3]) - Math.max(a.seen[1], b.seen[1]) > 1) wrong.push(`"${a.name}" lies over "${b.name}": ${where(a.seen)} and ${where(b.seen)}`);
  }));
  return wrong;
}
