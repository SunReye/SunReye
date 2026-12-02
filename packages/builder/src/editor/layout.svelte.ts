// The editor's layout by input and width, not device name (ADR 21, ADR 35 *Layout*): a phone is
// narrow, a sheet holds the inspector on a phone and a portrait tablet, and the touch toggles
// show wherever a finger is a pointer.
import { MediaQuery } from "svelte/reactivity";

/** The builder's height, which a consumer's placeholder takes while it loads (ADR 21): the screen
 * less the shell's bottom bar and its connection strip. */
export const BUILDER_SIZE =
  "h-[calc(100dvh-var(--bar-clear,0px)-var(--strip-clear,0px))] min-h-[480px]";

const phone = new MediaQuery("max-width: 40rem");
const portrait = new MediaQuery("orientation: portrait");
const coarse = new MediaQuery("any-pointer: coarse");

export const layout = {
  /** The canvas fills the screen; undo and "+" lie on it. */
  get phone(): boolean {
    return phone.current;
  },
  /** The inspector is a bottom sheet over the canvas. */
  get sheeted(): boolean {
    return phone.current || portrait.current;
  },
  /** A finger is a pointer: the mode bar has Snap and Mehrfach. */
  get touch(): boolean {
    return coarse.current;
  },
};

/** What stays in view of a pulled-down sheet, in pixels: its handle and the inspector's header. */
export const PEEK = 76;
