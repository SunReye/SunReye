// The editing session's save (ADR 31 *In memory*, #908 Session): the unsaved-changes dot, Save,
// which serialises the scene once and hands it to the host's store as one layout version from
// the day chosen, and the draft mirrored in the browser. The dot clears only once the store kept
// what is shown.
import { keyed } from "./key.ts";
import type { Engine, Id } from "@sunreye/scene";
import { Mirror, type Drafts } from "./draft.ts";
import type { Picks } from "./picks.ts";
import type { Bakes } from "./baker.ts";

/** Why a Save was not kept: the core's code (ADR 9), or none where the core was not reached. */
export interface Unkept {
  readonly problem?: string;
  /** The modules that need a new place, where the refusal names them (ADR 31). */
  readonly modules?: readonly Id[];
}

/** What the core answered a Save it kept. */
export interface Kept {
  /** The instant the layout applies from, RFC 3339. */
  readonly appliesFrom: string;
  /** The layout's warnings, in the host's words. */
  readonly warnings: readonly string[];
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
  readonly save: (version: LayoutVersion) => Promise<Kept | Unkept>;
  /** Where the scenes' occlusion bakes are kept (ADR 35); none where the host keeps none. */
  readonly bakes?: Bakes;
}

export interface Saving {
  /** The unsaved-changes dot. */
  readonly unsaved: boolean;
  readonly saving: boolean;
  /** What the last Save's answer kept, until the next Save. */
  readonly kept?: Kept;
  /** Why the last Save was not kept, until the next one. */
  readonly unkept?: Unkept;
  /** The day the layout applies from, `YYYY-MM-DD` where the person is. */
  readonly day: string;
  /** "Restore unsaved changes" is offered: a crashed editor left a draft. */
  readonly restore: boolean;
}

export interface Opened {
  readonly engine: Readonly<Engine>;
  readonly store: Store;
  /** Milliseconds since 1970. */
  readonly now: () => number;
  /** Runs `then` once the page is idle. */
  readonly idle: (then: () => void) => void;
  /** Where the browser mirrors the draft; none where it keeps none. */
  readonly drafts?: Drafts | undefined;
  /** Told when a Save's answer changes what the session shows. */
  readonly changed: () => void;
  /** Told the bake key of a scene a Save kept, where nothing was edited since. */
  readonly bake?: ((key: string) => void) | undefined;
}

const two = (n: number): string => String(n).padStart(2, "0");

/** The day of `now` where the person is, `YYYY-MM-DD`. */
function dayOf(now: number): string {
  const day = new Date(now);

  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}

/** The midnight that began `day` where the person is: a layout applies from a day. */
function midnight(day: string): string {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);

  return new Date(year, month - 1, date).toISOString();
}

/** Selects `modules`, which a refused Save named. */
const picked = (picks: Pick<Picks, "take">, modules: readonly Id[]): void => {
  picks.take(modules.map((id) => ({ id, kind: "module" })));
};

/** A session on the engine's scene as loaded: nothing unsaved. */
export class Session {
  readonly #engine: Readonly<Engine>;
  readonly #store: Store;
  readonly #changed: () => void;
  readonly #bake: ((key: string) => void) | undefined;
  readonly #mirror: Mirror;
  /** Steps made, and how many of them the store has kept. */
  #made = 0;
  #kept = 0;
  #shown: Saving;

  constructor({ engine, store, now, idle, drafts, changed, bake }: Readonly<Opened>) {
    this.#engine = engine;
    this.#store = store;
    this.#changed = changed;
    this.#bake = bake;
    this.#mirror = new Mirror({ engine, drafts, idle });
    this.#shown = {
      unsaved: false,
      saving: false,
      day: dayOf(now()),
      restore: this.#mirror.offered,
    };
  }

  /** What it shows now: another object whenever that changes. */
  get shown(): Saving {
    return this.#shown;
  }

  /** No step was made since the scene opened. */
  get untouched(): boolean {
    return this.#made === 0;
  }

  /** A step was made: an operation, a committed drag, an undo. */
  // fallow-ignore-next-line unused-class-member -- reached by the steps and the drag through `Pick<Session>`.
  edited(): void {
    this.#made += 1;
    this.#mirror.stepped();
    this.#shown = { ...this.#shown, unsaved: true, restore: this.#mirror.offered };
  }

  /** Saves, unless a Save is under way or a drag runs (ADR 31), or a module needs a new place:
   * the core would refuse it (ADR 34), so they are selected in `picks`. */
  save(picks: Pick<Picks, "take">): void {
    if (this.#shown.saving) return;

    const document = this.#engine.save();

    // Refused during a drag: what it shows is no step yet.
    if (document instanceof Object) return;

    const unplaced = this.#engine.unplaced();

    // Refused during a drag, as the save above would have been.
    if ("refused" in unplaced) return;

    if (unplaced.length > 0) {
      const { unsaved, day, restore } = this.#shown;

      // A refusal replaces what the last Save kept.
      this.#shown = {
        unsaved,
        saving: false,
        day,
        restore,
        unkept: { problem: "layout.module-place", modules: unplaced },
      };
      picked(picks, unplaced);

      return;
    }

    const { unsaved, day, restore } = this.#shown;

    this.#shown = { unsaved, saving: true, day, restore };

    const key = this.#engine.bakeKey();

    void this.#written(
      { document, appliesFrom: midnight(day) },
      this.#made,
      picks,
      // Refused during a drag, as the save above would have been.
      key instanceof Object ? undefined : key,
    );
  }

  /** Chooses the day the layout applies from, `YYYY-MM-DD`. */
  day(day: string): void {
    this.#shown = { ...this.#shown, day };
  }

  /** The draft offered back, taken: its document; none where none is offered. */
  take(): string | undefined {
    const taken = this.#mirror.take();

    this.#shown = { ...this.#shown, restore: this.#mirror.offered };

    // One mirrored before documents had keys gets one, so each save after names it (ADR 34).
    return taken === undefined ? undefined : keyed(taken);
  }

  /** Declines the draft offered back: it is dropped. */
  decline(): void {
    this.#mirror.drop();
    this.#shown = { ...this.#shown, restore: false };
  }

  /** Writes `version`, made at `steps`; once kept with nothing edited since, tells `key`, the
   * scene's bake key: an edit since is a later Save's. */
  async #written(
    version: LayoutVersion,
    steps: number,
    picks: Pick<Picks, "take">,
    key: string | undefined,
  ): Promise<void> {
    if ((await this.#write(version, steps, picks)) && key !== undefined) this.#bake?.(key);
  }

  /** Writes `version`, made at `steps`: whether the store kept it with nothing edited since. */
  async #write(
    version: LayoutVersion,
    steps: number,
    picks: Pick<Picks, "take">,
  ): Promise<boolean> {
    const answer = await this.#store.save(version).catch((): Unkept => ({}));
    const taken = "appliesFrom" in answer;

    // A step made since is not in what was kept: the dot stays, and so does its draft.
    if (taken) this.#kept = steps;

    const whole = taken && this.#made === this.#kept;

    if (whole) this.#mirror.drop();

    const { day, restore } = this.#shown;

    this.#shown = {
      unsaved: this.#made !== this.#kept,
      saving: false,
      day,
      restore,
      ...(taken ? { kept: answer } : { unkept: answer }),
    };

    if (!taken && answer.modules !== undefined) picked(picks, answer.modules);
    this.#changed();

    return whole;
  }
}
