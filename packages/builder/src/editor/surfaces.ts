// What the surfaces around the canvas ask of the controller (#908 *Shell*, *Session*): the
// inspector's drill-in levels, which choose the filter (ADR 31 *Filters*), its foot's Save and
// day, and "Restore unsaved changes".
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Datasheet, Ray, Refused, Triangle } from "@sunreye/scene";
import { settingOf, type Entry } from "./entries.ts";
import type { Mode } from "./filter.ts";
import { LEVELS, type Drilled, type Level, type Levels } from "./levels.ts";
import { Listing, typesOf, type Inverter, type Row, type Wiring } from "./listing.ts";
import { isOffered, Offers, type Offered } from "./offers.ts";
import type { Picks } from "./picks.ts";
import { Session, type Opened, type Saving } from "./session.ts";
import { keptOf, Measuring, misplacedOf, offered, restringOf } from "./shelled.ts";
import type { FaceCount, Measured, Restring } from "./shelled.ts";
import { isStart, placing, type Start } from "./starts.ts";

export type { Store, Unkept } from "./session.ts";

export type { Drilled, Level, Levels } from "./levels.ts";

export type { Entry } from "./entries.ts";

/** What the surfaces ask for without a value: a level, the root, Back, Properties, Save, the
 * draft's offer, a template, a ready shape, an opening. */
export type Surfaced =
  | Drilled
  | "root"
  | "back"
  | "properties"
  | "save"
  | "restore"
  | "decline"
  | Start
  | Offered;

const OTHERS = new Set<string>(["root", "back", "properties", "save", "restore", "decline"]);

export const isSurfaced = (action: string): action is Surfaced =>
  action in LEVELS || OTHERS.has(action) || isStart(action) || isOffered(action);

export interface Shell extends Saving {
  /** The level the inspector is drilled into; none at its root. */
  readonly level?: Level;
  /** An empty scene offers the templates, until one is chosen or a step taken. */
  readonly templates: boolean;
  /** The add list offers the ready dormers: one sloped roof face is selected. */
  readonly dormers: boolean;
  /** The add list offers the openings: the filter picks them and a wall stands. */
  readonly openings: boolean;
  /** The add list offers the roof items: the filter picks them and a face is selected. */
  readonly roofItems: boolean;
  /** The add list offers the obstacles: the filter picks them. */
  readonly obstacles: boolean;
  /** The objects the level lists; none at the root. */
  readonly listed: readonly Row[];
  /** The library's module types the Modules level offers, but those of the document's names. */
  readonly library: readonly Datasheet[];
  /** The roof the one roof face selected keeps free of modules, shaded; none without one. */
  readonly keptFree?: readonly Triangle[];
  /** The Strings level's inverters, inputs and strings: on it, and where the filter offers Wire. */
  readonly wiring?: Wiring | undefined;
  /** The one building or part selected: its lengths and position. */
  readonly measured?: Measured;
  /** The document's module types, by name, for a field's to be chosen. */
  readonly types: Wiring["types"];
  /** The one roof face selected where the filter picks modules: Fill face, and Clear face where
   * it holds modules. */
  readonly fill?: FaceFill;
  /** The one module selected: its string and those it may join. */
  readonly restring?: Restring;
  /** What new modules are laid by: a face's without a field, and Fill face's rules. */
  readonly laying: Offers["laying"];
  /** The roof faces of the modules a refused Save named, each with how many. */
  readonly misplaced?: readonly FaceCount[];
}

export interface FaceFill {
  readonly clear: boolean;
}

export interface Surfacing extends Opened {
  /** The host's levels; none where it has no inspector. */
  readonly levels?: Levels | undefined;
  /** The stored document the scene opens on; none for an empty scene. */
  readonly document?: string | undefined;
  /** Told what the document's load answered; knows what a part is of. */
  readonly picks: Picks;
  /** The filter in force at the root. */
  readonly root: string;
  readonly library?: readonly Datasheet[] | undefined;
  readonly devices?: readonly Inverter[] | undefined;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
  /** A whole scene came, a template's or a restored draft's: the cameras frame it. */
  readonly framed: () => void;
  /** Puts the filter named so in force. */
  readonly inForce: (name: string) => void;
  /** A drag runs. */
  readonly running: () => boolean;
  /** The ground under the screen's middle; none where the camera sees no ground there. */
  readonly middle: () => readonly [number, number] | undefined;
}

export class Surfaces {
  readonly session: Session;
  readonly #reach: Readonly<Surfacing>;
  /** What the lists and menus add, and what new modules are laid by. */
  readonly adding: Offers;
  /** The level's list, and what a row clicked selects. */
  readonly listing: Listing;
  readonly #measuring: Measuring;
  #level: Level | undefined;
  /** The scene opened empty and no template was declined. */
  #templates: boolean;
  /** The session's state and the selection the shell was last made of. */
  #saving: Saving;
  #inspected: Picks["shown"]["inspected"] = [];
  /** The Strings level as last shown. */
  #wired: Wiring | undefined;
  #shown: Shell;

  /** Opens the scene on the stored document. One the engine does not read throws its refusal's
   * code: nothing is edited over a layout that cannot be shown. */
  constructor(reach: Readonly<Surfacing>) {
    const { engine, document, picks } = reach;

    const loaded = document === undefined ? undefined : engine.load(document);

    if (loaded !== undefined && "refused" in loaded) throw new Error(loaded.refused.code);

    if (loaded !== undefined) picks.answered(loaded);

    this.#reach = reach;
    this.adding = new Offers(reach);
    this.listing = new Listing(picks, reach.running, { engine, devices: reach.devices ?? [] });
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
      this.#listed() !== this.#shown.listed ||
      this.#wired !== this.listing.stringing.shown(this.#level)
    )
      this.#shown = this.#made();

    return this.#shown;
  }

  offers(surfaced: Surfaced): boolean {
    if (surfaced === "restore" || surfaced === "decline") return this.session.shown.restore;

    if (isStart(surfaced)) return this.#shown.templates;

    if (isOffered(surfaced)) return this.adding.offers(surfaced);

    if (surfaced === "properties") return this.#reach.picks.selected.length > 0;

    if (surfaced === "back")
      return this.#reach.picks.selected.length > 0 || this.#level !== undefined;

    return surfaced === "save" || this.#reach.levels !== undefined;
  }

  /** Does what `surfaced` asks, chosen from the `menu` or not; answers the mode it leaves the
   * editor in, where it chooses one. */
  act(surfaced: Surfaced, menu?: Picks["shown"]["menu"]): Mode | undefined {
    if (isStart(surfaced)) return this.#start(surfaced);

    if (isOffered(surfaced)) this.adding.act(surfaced, menu);
    else if (surfaced === "back") this.#back();
    else if (surfaced === "properties") this.#reach.picks.inspect();
    else if (surfaced === "save") this.session.save(this.#reach.picks);
    else if (surfaced === "decline") this.session.decline();
    else if (surfaced === "restore") this.#restore();
    else return this.#drill(surfaced === "root" ? undefined : LEVELS[surfaced]);

    return undefined;
  }

  /** What a right click along `ray` offers to add. */
  menu(ray: Ray): ReturnType<Offers["menu"]> {
    return this.adding.menu(ray);
  }

  /** Starts the scene from a template, its building selected to be sized at once, or empty. */
  #start(start: Start): Mode | undefined {
    const operation = placing(start);

    this.#templates = false;
    this.#shown = this.#made();

    if (!this.adding.place(operation)) return undefined;

    this.#reach.framed();

    return "resize";
  }

  /** The rows of the level in force. */
  #listed(): readonly Row[] {
    return this.listing.rows(this.#level);
  }

  /** A value entered: the day, the laying, or an element's number as one undo step. */
  enter(entry: Entry): void {
    if ("day" in entry) {
      this.session.day(entry.day);

      return;
    }

    if ("laying" in entry) {
      this.adding.lay(entry.laying);
      this.#shown = this.#made();

      return;
    }

    const { engine, picks, stepped } = this.#reach;
    const measuring = this.#measuring;

    const operation = settingOf(
      entry,
      (id, field, value) => measuring.operationOf(id, field, value),
      picks.known,
    );

    if (operation !== undefined) stepped(engine.apply(operation));
  }

  /** Back in the inspector: from the selection to its level, from a level to the root. */
  #back(): void {
    if (this.#reach.picks.selected.length > 0) this.#reach.picks.take([]);
    else void this.#drill();
  }

  /** The draft taken back: restored is not saved, a step that loads the draft. */
  #restore(): void {
    const draft = this.session.take();

    if (draft !== undefined && this.#reach.stepped(this.#reach.engine.load(draft)))
      this.#reach.framed();
  }

  /** Drills the inspector into `level`, or back to its root, and puts its filter in force; the
   * Strings level enters Wire where its filter offers it (ADR 35). */
  #drill(level?: Level): Mode | undefined {
    const { levels, root, inForce, picks } = this.#reach;

    this.#level = level;
    inForce(level === undefined || levels === undefined ? root : levels[level]);
    this.#shown = this.#made();

    return level === "strings" && picks.filter.modes.includes("wire") ? "wire" : undefined;
  }

  #made(): Shell {
    const level = this.#level;
    const measured = this.#measuring.measured;

    this.#saving = this.session.shown;
    this.#inspected = this.#reach.picks.shown.inspected;
    const listed = this.#listed();
    const kept = keptOf(this.#reach.engine, this.#inspected);
    const wiring = this.listing.stringing.shown(level);
    const fill = this.adding.fill;
    const { elements } = this.#reach.picks.known;
    const restring = restringOf(this.#reach.engine, this.#inspected, elements);
    const misplaced = misplacedOf(this.#reach.engine, elements, this.#saving.unkept);

    this.#wired = wiring;

    return {
      ...this.#saving,
      templates: this.#templates && this.session.untouched,
      dormers: this.adding.dormers,
      openings: this.adding.openings,
      roofItems: this.adding.roofItems,
      obstacles: this.adding.obstacles,
      listed,
      library: level === "modules" ? offered(this.#reach.library ?? [], listed) : [],
      types: typesOf(elements),
      laying: this.adding.laying,
      wiring,
      ...(fill !== undefined && { fill }),
      ...(restring !== undefined && { restring }),
      ...(misplaced !== undefined && { misplaced }),
      ...(measured !== undefined && { measured }),
      ...(kept !== undefined && { keptFree: kept }),
      ...(level !== undefined && { level }),
    };
  }
}
