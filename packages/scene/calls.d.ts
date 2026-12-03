// The geometry engine's calls (ADRs 30, 31): what `openEngine` answers.

import type {
  Answer,
  Check,
  Element,
  FlowLine,
  Hit,
  Id,
  Instant,
  Kept,
  TablePart,
  Landed,
  Landing,
  Moment,
  Nearby,
  Neighbour,
  Operation,
  Powered,
  ProfileLimits,
  Ray,
  Reach,
  Reading,
  Silhouette,
  Rectangle,
  Refused,
  Sun,
  Triangle,
  YearPart,
  YearResults,
  YearRun,
  MapRun,
  Maps,
} from "./engine.d.ts";
import type { Fit, Fitting } from "./fit.d.ts";

export type * from "./fit.d.ts";

/** One scene in the engine's memory. A call the engine cannot read throws. During a drag every
 * call but `preview`, `commit`, `cancel`, `pick`, `nearby`, `elements` and `lines` is refused. */
export interface Engine {
  /** Replaces the scene with a saved document's and forgets the undo history. */
  load(document: string): Answer | Refused;
  /** The scene as one document. */
  save(): string | Refused;
  /** The occlusion bake's key (ADR 35): a SHA-256 in lowercase hex over the scene's meshes, the
   * modules' places and the neighbours shown, never the document's text, the same in every build.
   * Car places are outside it. Refused during a drag. */
  bakeKey(): string | Refused;
  /** The modules and rack fields that need a new place (ADR 31, 35): off their face, across its
   * setback, or over a roof item or a module of a lower id; a rack field is named, not its
   * modules. A Save is refused while any does, in the core as in the editor. Refused during a
   * drag. It edits nothing and is no undo step. */
  unplaced(): readonly Id[] | Refused;
  /** One operation as one undo step. */
  apply(operation: Operation): Answer | Refused;
  /** Begins a drag of an operation and shows it. Refused, no drag begins. */
  begin(operation: Operation): Answer | Refused;
  /** Shows the drag's operation with new arguments, run on the scene from before the drag; the
   * answer is what changed since the last one shown. Refused, the last valid preview stays. */
  preview(operation: Operation): Answer | Refused;
  /** Ends the drag as one undo step; the answer is empty. */
  commit(): Answer | Refused;
  /** Ends the drag with the scene as before it began. No id it showed is given out again. */
  cancel(): Answer | Refused;
  /** Takes back one of the last 200 steps. No id it deletes is given out again. */
  undo(): Answer | Refused;
  redo(): Answer | Refused;
  /** The current meshes and values of `ids` and of what they are made of. */
  read(ids: readonly Id[]): Reading | Refused;
  /** The smallest rectangle around the points of `ids` (buildings, parts or points), to place a
   * ready roof on. It edits nothing and is no undo step. */
  rectangle(ids: readonly Id[]): Rectangle | Refused;
  /** The roof of the roof face `face` no module may lie on: outside its setback, round the wall
   * lines of the parts on it and under its roof items, as triangles 1 cm over it, which may
   * overlap. A host shades it while the face is selected. It edits nothing and is no undo step. */
  keptFree(face: Id): readonly Triangle[] | Refused;
  /** Where a tap in Lay row at `landing` would lay its module, by Lay row's own snap, and why it
   * would not fit there: the editor's ghost (ADR 31). It edits nothing and is no undo step. */
  landing(landing: Landing): Landed | Refused;
  /** How many of the modules or micro-inverters a Wire drag crossed fit what they would be wired
   * into, with their count, cold voltage and limit: the drag's chip (ADR 31). It edits nothing
   * and is no undo step. */
  fit(fitting: Fitting): Fit | Refused;
  /** Takes the profile limits of the inverters without a type by device id, which the host hands
   * at load (ADR 34), in place of those handed before. They are never saved. */
  hand(limits: Readonly<Record<number, ProfileLimits>>): void;
  /** How many MPPT inputs inverter `device` has: its type's in the document, else its profile's
   * handed; null where neither lists them. It edits nothing and is no undo step. */
  inputs(device: number): number | null;
  /** What a ray strikes first, and where; null where it strikes nothing. What lies in front
   * blocks. It edits nothing and is no undo step. During a drag it answers the scene as last
   * previewed, passing through what the drag moves, its ids and what they are made of. */
  pick(ray: Ray): Hit | null | Refused;
  /** The points and edges within reach of a place on a level, the snap candidates. It edits
   * nothing and is no undo step. During a drag it answers the scene as last previewed, leaving
   * out what the drag moves, its ids and what they are made of. */
  nearby(reach: Reach): Nearby | Refused;
  /** Every element of the scene by id: its kind, building and part, and each part's standing.
   * It edits nothing and is no undo step. During a drag it
   * lists the scene as last previewed and leaves nothing out. */
  elements(): readonly Element[];
  /** Every flow line of the scene (#984), by what each runs from. It edits nothing and is no
   * undo step, and answers during a drag too. */
  lines(): readonly FlowLine[];
  /** Where the plant's strings are over a limit its inverter types or the profiles handed give
   * (ADR 34): each string's own, then each input's, at −10 °C and a 70 °C cell. It warns and
   * never refuses, edits nothing and is no undo step, and answers during a drag too. */
  check(): readonly Check[];
  /** The plant's electrical results at `instant` (ADR 34): the scene compiled into `pv`'s plant
   * and run under that weather, every string, MPPT input, inverter, micro-inverter and AC circuit
   * under the scene's ids (ADR 37, #998). A scene does not know where it
   * stands, so the instant says. It edits nothing, is no undo step, and answers during a drag
   * too. */
  results(instant: Instant): Powered;
  /** Where the sun stands at `moment` (#1003), as the plant is run under it. It reads no scene,
   * edits nothing, and answers during a drag too. */
  sun(moment: Moment): Sun;
  /** The plant's year's run (ADR 37): the scene's plant over the weather given, its shade read off
   * the shading table the engine keeps, traced again only when what shading reads changed. A
   * cable for what the scene lacks is refused `unknown_id`, a value that is no number
   * `invalid_number`. It edits nothing, is no undo step, and answers during a drag too. */
  year(run: YearRun): YearResults | Refused;
  /** The year's run over the UTC `months` of `run` alone (ADR 37, #999), 0 for January: what a
   * Web Worker answers. `run` is the run's JSON text, so a Worker hands on the text it was sent;
   * the engine parses the same text once. It keeps what it computed, each month's run under its
   * own hash, as `year` does; a month past December is refused `invalid_number`. */
  yearPart(run: string, months: readonly number[]): YearPart | Refused;
  /** The year `parts` make together, with each year's yield by `warranty`: the same bytes as
   * `year` over all their months (#999). Without a part it is refused `invalid_number`. */
  mergeYears(parts: readonly YearPart[], warranty?: YearRun["warranty"]): YearResults | Refused;
  /** Share `share` of `shares`, from 0, of the scene's shading table (ADR 37, #1009): what a Web
   * Worker traces of it, every `shares`th node of the sky. It is read off the table the engine
   * keeps where that is the scene's, and traced otherwise, keeping what the kept table holds of
   * each module; the engine's own table stays as it was. The shares of one count, joined in any
   * order, are a table `keep` takes. None once the share traced more than `atMost` cells; a share
   * that is none of `shares` is refused `invalid_number`. */
  tracePart(share: number, shares: number, atMost?: number): TablePart | Refused | undefined;
  /** What the engine keeps of its runs (#999): empty before a run. */
  kept(): Kept;
  /** Takes what an engine of the same build kept on this scene, so a run with nothing changed
   * computes nothing afresh; the table only where it was traced from this scene's shading.
   * Whether it took both. */
  keep(kept: Kept): boolean;
  /** Every roof face's irradiance map (ADR 37) under the scene's shading and the neighbours
   * handed, keyed by face id; it needs no modules. Weather or a horizon of another shape is
   * refused `invalid_number`. It edits nothing, is no undo step, and answers during a drag too. */
  maps(run: MapRun): Maps | Refused;
  /** What the scene closes of the sky seen from the module or roof face `id` (ADR 37, #1002), on
   * the shading table's grid. A id that is no module or face is refused `unknown_id` or
   * `wrong_kind`. It edits nothing, is no undo step, and answers during a drag too. */
  silhouette(id: Id): Silhouette | Refused;
  /** Hands the engine the buildings around the plant (ADR 33), in place of those handed before.
   * They are never saved. */
  surround(neighbours: readonly Neighbour[]): void;
}
