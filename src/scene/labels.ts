// Room names on top of the picture. They come from files of strangers, so they are only ever set as plain text.
import * as THREE from 'three';

export interface Label {
  id: string;
  /** Scene metres. */
  at: [number, number, number];
  /** A lower place for the name, taken as long as no wall is in front of it. */
  low?: number;
  title: string;
  detail: string;
  /** The shorter side of the room in metres: small rooms get small labels. */
  room: number;
}

export class Labels {
  readonly element = document.createElement('div');
  /** From the largest room to the smallest. `size` is measured once for each way a name is written. */
  private list: { label: Label; node: HTMLElement; detail: HTMLElement; size: Record<string, [number, number]> }[] = [];
  private point = new THREE.Vector3();

  constructor() {
    this.element.className = 'room-labels';
    // positions are counted from the left in every language
    this.element.dir = 'ltr';
  }

  set(labels: Label[]): void {
    this.element.replaceChildren();
    this.list = [...labels].sort((a, b) => b.room - a.room).map(label => {
      const node = document.createElement('div'), title = document.createElement('strong'), detail = document.createElement('span');
      node.className = 'room-label'; node.dir = 'auto'; node.dataset.room = label.id;
      // it has no place before the next picture
      node.style.display = 'none';
      title.textContent = label.title; detail.textContent = label.detail;
      node.append(title, detail);
      this.element.append(node);
      return { label, node, detail, size: {} };
    });
  }

  /** `scale` gives the pixels per metre at a point. */
  update(camera: THREE.Camera, width: number, height: number, hidden: (at: THREE.Vector3) => boolean, scale: (at: THREE.Vector3) => number): void {
    const taken: [number, number, number, number][] = [];
    for (const { label, node, detail, size } of this.list) {
      const p = this.point.set(...label.at);
      if (label.low !== undefined) { p.y = label.low; if (hidden(p)) p.y = label.at[1]; }
      const pixels = scale(p) * label.room;
      p.project(camera);
      const visible = p.z > -1 && p.z < 1 && pixels > 38;
      node.style.display = visible ? '' : 'none';
      if (!visible) continue;
      const large = pixels > 95, x = ((p.x + 1) / 2) * width, y = ((1 - p.y) / 2) * height;
      detail.style.display = large ? '' : 'none';
      node.classList.toggle('small', !large);
      const [w, h] = size[`${large}`] ??= [node.offsetWidth, node.offsetHeight];
      // where two names would lie on top of each other, the larger room keeps its name
      if (taken.some(t => Math.abs(t[0] - x) < (t[2] + w) / 2 && Math.abs(t[1] - y) < (t[3] + h) / 2)) { node.style.display = 'none'; continue; }
      taken.push([x, y, w, h]);
      node.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }
}
