// What an editor is opened on (#908): an engine of its own, the host's clock, store, filters
// and canvases, the stored document and where the browser keeps the last views.
import type { Datasheet, Engine, MicroInverterType, OptimizerType } from "@sunreye/scene";
import type { Options } from "../results/service.ts";
import type { StoredCorrection } from "./corrected.ts";
import type { Drafts } from "./draft.ts";
import type { PlantDevice } from "./equipment-adding.ts";
import type { Filter } from "./filter.ts";
import type { Inverter } from "./strings.ts";
import type { Levels, Store } from "./surfaces.ts";
import type { Place, Production, StoredWeather, Tier } from "./time.ts";
import type { Keeping, Look, Vec3 } from "./views.ts";

/** The time, held by the host so that a test holds it. */
export interface Clock {
  /** Milliseconds since 1970. */
  readonly now: () => number;
  /** Runs `then` once the page is idle. */
  readonly idle: (then: () => void) => void;
}

/** What the host lends the time slider and the Strings group's corrections, each where it gives
 * it (ADR 35 *Time slider*). */
export interface Timed {
  /** Where the plant stands, the admin's (ADR 9): the time slider moves the sun over it. None for
   * a viewer, for whom the sun stays put and no clear sky runs (ADR 35). */
  readonly place?: Place;
  /** The plant's IANA zone: the time slider's day and time are its wall clock; UTC where none. */
  readonly zone?: string;
  /** Each string's stored production on a day, which the time slider shows (ADR 35). */
  readonly production?: Production;
  /** The stored weather, which the builder shows at the time slider's instant (ADR 23). */
  readonly weather?: StoredWeather;
  /** Each MPPT input's learned correction as the core stores it: the Strings group shows it
   * beside the input's strings (ADR 17). None where the host reads none. */
  readonly corrections?: readonly StoredCorrection[];
}

export interface Opening extends Timed {
  /** An engine of its own: the editor edits the scene it holds. */
  readonly engine: Readonly<Engine>;
  readonly clock: Clock;
  readonly store: Store;
  /** The host's filters (ADR 31): the first is in force at the start. */
  readonly filters: readonly [Filter, ...Filter[]];
  /** The inspector is a bottom sheet over the canvas: the menu then offers Eigenschaften, and a
   * long press where Ertrag opens no menu pulls the sheet up. Never, where the host has none. */
  readonly sheeted?: () => boolean;
  /** The filter each of the inspector's levels puts in force; none without an inspector. */
  readonly levels?: Levels;
  /** The stored document the scene opens on; none for an empty scene. */
  readonly document?: string;
  /** The host's canvases by name, each with the camera it opens on (ADR 32): one canvas, or the
   * Plan and the 3D camera side by side. One 3D canvas where it names none. */
  readonly canvases?: Readonly<Record<string, Look>>;
  /** Where the browser mirrors the draft; none where it keeps none. */
  readonly drafts?: Drafts;
  /** Where the browser keeps each canvas's last view. */
  readonly views?: Keeping;
  /** When set (Hero), frames and orbits around these corners' centre with pan and cursor-zoom off. */
  readonly orbit?: () => readonly Vec3[];
  /** The module types the Modules level offers to add by value: the core's library. */
  readonly library?: readonly Datasheet[];
  /** The optimizer types the Modules level offers to add by value: the catalogue's. */
  readonly optimizers?: readonly OptimizerType[];
  /** The micro-inverter types the Modules level offers to add by value: the catalogue's. */
  readonly microInverters?: readonly MicroInverterType[];
  /** The plant's inverters a string may be wired to, pending ones included, each with its
   * profile's limits, handed to the engine at load (ADR 34). */
  readonly devices?: readonly Inverter[];
  /** The plant's devices, pending ones included, each with the kinds of equipment object it may
   * stand in the scene as (ADR 34). None knows every device: no object's device is gone. */
  readonly plant?: readonly PlantDevice[] | undefined;
  /** How the page runs its results (ADR 37): none runs none. The editor's engine merges them. */
  readonly results?: Omit<Options, "merge">;
  /** The motion tier the time slider plays at (ADR 21); full where none is given. */
  readonly motion?: () => Tier;
  /** Told the bake key (ADR 35 *Occlusion bake*) of a scene a Save kept, once the store answered
   * and where nothing was edited since; none where the host bakes none. */
  readonly bake?: ((key: string) => void) | undefined;
}
