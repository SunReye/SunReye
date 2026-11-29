// What the surfaces around the canvas ask of the controller (#908 *Shell*, *Session*): the
// inspector's drill-in levels, which choose the filter (ADR 31 *Filters*), its foot's Save and
// day, and "Restore unsaved changes".
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Datasheet, Engine, Ray, Refused, Triangle } from "@sunreye/scene";
import { settingOf, type Entry } from "./entries.ts";
import type { Mode } from "./filter.ts";
import { LEVELS, type Drilled, type Level, type Levels } from "./levels.ts";
import { Listing, typesOf, type Inverter, type Row, type Wiring } from "./listing.ts";
import { Measuring, type Measured } from "./measures.ts";
import { isOffered, Offers, type Offered } from "./offers.ts";
import type { Picks } from "./picks.ts";
import { Session, type Opened, type Saving } from "./session.ts";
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
  /** The Strings level's inverters, inputs and strings; none on another level. */
  readonly wiring?: Wiring;
  /** The one building or part selected: its lengths and position. */
  readonly measured?: Measured;
  /** The document's module types, by name, for a field's to be chosen. */
  readonly types: Wiring["types"];
  /** The one roof face selected where the filter picks modules: Fill face, and Clear face where
   * it holds modules. */
  readonly fill?: FaceFill;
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

/** The roof the one roof face `inspected` keeps free; none for anything else. */
function keptOf(
  engine: Pick<Engine, "keptFree">,
  inspected: Picks["shown"]["inspected"],
): readonly Triangle[] | undefined {
  const [one, ...more] = inspected;

  if (one?.kind !== "face" || more.length > 0) return undefined;

  const kept = engine.keptFree(one.id);

  return "refused" in kept ? undefined : kept;
}

/** What of `library` `listed` names no module type of, the first of each name. */
const offered = (library: readonly Datasheet[], listed: readonly Row[]): readonly Datasheet[] =>
  library.filter(
    ({ name }, at) =>
      library.findIndex((other) => other.name === name) === at &&
      !listed.some((row) => row.kind === "moduleType" && row.label === name),
  );

export class Surfaces {
  readonly session: Session;
  readonly #reach: Readonly<Surfacing>;
  readonly #offers: Offers;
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
    this.#offers = new Offers(reach);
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
      (this.#level === "strings" && this.#wired !== this.listing.wiring())
    )
      this.#shown = this.#made();

    return this.#shown;
  }

  offers(surfaced: Surfaced): boolean {
    if (surfaced === "restore" || surfaced === "decline") return this.session.shown.restore;

    if (isStart(surfaced)) return this.#shown.templates;

    if (isOffered(surfaced)) return this.#offers.offers(surfaced);

    if (surfaced === "properties") return this.#reach.picks.selected.length > 0;

    if (surfaced === "back")
      return this.#reach.picks.selected.length > 0 || this.#level !== undefined;

    return surfaced === "save" || this.#reach.levels !== undefined;
  }

  /** Does what `surfaced` asks, chosen from the `menu` or not; answers the mode it leaves the
   * editor in, where it chooses one. */
  act(surfaced: Surfaced, menu?: Picks["shown"]["menu"]): Mode | undefined {
    if (isStart(surfaced)) return this.#start(surfaced);

    if (isOffered(surfaced)) this.#offers.act(surfaced, menu);
    else if (surfaced === "back") this.#back();
    else if (surfaced === "properties") this.#reach.picks.inspect();
    else if (surfaced === "save") this.session.save(this.#reach.picks);
    else if (surfaced === "decline") this.session.decline();
    else if (surfaced === "restore") this.#restore();
    else this.#drill(surfaced === "root" ? undefined : LEVELS[surfaced]);

    return undefined;
  }

  /** What a right click along `ray` offers to add. */
  menu(ray: Ray): readonly { readonly action: Offered }[] {
    return this.#offers.menu(ray);
  }

  /** Starts the scene from a template, its building selected to be sized at once, or empty. */
  #start(start: Start): Mode | undefined {
    const operation = placing(start);

    this.#templates = false;
    this.#shown = this.#made();

    if (!this.#offers.place(operation)) return undefined;

    this.#reach.framed();

    return "resize";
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
    const listed = this.#listed();
    const kept = keptOf(this.#reach.engine, this.#inspected);
    const wiring = level === "strings" ? this.listing.wiring() : undefined;
    const fill = this.#offers.fill;

    this.#wired = wiring;

    return {
      ...this.#saving,
      templates: this.#templates && this.session.untouched,
      dormers: this.#offers.dormers,
      openings: this.#offers.openings,
      roofItems: this.#offers.roofItems,
      obstacles: this.#offers.obstacles,
      listed,
      library: level === "modules" ? offered(this.#reach.library ?? [], listed) : [],
      types: typesOf(this.#reach.picks.known.elements),
      ...(fill !== undefined && { fill }),
      ...(measured !== undefined && { measured }),
      ...(kept !== undefined && { keptFree: kept }),
      ...(wiring !== undefined && { wiring }),
      ...(level !== undefined && { level }),
    };
  }
}
