// What a mode is to the editor's controller (ADR 31, #908 Modes): one small state machine, made
// anew each time its mode is chosen, that says what a press, a move and a release do.
import type { Answer, Id, Operation } from "@sunreye/scene";
import type { Box } from "./box.ts";
import type { Mode, Picked } from "./filter.ts";
import type { Camera, Canvas, Pixel, Ray, Vec3 } from "./camera.ts";
import type { Grip, Handle } from "./gizmo.ts";
import type { Item } from "./menu.ts";
import type { SnapName } from "./snap.ts";
import type { Reads } from "./steps.ts";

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
  /** Rectangle's first corner and where the pointer is, each x and z, until the second click. */
  readonly rectangle?: {
    readonly from: readonly [number, number];
    readonly to: readonly [number, number];
  };
  /** Select's box while a Shift-drag draws it. */
  readonly box?: Box;
  /** The value box beside the pointer: a drag's values, and where typed ones go. */
  readonly values?: Values;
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
  /** What a tap made an outer line, named beside the pointer. */
  readonly label?: { readonly at: Pixel; readonly name: "eave" | "gable" | "step" };
}

/** One value of the value box: metres for a distance, a length, a width and a height, degrees
 * for a pitch, and degrees clockwise seen from above for a direction (from north) and an angle
 * (from where the drag began). */
export interface Field {
  readonly name: "distance" | "direction" | "angle" | "length" | "width" | "pitch" | "height";
  readonly value: number;
}

export interface Values {
  readonly at: Pixel;
  readonly fields: readonly Field[];
}

/** What a mode reaches of its editor. */
export interface Desk {
  readonly camera: Camera;
  readonly canvas: Canvas;
  /** A drag that navigates, by `by` pixels: it orbits the 3D camera and pans the Plan camera. */
  readonly drag: (by: Pixel) => void;
  /** Runs `operation` as one undo step. Refused, it changes nothing and answers false. */
  readonly edit: (operation: Operation) => boolean;
  /** Runs `operation` as one undo step and answers what it changed; refused, nothing. */
  readonly step: (operation: Operation) => Answer | undefined;
  /** The engine's reads, as it answers them: nothing is picked or kept. */
  readonly reads: Reads;
  /** The buildings the engine's answers named. */
  readonly buildings: () => readonly Id[];
  /** The building `id` is, or is of. */
  readonly buildingOf: (id: Id) => Id | undefined;
  /** Selects `picked` in place of the selection. */
  readonly take: (picked: readonly Picked[]) => void;
  /** Chooses `mode`, made anew: this mode is left. */
  readonly choose: (mode: Mode) => void;
  /** Selects what `ray` strikes, as the filter lets pick it; `adding` adds it or takes it out. */
  readonly click: (ray: Ray, adding: boolean) => void;
  /** Adds what shows wholly inside `box` to the selection. */
  readonly box: (box: Box) => void;
  /** Outlines faintly what `ray` would pick, a mouse's or a pen's; nothing without one. */
  readonly hover: (ray: Ray | undefined) => void;
  readonly selection: readonly Id[];
  /** Where the gizmo stands; none without a selection. */
  readonly grip: Grip | undefined;
  /** The mode's handles shown now. */
  readonly handles: readonly Handle[];
  /** Begins a drag of `operation`. Refused, no drag begins and it answers false. */
  readonly begin: (operation: Operation) => boolean;
  /** Shows the drag with new arguments. Refused, the last valid one stays and it answers false. */
  readonly preview: (operation: Operation) => boolean;
  /** Ends the drag as one undo step: the last valid preview. */
  readonly commit: () => void;
  /** Ends the drag with the scene as before it. */
  readonly cancel: () => void;
  /** Takes the last step back and runs `operation` in its place, one undo step, answering what it
   * changed. Refused, the last step stands and it answers nothing. */
  readonly amend: (operation: Operation) => Answer | undefined;
}

/** One mode while it is chosen. */
export interface Tool {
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
