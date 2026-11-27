// The draft mirror (ADR 31 *In memory*, #908 *Session*): the scene as of the last committed step,
// written to the browser's storage once the page is idle and never during a drag's previews, so
// a crash loses nothing; offered back on the next open, dropped once a Save is kept or declined.
import type { Engine } from "@sunreye/scene";

/** Where the browser mirrors the draft: its local storage. */
export interface Drafts {
  /** The draft mirrored; none where none is or it cannot be read. */
  readonly read: () => string | null;
  readonly write: (text: string) => void;
  readonly drop: () => void;
}

/** What a mirror is opened on. */
export interface Mirroring {
  readonly engine: Pick<Engine, "save">;
  /** None where the host keeps no draft. */
  readonly drafts?: Drafts | undefined;
  /** Runs `then` once the page is idle. */
  readonly idle: (then: () => void) => void;
}

export class Mirror {
  readonly #engine: Pick<Engine, "save">;
  readonly #drafts: Drafts | undefined;
  readonly #idle: (then: () => void) => void;
  /** The draft a crashed editor left, until it is taken or declined. */
  #offered: string | undefined;
  /** A write waits for the page to go idle. */
  #waiting = false;
  /** Bumped by a drop: a write that waited before it is not made. */
  #dropped = 0;

  constructor({ engine, drafts, idle }: Readonly<Mirroring>) {
    this.#engine = engine;
    this.#drafts = drafts;
    this.#idle = idle;
    this.#offered = drafts?.read() ?? undefined;
  }

  /** A draft is offered back. */
  get offered(): boolean {
    return this.#offered !== undefined;
  }

  /** A step was committed: the scene is written once the page is idle. Its write replaces the
   * draft offered, so the offer goes. */
  stepped(): void {
    this.#offered = undefined;

    if (this.#drafts === undefined || this.#waiting) return;

    this.#waiting = true;

    const drop = this.#dropped;

    this.#idle(() => {
      this.#write(drop);
    });
  }

  /** The draft offered, taken back; none where none is offered. */
  take(): string | undefined {
    const offered = this.#offered;

    this.#offered = undefined;

    return offered;
  }

  /** Drops the draft: it is kept by the store, or declined. */
  drop(): void {
    this.#offered = undefined;
    this.#waiting = false;
    this.#dropped += 1;
    this.#drafts?.drop();
  }

  #write(drop: number): void {
    if (drop !== this.#dropped) return;

    this.#waiting = false;

    const document = this.#engine.save();

    // Refused during a drag: written once it is idle after the drag.
    if (document instanceof Object) this.stepped();
    else this.#drafts?.write(document);
  }
}
