// What the surfaces around the canvas ask of the controller (#908 *Shell*, *Session*): the
// inspector's drill-in levels, which choose the filter (ADR 31 *Filters*), its foot's Save and
// day, and "Restore unsaved changes".
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Datasheet, MicroInverterType, OptimizerType, Refused } from "@sunreye/scene";
import type { Entry } from "./entries.ts";
import { edits, type Mode } from "./filter.ts";
import { LEVELS, ownerOfAction, type Drilled, type Level, type Levels } from "./levels.ts";
import { Listing, typesOf, type Inverter, type Row, type Strings, type Wiring } from "./listing.ts";
import { isOffered, Offers, type Offered, type Offering } from "./offers.ts";
import type { Picks } from "./picks.ts";
import { Session, type Opened, type Saving } from "./session.ts";
import { Measuring, offered, presentOf, type Shell } from "./shelled.ts";
import { isStart, placing, type Start } from "./starts.ts";

export type { Store, Unkept } from "./session.ts";

export type { Shell } from "./shelled.ts";

export type { Drilled, Level, Levels } from "./levels.ts";

export type { Entry } from "./entries.ts";

/** What the surfaces ask for without a value: a level, Back, Properties, Save, the
 * draft's offer, a template, a ready shape, an opening. */
export type Surfaced =
  | Drilled
  | "back"
  | "properties"
  | "save"
  | "restore"
  | "decline"
  | Start
  | Offered;

const OTHERS = new Set<string>(["back", "properties", "save", "restore", "decline"]);

export const isSurfaced = (action: string): action is Surfaced =>
  action in LEVELS || OTHERS.has(action) || isStart(action) || isOffered(action);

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
  readonly optimizers?: readonly OptimizerType[] | undefined;
  readonly microInverters?: readonly MicroInverterType[] | undefined;
  readonly devices?: readonly Inverter[] | undefined;
  /** Each MPPT input's correction, as the host stores it. */
  readonly corrections?: Strings["corrections"];
  /** The plant's IANA zone. */
  readonly zone?: string | undefined;
  readonly plant?: Offering["plant"];
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
  /** A whole scene came, a template's or a restored draft's: the cameras frame it. */
  readonly framed: () => void;
  /** Puts the filter named so in force. */
  readonly inForce: (name: string) => void;
  /** A drag runs. */
  readonly running: () => boolean;
  readonly mode: () => Mode;
  /** The ground under the screen's middle; none where the camera sees no ground there. */
  readonly middle: () => readonly [number, number] | undefined;
}

/** What the scene opened on, told to the picks; none for an empty scene. */
function opened({ engine, document, picks }: Readonly<Surfacing>): Answer | undefined {
  const loaded = document === undefined ? undefined : engine.load(document);

  if (loaded !== undefined && "refused" in loaded) throw new Error(loaded.refused.code);

  if (loaded !== undefined) picks.answered(loaded);

  return loaded;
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
  /** The scene's elements the equipment offered was last read from. */
  #elements: Picks["known"]["elements"] = [];
  /** The Strings level as last shown. */
  #wired: Wiring | undefined;
  /** Made on first asking: the level's list reads the drag, which is made after the surfaces. */
  #shown: Shell | undefined;

  /** Opens the scene on the stored document. One the engine does not read throws its refusal's
   * code: nothing is edited over a layout that cannot be shown. */
  constructor(reach: Readonly<Surfacing>) {
    const { engine } = reach;
    const picks: Picks = reach.picks;
    const loaded = opened(reach);

    this.#reach = reach;
    // The first filter is the level it belongs to: a host with levels opens on it.
    this.#level = Object.values(LEVELS).find((level) => reach.levels?.[level] === reach.root);

    // A click on another level's object: the inspector goes there, the selection kept.
    if (reach.levels !== undefined)
      picks.pickAcross({
        levels: reach.levels,
        kept: () => this.#level,
        mode: reach.mode,
        go: (level) => void this.#drill(level),
      });

    this.adding = new Offers({
      ...reach,
      crossing: reach.levels !== undefined,
      equipping: reach.levels?.equipment === undefined ? undefined : () => this.#drill("equipment"),
      editing: () => edits(picks.filter),
    });
    this.listing = new Listing(picks, reach.running, { ...reach, devices: reach.devices ?? [] });
    this.#measuring = new Measuring(engine, picks);
    this.#templates = loaded === undefined || loaded.created.length === 0;
    this.session = new Session(reach);
    this.#saving = this.session.shown;
  }

  /** What they show now: another object whenever that changes. */
  get shown(): Shell {
    const shown = this.#shown;

    if (shown !== undefined && !this.#stale(shown)) return shown;

    return (this.#shown = this.#made());
  }

  /** Whether what `shown` was made of has changed. Only the equipment offered follows the
   * elements; a drag's previews would read them again at every one, and its end does. */
  #stale(shown: Shell): boolean {
    const { picks, running } = this.#reach;
    const reread = this.adding.equipping && !running() && this.#elements !== picks.known.elements;

    return [
      this.#saving !== this.session.shown,
      this.#inspected !== picks.shown.inspected,
      this.#listed() !== shown.listed,
      this.#wired !== this.listing.stringing.shown(this.#level),
      this.listing.devices(this.#level) !== shown.devices,
      reread,
    ].some(Boolean);
  }

  offers(surfaced: Surfaced): boolean {
    if (surfaced === "restore" || surfaced === "decline") return this.session.shown.restore;

    if (isStart(surfaced)) return this.shown.templates;

    if (isOffered(surfaced)) return this.adding.offers(surfaced);

    if (surfaced === "properties") return this.#reach.picks.selected.length > 0;

    if (surfaced === "back") return this.#reach.picks.selected.length > 0;

    return surfaced === "save" || this.#reach.levels !== undefined;
  }

  /** Does what `surfaced` asks, chosen from the `menu` or not; answers the mode it leaves the
   * editor in, where it chooses one. */
  act(surfaced: Surfaced, menu?: Picks["shown"]["menu"]): Mode | undefined {
    if (isStart(surfaced)) return this.#start(surfaced);

    if (isOffered(surfaced)) this.adding.act(surfaced, menu);
    // Back: from the selection to its level's list, where it ends.
    else if (surfaced === "back") this.listing.back();
    else if (surfaced === "properties") this.#reach.picks.inspect();
    else if (surfaced === "save") this.session.save(this.#reach.picks);
    else if (surfaced === "decline") this.session.decline();
    else if (surfaced === "restore") this.#restore();
    else {
      // A level chosen by hand: nothing stays selected, and the camera stays (ADR 31).
      this.#reach.picks.take([]);

      return this.#drill(LEVELS[surfaced]);
    }

    return undefined;
  }

  /** Goes to the level that owns `action`, chosen from an open menu or the next step's chip, where
   * the filter in force is not its level's; the selection and the camera stay (ADR 31). */
  toOwner(action: string, chosen?: "menu" | "next"): void {
    const { levels, picks } = this.#reach;
    const owner = ownerOfAction(action);
    const asked = chosen === "next" || (chosen === "menu" && picks.shown.menu !== undefined);

    if (asked && levels !== undefined && owner !== undefined && levels[owner] !== picks.filter.name)
      void this.#drill(owner);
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
    // A filter that edits nothing takes no value but the day a Save applies from, no edit itself.
    if ("day" in entry) this.session.day(entry.day);

    if ("day" in entry || !edits(this.#reach.picks.filter)) return;

    if ("laying" in entry) {
      this.adding.lay(entry.laying);
      this.#shown = this.#made();

      return;
    }

    const operation = this.#measuring.setting(entry);

    if (operation !== undefined) this.#reach.stepped(this.#reach.engine.apply(operation));
  }

  /** The draft taken back: restored is not saved, a step that loads the draft. */
  #restore(): void {
    const draft = this.session.take();

    if (draft !== undefined && this.#reach.stepped(this.#reach.engine.load(draft)))
      this.#reach.framed();
  }

  /** Drills into `level`, its filter in force; Strings enters Wire where offered (ADR 35). */
  #drill(level: Level): Mode | undefined {
    const { levels, root, inForce, picks } = this.#reach;

    this.#level = level;
    inForce(levels?.[level] ?? root);
    this.#shown = this.#made();

    return level === "strings" && picks.filter.modes.includes("wire") ? "wire" : undefined;
  }

  #made(): Shell {
    const level = this.#level;

    this.#saving = this.session.shown;
    this.#inspected = this.#reach.picks.shown.inspected;
    this.#elements = this.#reach.picks.known.elements;
    const listed = this.#listed();
    const wiring = this.listing.stringing.shown(level);

    this.#wired = wiring;

    return {
      ...this.#saving,
      templates: this.#templates && this.session.untouched && edits(this.#reach.picks.filter),
      built: this.#reach.picks.known.buildings().length > 0,
      dormers: this.adding.dormers,
      openings: this.adding.openings,
      roofItems: this.adding.roofItems,
      obstacles: this.adding.obstacles,
      equipment: this.adding.equipment,
      plant: this.#reach.plant ?? [],
      listed,
      library: level === "modules" ? offered(this.#reach.library ?? [], listed) : [],
      types: typesOf(this.#elements),
      laying: this.adding.laying,
      devices: this.listing.devices(level),
      wiring,
      ...presentOf(
        this.#reach.engine,
        { inspected: this.#inspected, elements: this.#elements, unkept: this.#saving.unkept },
        { fill: this.adding.fill, measured: this.#measuring.measured, level },
      ),
    };
  }
}
