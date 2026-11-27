// What the surfaces around the canvas ask of the controller (#908 *Shell*, *Session*): the
// inspector's drill-in levels, which choose the filter (ADR 31 *Filters*), its foot's Save and
// day, and "Restore unsaved changes".
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Id, Operation, Refused } from "@sunreye/scene";
import type { Drafts } from "./draft.ts";
import type { Picks } from "./picks.ts";
import { Session, type Saving, type Store } from "./session.ts";

export type { Kept, Store, Unkept } from "./session.ts";

/** The inspector's drill-in levels (ADR 35 *Layout*), each by the action that opens it. */
const LEVELS = {
  "level.buildings": "buildings",
  "level.surroundings": "surroundings",
  "level.equipment": "equipment",
  "level.modules": "modules",
  "level.strings": "strings",
} as const;

type Drilled = keyof typeof LEVELS;

export type Level = (typeof LEVELS)[Drilled];

/** The filter each level puts in force, by the host's name for it. */
export type Levels = Readonly<Record<Level, string>>;

/** What the surfaces ask for without a value: a level, the root, Save, the draft's offer. */
export type Surfaced = Drilled | "root" | "save" | "restore" | "decline";

const OTHERS = new Set<string>(["root", "save", "restore", "decline"]);

export const isSurfaced = (action: string): action is Surfaced =>
  action in LEVELS || OTHERS.has(action);

/** A value entered in the inspector: one of an element's numbers, or its foot's day. */
export type Entry =
  | { readonly day: string }
  | {
      readonly id: Id;
      /** A part's eave height above what it stands on, or a roof face's pitch. */
      readonly field: "eaveHeight" | "pitch";
      readonly value: number;
    };

/** What the surfaces show. */
export interface Shell extends Saving {
  /** The level the inspector is drilled into; none at its root. */
  readonly level?: Level;
}

/** What the surfaces are opened on. */
export interface Surfacing {
  readonly engine: Readonly<Engine>;
  readonly store: Store;
  readonly now: () => number;
  readonly idle: (then: () => void) => void;
  readonly drafts?: Drafts | undefined;
  /** The host's levels; none where it has no inspector. */
  readonly levels?: Levels | undefined;
  /** The stored document the scene opens on; none for an empty scene. */
  readonly document?: string | undefined;
  /** Told what the document's load answered; knows what a part is of. */
  readonly picks: Pick<Picks, "answered" | "buildingOf">;
  /** The filter in force at the root. */
  readonly root: string;
  /** Told when a Save's answer changes what shows. */
  readonly changed: () => void;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
  /** Puts the filter named so in force. */
  readonly inForce: (name: string) => void;
}

export class Surfaces {
  readonly session: Session;
  readonly #reach: Readonly<Surfacing>;
  #level: Level | undefined;
  /** The session's state the shell was last made of. */
  #saving: Saving;
  #shown: Shell;

  /** Opens the scene on the stored document. One the engine does not read throws its refusal's
   * code: nothing is edited over a layout that cannot be shown. */
  constructor(reach: Readonly<Surfacing>) {
    const { engine, document, picks } = reach;

    if (document !== undefined) {
      const loaded = engine.load(document);

      if ("refused" in loaded) throw new Error(loaded.refused.code);

      picks.answered(loaded);
    }

    this.#reach = reach;
    this.session = new Session(reach);
    this.#saving = this.session.shown;
    this.#shown = this.#saving;
  }

  /** What they show now: another object whenever that changes. */
  get shown(): Shell {
    if (this.#saving !== this.session.shown) this.#made();

    return this.#shown;
  }

  /** Whether `surfaced` is offered now. */
  offers(surfaced: Surfaced): boolean {
    if (surfaced === "restore" || surfaced === "decline") return this.session.shown.restore;

    return surfaced === "save" || this.#reach.levels !== undefined;
  }

  act(surfaced: Surfaced): void {
    if (surfaced === "save") this.session.save();
    else if (surfaced === "decline") this.session.decline();
    else if (surfaced === "restore") this.#restore();
    else this.#drill(surfaced === "root" ? undefined : LEVELS[surfaced]);
  }

  /** A value entered: the day, or an element's number as one undo step. */
  enter(entry: Entry): void {
    if ("day" in entry) {
      this.session.day(entry.day);

      return;
    }

    const operation = this.#operationOf(entry);

    if (operation !== undefined) this.#reach.stepped(this.#reach.engine.apply(operation));
  }

  /** The operation that sets an element's number: a part's eave height is Resize's handle. */
  #operationOf({
    id,
    field,
    value,
  }: Exclude<Entry, { readonly day: string }>): Operation | undefined {
    if (field === "pitch") return { op: "setPitch", face: id, pitch: value };

    const building = this.#reach.picks.buildingOf(id);

    return building === undefined
      ? undefined
      : { op: "resize", id: building, handle: "eaveHeight", part: id, value };
  }

  /** The draft taken back: restored is not saved, a step that loads the draft. */
  #restore(): void {
    const draft = this.session.take();

    if (draft !== undefined) this.#reach.stepped(this.#reach.engine.load(draft));
  }

  /** Drills the inspector into `level`, or back to its root, and puts its filter in force. */
  #drill(level: Level | undefined): void {
    const { levels, root, inForce } = this.#reach;

    this.#level = level;
    inForce(level === undefined || levels === undefined ? root : levels[level]);
    this.#made();
  }

  #made(): void {
    const level = this.#level;

    this.#saving = this.session.shown;
    this.#shown = { ...this.#saving, ...(level !== undefined && { level }) };
  }
}
