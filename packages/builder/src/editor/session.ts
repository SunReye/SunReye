// The editing session's save (ADR 31 *In memory*, #908 Session): the unsaved-changes dot and
// Save, which serialises the scene once and hands it to the host's store as one layout version
// with the day it applies from. The dot clears only once the store kept what is shown.
import type { Engine } from "@sunreye/scene";

/** Why a Save was not kept: the core's code (ADR 9), or none where the core was not reached. */
export interface Unkept {
  readonly problem?: string;
}

/** One layout version as a Save writes it. */
export interface LayoutVersion {
  /** The engine's document (ADR 30). */
  readonly document: string;
  /** The instant it applies from, RFC 3339. */
  readonly appliesFrom: string;
}

/** Where the host keeps the layout: Home's core, through its layout route (ADR 9). */
export interface Store {
  /** Writes one layout version: kept, or why it is not. */
  readonly save: (version: LayoutVersion) => Promise<"kept" | Unkept>;
}

/** What the session shows. */
export interface Saving {
  /** The unsaved-changes dot. */
  readonly unsaved: boolean;
  /** A Save is under way. */
  readonly saving: boolean;
  /** Why the last Save was not kept, until the next one. */
  readonly unkept?: Unkept;
}

export interface Session {
  /** A step was made: an operation, a committed drag, an undo. */
  readonly edited: () => void;
  /** Saves, unless a Save is under way or a drag runs (ADR 31). */
  readonly save: () => void;
  /** What it shows now: another object whenever that changes. */
  readonly shown: Saving;
}

/** What a session is opened on. */
export interface Kept {
  readonly engine: Readonly<Engine>;
  readonly store: Store;
  /** Milliseconds since 1970. */
  readonly now: () => number;
  /** Told when a Save's answer changes what the session shows. */
  readonly changed: () => void;
}

/** The midnight that began the day of `now` where the person is: a layout applies from a day. */
function midnight(now: number): string {
  const day = new Date(now);

  day.setHours(0, 0, 0, 0);

  return day.toISOString();
}

/** A session on the engine's scene as loaded: nothing unsaved. */
export function openSession({ engine, store, now, changed }: Readonly<Kept>): Session {
  /** Steps made, and how many of them the store has kept. */
  let made = 0;
  let kept = 0;
  let shown: Saving = { unsaved: false, saving: false };

  async function write(version: LayoutVersion, steps: number): Promise<void> {
    const answer = await store.save(version).catch((): Unkept => ({}));

    // A step made since is not in what was kept: the dot stays.
    if (answer === "kept") kept = steps;

    shown = {
      unsaved: made !== kept,
      saving: false,
      ...(answer !== "kept" && { unkept: answer }),
    };
    changed();
  }

  return {
    edited: () => {
      made += 1;
      shown = { ...shown, unsaved: true };
    },
    save: () => {
      if (shown.saving) return;

      const document = engine.save();

      // Refused during a drag: what it shows is no step yet.
      if (document instanceof Object) return;

      shown = { unsaved: shown.unsaved, saving: true };
      void write({ document, appliesFrom: midnight(now()) }, made);
    },
    get shown() {
      return shown;
    },
  };
}
