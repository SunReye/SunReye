// What a mode is to the editor's controller (ADR 31, #908 Modes): one small state machine, made
// anew each time its mode is chosen, that says what a press, a move and a release do.
import type { Operation } from "@sunreye/scene";
import type { Camera, Canvas, Pixel, Ray } from "./camera.ts";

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
}

/** What a mode reaches of its editor. */
export interface Desk {
  readonly camera: Camera;
  readonly canvas: Canvas;
  /** Moves the camera. */
  readonly look: (camera: Camera) => void;
  /** Runs `operation` as one undo step. Refused, it changes nothing and answers false. */
  readonly edit: (operation: Operation) => boolean;
}

/** One mode while it is chosen. */
export interface Tool {
  readonly pointer: (input: Pointed, desk: Desk) => void;
  /** Esc: takes back what the mode holds, innermost first. False where it holds nothing, and the
   * editor returns to Select. */
  readonly escape: () => boolean;
  /** What it shows now: another object whenever that changes, the same one while it does not. */
  readonly shown: Shown;
}

/** A mode that shows nothing. */
export const NOTHING: Shown = {};
