// Small motions that show what has changed: a new room or piece grows from the floor, a piece that is turned follows, a home that is
// put away sinks into the mat. Only the picture takes its time; the home itself has changed at once.
interface Run { seconds: number; share: number; put: (share: number) => void; end?: () => void }

export class Motions {
  private runs = new Map<string, Run>();

  /** `put` gets a share that grows from 0 to 1 within `seconds`, `end` is called after the last one. A second motion of the same thing
   *  takes the place of the first. */
  run(thing: string, seconds: number, put: (share: number) => void, end?: () => void): void {
    this.runs.delete(thing);
    if (seconds > 0) { this.runs.set(thing, { seconds, share: 0, put, end }); put(0); } else { put(1); end?.(); }
  }

  has(thing: string): boolean { return this.runs.has(thing); }

  /** For something that is gone. */
  drop(thing: string): void { this.runs.delete(thing); }

  /** True when something has moved. */
  step(dt: number): boolean {
    const now = [...this.runs];
    for (const [thing, run] of now) {
      run.share = Math.min(1, run.share + dt / run.seconds);
      if (run.share === 1) this.runs.delete(thing);
      run.put(run.share);
      if (run.share === 1) run.end?.();
    }
    return now.length > 0;
  }

  finish(): void { this.step(Infinity); }

  /** Looks at things as they will be in the end. */
  ended<T>(look: () => T): T {
    const now = [...this.runs.values()];
    now.forEach(run => run.put(1));
    const seen = look();
    now.forEach(run => run.put(run.share));
    return seen;
  }
}
