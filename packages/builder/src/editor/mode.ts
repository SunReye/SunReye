// What a mode is to the editor's controller (ADR 31, #908 Modes): one small state machine, made
// anew each time its mode is chosen, that says what a press, a move and a release do.
import type { Engine, Id, Landed, Orientation, RailingSide } from "@sunreye/scene";
import type { Box } from "./box.ts";
import type { Filter, Mode, Picked } from "./filter.ts";
import type { Camera, Canvas, Pixel, Ray, Vec3 } from "./camera.ts";
import type { Grip, Handle } from "./gizmo.ts";
import type { Item } from "./menu.ts";
import type { SnapName } from "./snap.ts";
import type { Dragging } from "./drag.ts";
import type { Known } from "./known.ts";
import type { Steps } from "./steps.ts";

/** The keys held with a pointer or a key. */
export interface Modifiers {
  readonly shift: boolean;
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly meta: boolean;
}

/** A pointer going down, moving, going up or being taken away, in scene coordinates. */
export interface PointerInput {
  readonly phase: "down" | "move" | "up" | "cancel";
  /** The browser's id for it: a second finger has another. */
  readonly id: number;
  readonly kind: "mouse" | "pen" | "touch";
  /** The button that went down or up: 0 the left, 1 the middle, 2 the right. */
  readonly button: number;
  readonly modifiers: Modifiers;
  /** From the camera through the pointer. */
  readonly ray: Ray;
  /** The canvas it is on, by the host's name; none, the editor's first. */
  readonly canvas?: string;
}

/** A pointer input and where the camera shows it on the canvas. */
export interface Pointed extends PointerInput {
  readonly pixel: Pixel;
}

/** What a mode shows beside the model. */
export interface Shown {
  /** The building Gebäude zeichnen just stood, until the next click: its roof chooser is a chip
   * beside it (ADR 35 *The roof chooser*). */
  readonly fresh?: Id;
  /** Gebäude zeichnen's outline, each corner x and z: the wall to the pointer, then the rectangle
   * to the depth under it; at `height` where it is drawn on a roof face, else on the ground. */
  readonly rectangle?: {
    readonly corners: readonly (readonly [number, number])[];
    readonly height?: number;
  };
  /** What a drawing tool's next click sets, said in the status line (ADR 31). */
  readonly waits?: Waits;
  /** Gebäude zeichnen's rectangle lies on another building's wall: it asks whether to join that
   * building (ADR 31 *Against a building*). */
  readonly asking?: true;
  /** Select's box while a Shift-drag draws it. */
  readonly box?: Box;
  /** The value box beside the pointer: a drag's values, and where typed ones go. */
  readonly values?: Values;
  /** The modules a held press lifted: a drag now moves them (ADR 31 *Holding a module*). */
  readonly lifted?: readonly Id[];
  /** Lay row's ghost: where a tap under the pointer would lay its module (ADR 31). */
  readonly ghost?: Landed;
  /** A press waits to lift a module: the host ticks until it does or is let go. */
  readonly waiting?: true;
  /** How far a Move drag has moved the selection, x and z: the gizmo follows it. */
  readonly offset?: readonly [number, number];
  /** The point or edge Edit shape has picked: what its menu and Delete act on. */
  readonly picked?: Id;
  /** Line's chain from its last point to where the pointer is. */
  readonly line?: { readonly from: Vec3; readonly to: Vec3 };
  /** The snap that caught, named beside the pointer. */
  readonly snap?: { readonly at: Pixel; readonly name: SnapName };
  /** Roof from lines' drawing picked: its lines, and the outer ones as eaves, gable ends and
   * steps. */
  readonly traced?: {
    readonly lines: readonly Id[];
    readonly eaves: readonly Id[];
    readonly gables: readonly Id[];
    readonly steps: readonly Id[];
  };
  /** Wire's modules to wire, in the order they were selected (ADR 35): the page's own. Or its
   * micro-inverters to wire into AC circuits, never both (#972). */
  readonly toWire?: readonly Id[];
  /** The things to wire are micro-inverters. */
  readonly toWireKind?: "microInverter";
  /** The modules under the micro-inverters to wire, in their order: drawn as modules to wire. */
  readonly toWireModules?: readonly Id[];
  /** The string or AC circuit Wire's last drag made or extended: its action bar names it. */
  readonly made?: Id;
  /** The string or AC circuit of the wired module a Wire drag began on, which wires nothing. */
  readonly named?: Id;
  /** The chip at the pointer while a Wire drag draws (ADR 31 *The chip*). */
  readonly chip?: Chip;
  /** The modules the drag crossed past the limit, drawn red. */
  readonly pastLimit?: readonly Id[];
  /** How many modules, or micro-inverters, the last drag crossed past the limit and left. */
  readonly unfit?: { readonly count: number; readonly microInverter: boolean };
  /** What a tap made an outer line, named beside the pointer. */
  readonly label?: { readonly at: Pixel; readonly name: "eave" | "gable" | "step" };
}

/** What a drawing tool waits for, said in the status line. Gebäude zeichnen's next click sets its
 * first corner, the wall's end or the depth; Line's and Fence's a chain's first point or the next
 * one; Roof from lines waits for an outline to pick, then for lines of it to mark. */
export type Waits = "corner" | "wall" | "depth" | "point" | "onward" | "outline" | "marking";

/** What a Wire drag's chip says: how many the string or circuit would hold, a string's cold
 * open-circuit voltage against its inverter's maximum where that is known, a circuit's most; and
 * whether some are past the limit. It stands at `at`, above it for a finger. */
export interface Chip {
  readonly at: Pixel;
  readonly touch: boolean;
  readonly count: number;
  readonly coldVoltage?: number;
  readonly maxVoltage?: number;
  readonly most?: number;
  readonly past: boolean;
}

/** The value box's values by name: `height` is an eave's, `tall` an opening's or a chimney's own,
 * `rise` how far up a drag went, `depth` a balcony's or a chimney's, `railing` a balcony's. */
export type FieldName =
  | "distance"
  | "direction"
  | "angle"
  | "length"
  | "width"
  | "depth"
  | "pitch"
  | "height"
  | "tall"
  | "rise"
  | "railing"
  | "radius";

/** One value of the value box: metres for a distance, a length, a width and a height, degrees
 * for a pitch, and degrees clockwise seen from above for a direction (from north) and an angle
 * (from where the drag began). */
export interface Field {
  readonly name: FieldName;
  readonly value: number;
}

export interface Values {
  readonly at: Pixel;
  readonly fields: readonly Field[];
}

/** The railing side selected alone, as `Desk` has it: its balcony and the side. */
export interface Railing {
  readonly balcony: Id;
  readonly side: RailingSide;
}

/** The railing side among `inspected`, where it is the one selected. */
export function railingOf(
  inspected: readonly { readonly id: Id; readonly kind: string; readonly side?: RailingSide }[],
): Railing | undefined {
  const [one, ...more] = inspected;

  return one?.kind === "railing" && one.side !== undefined && more.length === 0
    ? { balcony: one.id, side: one.side }
    : undefined;
}

/** What a mode reaches of its editor. */
export interface Desk {
  readonly camera: Camera;
  readonly canvas: Canvas;
  /** A drag that navigates, by `by` pixels: it orbits the 3D camera and pans the Plan camera. */
  readonly navigate: (by: Pixel) => void;
  /** One-step edits: refused, one changes nothing. */
  readonly steps: Readonly<Steps>;
  /** The engine's reads, as it answers them: nothing is picked or kept. */
  readonly reads: Pick<Readonly<Engine>, "pick" | "nearby" | "read" | "landing" | "fit">;
  /** The buildings the engine holds, and the building an element is of. */
  readonly known: Pick<Known, "buildings" | "buildingOf" | "elements">;
  /** The string the Strings level has picked: Wire offers it first. */
  readonly string: Id | undefined;
  /** The orientation a row on roof face `face`, or on the railing `side` of the balcony `face`,
   * names: the one chosen for new modules where it has no field, else none, so its field's holds
   * (ADR 35). */
  readonly orientationOn: (face: Id, side?: RailingSide) => Orientation | undefined;
  /** The controller's one drag: begun, shown again, then committed or cancelled. */
  readonly drag: Dragging;
  /** Milliseconds on the editor's clock. */
  readonly now: () => number;
  /** The filter in force: what a click picks. */
  readonly filter: Filter;
  /** Selects `picked` in place of the selection. */
  readonly take: (picked: readonly Picked[]) => void;
  /** Chooses `mode`, made anew: this mode is left. */
  readonly choose: (mode: Mode) => void;
  /** Selects what `ray` strikes: the frontmost object where the mode's click crosses levels
   * (ADR 31), else what the filter lets pick; `adding` adds it or takes it out. */
  readonly click: (ray: Ray, adding: boolean) => void;
  /** Selects roof face `face` and shows its roof view (ADR 32). */
  readonly face: (face: Id) => void;
  /** Adds what shows wholly inside `box` to the selection. */
  readonly box: (box: Box) => void;
  /** Outlines faintly what `ray` would pick, a mouse's or a pen's; nothing without one. */
  readonly hover: (ray: Ray | undefined, at: Pixel) => void;
  readonly selection: readonly Id[];
  /** The railing side selected alone: a balcony and its side; none otherwise. */
  readonly railing: Railing | undefined;
  /** Where the gizmo stands; none without a selection. */
  readonly grip: Grip | undefined;
  readonly handles: readonly Handle[];
}

/** One mode while it is chosen. */
export interface ChosenMode {
  readonly pointer: (input: Pointed, desk: Desk) => void;
  /** Esc: takes back what the mode holds, innermost first. False where it holds nothing, and the
   * editor returns to Select. */
  readonly escape: (desk: Desk) => boolean;
  /** Values typed into the value box, one for each of its fields. */
  readonly type?: (values: readonly number[], desk: Desk) => void;
  /** A right click let go where it was pressed: what the mode offers there, in place of the
   * selection's verbs; none where it is on nothing of the mode's. */
  readonly context?: (input: Pointed, desk: Desk) => readonly Item[] | undefined;
  /** An action asked for: true where the mode takes it, as Edit shape takes Delete for the
   * point it picked. What the mode held of it is the mode's to forget. */
  readonly act?: (action: string, desk: Desk) => boolean;
  /** Another step was taken: what the mode held of the last one goes. */
  readonly forget?: () => void;
  /** Time passed while a press is held: a press may lift what it is on. */
  readonly tick?: (desk: Desk) => void;
  /** What it shows now: another object whenever that changes, the same one while it does not. */
  readonly shown: Shown;
}

/** How far in pixels a press may move and still be let go where it was pressed: a click. */
const STILL = 4;

/** Whether a press at `from` let go at `to` is a click. */
export const still = (from: Pixel, to: Pixel): boolean =>
  Math.hypot(to[0] - from[0], to[1] - from[1]) <= STILL;

/** A button of the pointer, the right or the left: a click is a press let go where it was
 * pressed. */
export class Button {
  #pressed: { readonly id: number; readonly at: Pixel } | undefined;

  /** Answers whether `pointed` lets go of a press where it was pressed. */
  clicked({ phase, id, pixel }: Readonly<Pointed>): boolean {
    const pressed = this.#pressed;

    if (phase === "down") this.#pressed = { id, at: pixel };
    else if (phase !== "move" && pressed?.id === id) this.#pressed = undefined;

    return phase === "up" && pressed?.id === id && still(pressed.at, pixel);
  }
}

/** A mode that shows nothing. */
export const NOTHING: Shown = {};
