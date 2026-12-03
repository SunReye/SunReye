// Gebäude zeichnen (ADR 31, amended 2026-12-02): a drawing tool. Two clicks on the ground set a
// wall at any angle, a third the depth, and a Satteldach of 3 m eaves and 35° stands on the
// rectangle, selected, as one undo step; its first wall is an eave. The mode owns its drag, so none
// orbits, and stays chosen for the next building. Nothing is held in the engine between the
// clicks. Each click snaps as the other drawing tools' do (ADR 31 *Snapping*), unless Alt is held:
// the wall's end from its start, the depth from the wall's end, square to the wall. The value box
// shows each step's length and takes typed ones; Esc takes back one click at a time.
import type { Id, Operation } from "@sunreye/scene";
import type { Pixel } from "./camera.ts";
import { GROUND, penned } from "./pen.ts";
import { madeBy } from "./ready.ts";
import type { Snapped } from "./snap.ts";
import type { ChosenMode, Desk, Field, Pointed, Shown, Waits } from "./mode.ts";

/** The walls' top and the roof's pitch a building is drawn with: the roof chooser and the
 * building's page change them (ADR 35). */
const EAVE_HEIGHT = 3;
const PITCH = 35;

/** How far a typed value may lie from the exact one shown and still be it, untouched: the box
 * shows metres to the centimetre and degrees to the tenth. */
const UNTOUCHED = { metres: 0.005, degrees: 0.05 };

type Place = readonly [number, number];

const DEGREES = 180 / Math.PI;

/** Degrees clockwise from north, seen from above, of the plan direction `[x, z]`: north is −z. */
const headingOf = ([x, z]: Place): number => (Math.atan2(x, -z) * DEGREES + 360) % 360;

/** The plan direction `heading` degrees clockwise from north, one long. */
const alongOf = (heading: number): Place => [
  Math.sin(heading / DEGREES),
  -Math.cos(heading / DEGREES),
];

const minus = (to: Place, from: Place): Place => [to[0] - from[0], to[1] - from[1]];

/** A wall from `from` to `to`: its length, the direction along it, one long, and the direction
 * square to it that `placeRoof` turns its depth to: a quarter clockwise seen from above. */
function wallOf(from: Place, to: Place) {
  const [x, z] = minus(to, from);
  const length = Math.hypot(x, z);
  const along: Place = length > 0 ? [x / length, z / length] : [0, 0];
  const square: Place = [-along[1], along[0]];

  return { length, along, square };
}

/** How far `at` lies from the wall `from`–`to`, square to it: on its `square` side above zero. */
function depthAt(from: Place, to: Place, at: Place): number {
  const { square } = wallOf(from, to);
  const [x, z] = minus(at, from);

  return x * square[0] + z * square[1];
}

/** The rectangle on the wall `from`–`to` reaching `depth` square to it: its corners in the order
 * drawn. */
function cornersOf(from: Place, to: Place, depth: number): readonly Place[] {
  const { square } = wallOf(from, to);
  const off = (place: Place): Place => [place[0] + square[0] * depth, place[1] + square[1] * depth];

  return [from, to, off(to), off(from)];
}

/** The ready roof standing on the rectangle on the wall `from`–`to`, `depth` square to it. A
 * Satteldach's eaves run along its width, so the wall is its width; its corner is the one the
 * width runs from with the depth to its right, as `placeRoof` turns it. */
function placing(from: Place, to: Place, depth: number): Operation {
  const { length, along } = wallOf(from, to);

  const [corner, x, z]: [Place, number, number] =
    depth > 0 ? [from, along[0], along[1]] : [to, -along[0], -along[1]];

  return {
    op: "placeRoof",
    roof: "satteldach",
    corner,
    width: length,
    depth: Math.abs(depth),
    eaveHeight: EAVE_HEIGHT,
    pitch: PITCH,
    turn: (Math.atan2(z, x) * DEGREES + 360) % 360,
  };
}

/** `typed` where it differs from the exact `shown` by more than the box rounds, else `shown`. */
const exactly = (typed: number, shown: number | undefined, within: number): number =>
  shown !== undefined && Math.abs(typed - shown) <= within ? shown : typed;

/** The clicks set, and what the next one sets. */
const WAITS = ["corner", "wall", "depth"] as const satisfies readonly Waits[];

/** The values of the step the `clicks` are at with the pointer at `at`, exact: the wall's length
 * and heading, or the depth. */
function fieldsOf(clicks: readonly Place[], at: Place): readonly Field[] {
  const [from, to] = clicks;

  if (from === undefined) return [];

  if (to === undefined) {
    return [
      { name: "length", value: Math.hypot(...minus(at, from)) },
      { name: "direction", value: headingOf(minus(at, from)) },
    ];
  }

  return [{ name: "depth", value: Math.abs(depthAt(from, to, at)) }];
}

/** The outline the `clicks` draw with the pointer at `at`: the wall, then the rectangle. */
function outlineOf(clicks: readonly Place[], at: Place | undefined): readonly Place[] | undefined {
  const [from, to] = clicks;

  if (from === undefined || at === undefined) return undefined;

  return to === undefined ? [from, at] : cornersOf(from, to, depthAt(from, to, at));
}

/** The wall's end `values` set from `from`, untouched ones as `exact`; none where it has no
 * length. */
function typedEnd(
  from: Place,
  values: readonly number[],
  exact: readonly number[] | undefined,
): Place | undefined {
  const length = exactly(values[0] ?? NaN, exact?.[0], UNTOUCHED.metres);
  const heading = exactly(values[1] ?? NaN, exact?.[1], UNTOUCHED.degrees);
  const along = alongOf(heading);

  return length > 0 && Number.isFinite(heading)
    ? [from[0] + along[0] * length, from[1] + along[1] * length]
    : undefined;
}

class Drawing implements ChosenMode {
  /** The clicks set: none, the wall's start, or both its ends. */
  #clicks: readonly Place[] = [];
  /** Where the pointer is, snapped, and where the canvas shows it. */
  #pointed: { readonly at: Snapped; readonly pixel: Pixel } | undefined;
  /** Where the last click landed on the canvas: the value box stands there. */
  #anchor: Pixel | undefined;
  /** The pointer that went down. */
  #held: number | undefined;
  /** The building just stood, until the next click (ADR 35 *The roof chooser*). */
  #fresh: Id | undefined;
  #shown: Shown = { waits: "corner" };

  get shown(): Shown {
    return this.#shown;
  }

  pointer(input: Pointed, desk: Desk): void {
    if (input.phase === "move") {
      const at = this.#placed(input, desk);

      this.#pointed = at && { at, pixel: input.pixel };
    } else if (input.phase === "down") {
      if (input.button === 0) {
        this.#held = input.id;
        this.#fresh = undefined;
      }
    } else if (this.#held === input.id) {
      this.#released(input, desk);
    }

    this.#refresh();
  }

  escape(): boolean {
    if (this.#clicks.length === 0) return false;

    this.#clicks = this.#clicks.slice(0, -1);
    this.#refresh();

    return true;
  }

  /** A typed wall sets its end; a typed depth stands the building, on the pointer's side. */
  type(values: readonly number[], desk: Desk): void {
    const step = this.#clicks.length;

    if (step === 1 && values.length === 2) this.#typedWall(values);
    else if (step === 2 && values.length === 1) this.#typedDepth(values[0] ?? NaN, desk);

    this.#refresh();
  }

  /** The step's values as exact as the pointer gives them; none without a pointer. */
  #exact(): readonly number[] | undefined {
    const at = this.#pointed?.at.place;

    return at && fieldsOf(this.#clicks, at).map(({ value }) => value);
  }

  #typedWall(values: readonly number[]): void {
    const [from] = this.#clicks;
    const end = from && typedEnd(from, values, this.#exact());

    if (from !== undefined && end !== undefined) this.#clicks = [from, end];
  }

  #typedDepth(typed: number, desk: Desk): void {
    const depth = exactly(typed, this.#exact()?.[0], UNTOUCHED.metres);

    if (depth > 0) this.#build(depth * this.#side(), desk);
  }

  /** The side of the wall the pointer is on: that of `square`, or the other. */
  #side(): number {
    const [from, to] = this.#clicks;
    const at = this.#pointed?.at.place;

    return from && to && at && depthAt(from, to, at) < 0 ? -1 : 1;
  }

  /** A release ends the press: a click where it is let go on the ground. */
  #released(input: Pointed, desk: Desk): void {
    this.#held = undefined;

    const at = this.#placed(input, desk);

    if (input.phase !== "up" || at === undefined) return;

    this.#clicked(at.place, input.pixel, desk);
    // A click set names no snap.
    this.#pointed = { at: { place: at.place }, pixel: input.pixel };
  }

  /** A click at `at`: the wall's start, its end where it has length, then the depth. */
  #clicked(at: Place, pixel: Pixel, desk: Desk): void {
    const [from, to] = this.#clicks;

    if (from !== undefined && to !== undefined) {
      this.#build(depthAt(from, to, at), desk);

      return;
    }

    if (from !== undefined && wallOf(from, at).length === 0) return;

    this.#clicks = [...this.#clicks, at];
    this.#anchor = pixel;
  }

  /** Stands the building on the wall drawn, `depth` square to it, and selects it; refused, the
   * wall stays. */
  #build(depth: number, desk: Desk): void {
    const [from, to] = this.#clicks;

    if (from === undefined || to === undefined) return;

    const answer = desk.steps.answer(placing(from, to, depth));

    if (answer === undefined) return;

    const made = madeBy(answer).filter(({ kind }) => desk.filter.pickable.includes(kind));

    this.#clicks = [];
    this.#anchor = undefined;
    this.#fresh = made[0]?.id;
    desk.take(made);
  }

  /** The ground at `ray`, snapped unless Alt is held: from the wall's start, then from its end
   * and square to the wall. */
  #placed({ ray, modifiers }: Pointed, desk: Desk): Snapped | undefined {
    const [from, to] = this.#clicks;
    const last = to ?? from;
    const at = penned(ray, GROUND, desk, { off: modifiers.alt, ...(last && { from: last }) });

    if (at === undefined || from === undefined || to === undefined) return at;

    const { square } = wallOf(from, to);
    const depth = depthAt(from, to, at.place);

    return { ...at, place: [to[0] + square[0] * depth, to[1] + square[1] * depth] };
  }

  #refresh(): void {
    const at = this.#pointed?.at.place;
    const outline = outlineOf(this.#clicks, at);
    const fields = at === undefined ? [] : fieldsOf(this.#clicks, at);
    const anchor = this.#anchor;
    const snap = this.#pointed?.at.name;

    this.#shown = {
      ...(this.#fresh !== undefined && { fresh: this.#fresh }),
      waits: WAITS[this.#clicks.length] ?? "corner",
      ...(outline && { rectangle: { corners: outline } }),
      ...(anchor && fields.length > 0 && { values: { at: anchor, fields } }),
      ...(snap && this.#pointed && { snap: { at: this.#pointed.pixel, name: snap } }),
    };
  }
}

export const rectangle = (): ChosenMode => new Drawing();
