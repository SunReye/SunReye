// What the surfaces around the canvas ask of the controller (#908 *Shell*, *Session*): the
// inspector's drill-in levels, which choose the filter (ADR 31 *Filters*), its foot's Save and
// day, and "Restore unsaved changes".
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Id, Operation, Property, Ray, Refused } from "@sunreye/scene";
import type { Drafts } from "./draft.ts";
import type { Mode } from "./filter.ts";
import { Listing, type Row } from "./listing.ts";
import { Measuring, type Measure, type Measured } from "./measures.ts";
import type { Inspected } from "./picking.ts";
import type { Picks } from "./picks.ts";
import { isReady, madeBy, Readies, slopedOf, type Ready } from "./ready.ts";
import { Session, type Saving, type Store } from "./session.ts";
import { isStart, placing, type Start } from "./starts.ts";

export type { Store, Unkept } from "./session.ts";

/** The inspector's drill-in levels (ADR 35 *Layout*), each by the action that opens it. */
const LEVELS = {
  "level.buildings": "buildings",
  "level.surroundings": "surroundings",
  "level.equipment": "equipment",
  "level.modules": "modules",
  "level.strings": "strings",
} as const;

export type Drilled = keyof typeof LEVELS;

export type Level = (typeof LEVELS)[Drilled];

/** The filter each level puts in force, by the host's name for it. */
export type Levels = Readonly<Record<Level, string>>;

/** What the surfaces ask for without a value: a level, the root, Back, Properties, Save, the
 * draft's offer, a template, a ready shape. */
export type Surfaced =
  | Drilled
  | "root"
  | "back"
  | "properties"
  | "save"
  | "restore"
  | "decline"
  | Start
  | Ready;

const OTHERS = new Set<string>(["root", "back", "properties", "save", "restore", "decline"]);

export const isSurfaced = (action: string): action is Surfaced =>
  action in LEVELS || OTHERS.has(action) || isStart(action) || isReady(action);

/** A value entered in the inspector: one of an element's numbers or properties, or its foot's day. */
export type Entry =
  | { readonly day: string }
  | ({ readonly ids: readonly Id[] } & Property)
  | {
      readonly id: Id;
      /** A part's eave height above what it stands on, a roof face's pitch, or a building's or
       * part's measure. */
      readonly field: "eaveHeight" | "pitch" | Measure;
      readonly value: number;
    };

export interface Shell extends Saving {
  /** The level the inspector is drilled into; none at its root. */
  readonly level?: Level;
  /** An empty scene offers the templates, until one is chosen or a step taken. */
  readonly templates: boolean;
  /** The add list offers the ready dormers: one sloped roof face is selected. */
  readonly dormers: boolean;
  /** The objects the level lists; none at the root. */
  readonly listed: readonly Row[];
  /** The one building or part selected: its lengths and position. */
  readonly measured?: Measured;
}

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
  readonly picks: Picks;
  /** The filter in force at the root. */
  readonly root: string;
  /** Told when a Save's answer changes what shows. */
  readonly changed: () => void;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
  /** A whole scene came, a template's or a restored draft's: the cameras frame it. */
  readonly framed: () => void;
  /** Puts the filter named so in force. */
  readonly inForce: (name: string) => void;
  /** A drag runs. */
  readonly running: () => boolean;
}

export class Surfaces {
  readonly session: Session;
  readonly #reach: Readonly<Surfacing>;
  readonly #ready: Readies;
  /** The level's list, and what a row clicked selects. */
  readonly listing: Listing;
  readonly #measuring: Measuring;
  #level: Level | undefined;
  /** The scene opened empty and no template was declined. */
  #templates: boolean;
  /** The session's state and the selection the shell was last made of. */
  #saving: Saving;
  #inspected: readonly Inspected[] = [];
  #shown: Shell;

  /** Opens the scene on the stored document. One the engine does not read throws its refusal's
   * code: nothing is edited over a layout that cannot be shown. */
  constructor(reach: Readonly<Surfacing>) {
    const { engine, document, picks } = reach;

    const loaded = document === undefined ? undefined : engine.load(document);

    if (loaded !== undefined && "refused" in loaded) throw new Error(loaded.refused.code);

    if (loaded !== undefined) picks.answered(loaded);

    this.#reach = reach;
    this.#ready = new Readies({ engine, known: picks.known });
    this.listing = new Listing(picks, reach.running);
    this.#measuring = new Measuring(engine, picks);
    this.#templates = loaded === undefined || loaded.created.length === 0;
    this.session = new Session(reach);
    this.#saving = this.session.shown;
    this.#shown = this.#made();
  }

  /** What they show now: another object whenever that changes. */
  get shown(): Shell {
    if (
      this.#saving !== this.session.shown ||
      this.#inspected !== this.#reach.picks.shown.inspected ||
      this.#listed() !== this.#shown.listed
    )
      this.#shown = this.#made();

    return this.#shown;
  }

  offers(surfaced: Surfaced): boolean {
    if (surfaced === "restore" || surfaced === "decline") return this.session.shown.restore;

    if (isStart(surfaced)) return this.#shown.templates;

    if (isReady(surfaced))
      return this.#ready.offers(surfaced, this.#reach.picks.shown.menu !== undefined, this.#sloped);

    if (surfaced === "properties") return this.#reach.picks.selected.length > 0;

    if (surfaced === "back")
      return this.#reach.picks.selected.length > 0 || this.#level !== undefined;

    return surfaced === "save" || this.#reach.levels !== undefined;
  }

  /** Does what `surfaced` asks, chosen from the `menu` or not; answers the mode it leaves the
   * editor in, where it chooses one. */
  act(surfaced: Surfaced, menu: boolean): Mode | undefined {
    if (isStart(surfaced)) return this.#start(surfaced);

    if (isReady(surfaced)) this.#place(this.#ready.operationOf(surfaced, menu, this.#sloped));
    else if (surfaced === "back") this.#back();
    else if (surfaced === "properties") this.#reach.picks.inspect();
    else if (surfaced === "save") this.session.save();
    else if (surfaced === "decline") this.session.decline();
    else if (surfaced === "restore") this.#restore();
    else this.#drill(surfaced === "root" ? undefined : LEVELS[surfaced]);

    return undefined;
  }

  /** The ready shapes a right click along `ray` offers: dormers on a sloped roof face where
   * parts are picked, roofs on empty ground where the filter draws. */
  menu(ray: Ray): readonly { readonly action: Ready }[] {
    return this.#ready.menu(ray, this.#reach.picks.filter);
  }

  /** The one sloped roof face selected. */
  get #sloped(): Id | undefined {
    return slopedOf(this.#reach.picks.shown.inspected);
  }

  /** Starts the scene from a template, its building selected to be sized at once, or empty. */
  #start(start: Start): Mode | undefined {
    const operation = placing(start);

    this.#templates = false;
    this.#shown = this.#made();

    if (operation === undefined || !this.#place(operation)) return undefined;

    this.#reach.framed();

    return "resize";
  }

  /** Runs `operation` as one undo step and selects what it made, where the filter picks it, else
   * keeps the selection; answers whether it was taken. */
  #place(operation: Operation | undefined): boolean {
    const { engine, stepped, picks } = this.#reach;
    const answer = operation === undefined ? undefined : engine.apply(operation);

    if (answer === undefined || !stepped(answer) || "refused" in answer) return false;

    const made = madeBy(answer).filter(({ kind }) => picks.filter.pickable.includes(kind));

    if (made.length > 0) picks.take(made);

    return true;
  }

  /** The rows of the level in force. */
  #listed(): readonly Row[] {
    return this.listing.rows(this.#level);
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

  /** The operation that sets an element's number or property: a part's eave height is Resize's
   * handle, a property `set`. */
  #operationOf(entry: Exclude<Entry, { readonly day: string }>): Operation | undefined {
    if ("property" in entry) return { op: "set", ...entry };

    const { id, field, value } = entry;

    if (field === "pitch") return { op: "setPitch", face: id, pitch: value };

    if (field !== "eaveHeight") return this.#measuring.operationOf(id, field, value);

    const building = this.#reach.picks.known.buildingOf(id);

    return building === undefined
      ? undefined
      : { op: "resize", id: building, handle: "eaveHeight", part: id, value };
  }

  /** Back in the inspector: from the selection to its level, from a level to the root. */
  #back(): void {
    if (this.#reach.picks.selected.length > 0) this.#reach.picks.take([]);
    else this.#drill();
  }

  /** The draft taken back: restored is not saved, a step that loads the draft. */
  #restore(): void {
    const draft = this.session.take();

    if (draft !== undefined && this.#reach.stepped(this.#reach.engine.load(draft)))
      this.#reach.framed();
  }

  /** Drills the inspector into `level`, or back to its root, and puts its filter in force. */
  #drill(level?: Level): void {
    const { levels, root, inForce } = this.#reach;

    this.#level = level;
    inForce(level === undefined || levels === undefined ? root : levels[level]);
    this.#shown = this.#made();
  }

  #made(): Shell {
    const level = this.#level;
    const measured = this.#measuring.measured;

    this.#saving = this.session.shown;
    this.#inspected = this.#reach.picks.shown.inspected;

    return {
      ...this.#saving,
      templates: this.#templates && this.session.untouched,
      dormers: slopedOf(this.#inspected) !== undefined,
      listed: this.#listed(),
      ...(measured !== undefined && { measured }),
      ...(level !== undefined && { level }),
    };
  }
}
