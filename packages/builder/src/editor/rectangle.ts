// Rectangle (ADR 31): a drawing tool. Two clicks on the ground, each a corner, draw a building as
// one undo step; the mode owns its drag, so none orbits. Nothing is held in the engine between
// the clicks: the first corner is the mode's until the second, Esc or another mode.
import { onGround } from "./camera.ts";
import { NOTHING, type Desk, type Pointed, type Shown, type Tool } from "./tool.ts";

/** The walls' top a rectangle is drawn with, in metres: Resize's eave-height handle pulls it
 * from there. */
const EAVE_HEIGHT = 3;

type Place = readonly [number, number];

/** What shows after a release at `place`: the first corner, or nothing once the second drew. A
 * second corner the engine refuses leaves the first. */
function cornered(shown: Shown, place: Place, { edit }: Desk): Shown {
  const from = shown.rectangle?.from;

  if (from === undefined) return { rectangle: { from: place, to: place } };

  return edit({ op: "drawRectangle", corners: [from, place], eaveHeight: EAVE_HEIGHT })
    ? NOTHING
    : shown;
}

/** The pointer's place follows it while a first corner waits. */
const followed = (shown: Shown, place: Place | undefined): Shown =>
  shown.rectangle === undefined || place === undefined
    ? shown
    : { rectangle: { ...shown.rectangle, to: place } };

export function rectangle(): Tool {
  /** The pointer that went down. */
  let held: number | undefined;
  let shown: Shown = NOTHING;

  /** A release ends the press: a corner where it is the pointer's that went down, on the ground. */
  function released({ phase, id, ray }: Pointed, desk: Desk): void {
    if (held !== id) return;

    held = undefined;

    const place = onGround(ray);

    if (phase === "up" && place !== undefined) shown = cornered(shown, place, desk);
  }

  return {
    pointer: (input, desk) => {
      if (input.phase === "move") shown = followed(shown, onGround(input.ray));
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
