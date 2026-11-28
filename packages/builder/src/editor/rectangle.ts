// Rectangle (ADR 31): a drawing tool. Two clicks on the ground, each a corner, draw a building as
// one undo step; the mode owns its drag, so none orbits. Nothing is held in the engine between
// the clicks: the first corner is the mode's until the second, Esc or another mode. Each corner
// snaps to the points, middles and lines in reach (ADR 31 *Snapping*, #938), unless Alt is held.
// The engine's rectangle is axis-aligned, so no direction is snapped from the first corner: that
// would collapse a thin one.
import type { Pixel } from "./camera.ts";
import { GROUND, penned } from "./pen.ts";
import type { Snapped } from "./snap.ts";
import { NOTHING, type Desk, type Pointed, type Shown, type ChosenMode } from "./mode.ts";

/** The walls' top a rectangle is drawn with, in metres: Resize's eave-height handle pulls it
 * from there. */
const EAVE_HEIGHT = 3;

type Place = readonly [number, number];

/** What shows after a release at `place`: the first corner, or nothing once the second drew. A
 * second corner the engine refuses leaves the first. */
function cornered(shown: Shown, place: Place, { steps }: Desk): Shown {
  const from = shown.rectangle?.from;

  if (from === undefined) return { rectangle: { from: place, to: place } };

  return steps.edit({ op: "drawRectangle", corners: [from, place], eaveHeight: EAVE_HEIGHT })
    ? NOTHING
    : shown;
}

/** What shows with the pointer at `at`: the first corner's rectangle following it, and the snap
 * that caught, named beside it. */
function followed(shown: Shown, at: Snapped | undefined, pixel: Pixel): Shown {
  if (at === undefined) return shown;

  return {
    ...(shown.rectangle && { rectangle: { ...shown.rectangle, to: at.place } }),
    ...(at.name && { snap: { at: pixel, name: at.name } }),
  };
}

/** The ground at `ray`, snapped unless Alt is held. */
const placed = ({ ray, modifiers }: Pointed, desk: Desk): Snapped | undefined =>
  penned(ray, GROUND, desk, { off: modifiers.alt });

export function rectangle(): ChosenMode {
  /** The pointer that went down. */
  let held: number | undefined;
  let shown: Shown = NOTHING;

  /** A release ends the press: a corner where it is the pointer's that went down, on the ground. */
  function released(input: Pointed, desk: Desk): void {
    if (held !== input.id) return;

    held = undefined;

    const at = placed(input, desk);

    if (input.phase === "up" && at) shown = cornered(shown, at.place, desk);

    // A corner set names no snap: the first corner's rectangle stays.
    shown = shown.rectangle ? { rectangle: shown.rectangle } : NOTHING;
  }

  return {
    pointer: (input, desk) => {
      if (input.phase === "move") shown = followed(shown, placed(input, desk), input.pixel);
      else if (input.phase !== "down") released(input, desk);
      else if (input.button === 0) held = input.id;
    },
    escape: () => {
      const drawing = shown !== NOTHING;

      shown = NOTHING;

      return drawing;
    },
    get shown() {
      return shown;
    },
  };
}
