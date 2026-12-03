// Gebäude zeichnen (ADR 31, amended 2026-12-02): a drawing tool. Two clicks on the ground set a
// wall at any angle, a third the depth, and a Satteldach of 3 m eaves and 35° stands on the
// rectangle, selected, as one undo step; its first wall is an eave. The mode owns its drag, so none
// orbits, and stays chosen for the next building. Each click snaps as the other drawing tools' do
// (ADR 31 *Snapping*), unless Alt is held. The value box shows each step's length and takes typed
// ones; Esc takes back one click at a time. A rectangle wall on wall with another building asks
// first whether it joins it (ADR 31 *Against a building*, #1036).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Id, Operation } from "@sunreye/scene";
import type { Pixel } from "./camera.ts";
import { GROUND, levelOf, penned, type Level } from "./pen.ts";
import { madeBy } from "./ready.ts";
import { isJoining, partMadeOn } from "./joining.ts";
import {
  alongLine,
  cornersOf,
  dormerOn,
  depthAt,
  exactly,
  fieldsOf,
  outlineOf,
  placing,
  typedEnd,
  UNTOUCHED,
  WAITS,
  wallOf,
  type Place,
} from "./rectangle-plan.ts";
import type { Snapped } from "./snap.ts";
import type { ChosenMode, Desk, Pointed, Shown } from "./mode.ts";

/** The level a first click at `ray` draws on: the ground where it snaps there to a wall's point
 * or edge, as a wall started on a house's corner under its eave does; else a roof face of the
 * selection where the ray strikes one (`levelOf`). */
function levelAt({ ray, modifiers }: Pick<Pointed, "ray" | "modifiers">, desk: Desk): Level {
  const ground = penned(ray, GROUND, desk, { off: modifiers.alt });

  return ground?.name === undefined ? levelOf(ray, desk) : GROUND;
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
  /** The rectangle lies on building `building`'s wall at `depth`: the mode asks whether it joins
   * it (ADR 31 *Against a building*). */
  #asking: { readonly building: Id; readonly depth: number } | undefined;
  /** What the first click landed on: the ground, or a roof face of the part selected, where the
   * rectangle is a dormer (ADR 31 *On a roof face*). */
  #level: Level = GROUND;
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
    if (this.#asking !== undefined) {
      this.#asking = undefined;
      this.#refresh();

      return true;
    }

    if (this.#clicks.length === 0) return false;

    this.#clicks = this.#clicks.slice(0, -1);
    this.#refresh();

    return true;
  }

  /** "Zum Haus hinzufügen?" answered: the rectangle asked about placed again, a part of the
   * building it stands against or a building of its own. The mode takes the answers alone. */
  act(action: string, desk: Desk): boolean {
    if (!isJoining(action)) return false;

    const asking = this.#asking;
    const [from, to] = this.#clicks;

    this.#asking = undefined;

    if (asking !== undefined && from !== undefined && to !== undefined) {
      const join = action === "join";
      const against = { building: asking.building, join };
      const answer = desk.steps.answer({ ...placing(from, to, asking.depth), against });

      if (answer !== undefined) this.#done(answer, join ? asking.building : undefined, desk);
    }

    this.#refresh();

    return true;
  }

  forget(): void {
    this.#asking = undefined;
    this.#refresh();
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
    const typed = from && typedEnd(from, values, this.#exact());
    const end = typed && this.#alongEave(typed);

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
    this.#asking = undefined;

    if (this.#clicks.length === 0) this.#level = levelAt(input, desk);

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

  /** Stands the building on the wall drawn, `depth` square to it, or a dormer where the clicks
   * are on a roof face, and selects it; refused, the wall stays. */
  #build(depth: number, desk: Desk): void {
    const [from, to] = this.#clicks;
    const { standing } = this.#level;

    if (from === undefined || to === undefined) return;

    if (standing !== "ground" && "face" in standing) this.#dormer(standing.face, depth, desk);
    else this.#building(placing(from, to, depth), depth, desk);
  }

  /** A dormer over the rectangle on roof face `face`, selected. */
  #dormer(face: Id, depth: number, desk: Desk): void {
    const [from, to] = this.#clicks;
    const answer = from && to && desk.steps.answer(dormerOn(face, from, to, depth));

    if (answer !== undefined) this.#done(answer, desk.known.buildingOf(face), desk);
  }

  /** The building `operation` stands, selected; against another building's wall, the mode asks
   * first whether it joins it. */
  #building(operation: Operation, depth: number, desk: Desk): void {
    const answer = desk.steps.attempt(operation, "against_building");
    const [building] = answer !== undefined && "code" in answer ? answer.ids : [];

    if (building !== undefined) this.#asking = { building, depth };
    else if (answer !== undefined && !("code" in answer)) this.#done(answer, undefined, desk);
  }

  /** The building stood: the clicks go, and what it made is selected, else the building its new
   * part is of, as the filter picks. */
  #done(answer: Answer, on: Id | undefined, desk: Desk): void {
    const made = on === undefined ? madeBy(answer) : partMadeOn(answer, on);

    this.#clicks = [];
    this.#anchor = undefined;
    this.#fresh = on === undefined ? made.find(({ kind }) => kind === "building")?.id : undefined;
    desk.take(made.filter(({ kind }) => desk.filter.pickable.includes(kind)).slice(0, 1));
  }

  /** `at` on a roof face taken onto the line along its eave from the wall's start; elsewhere as
   * it is. */
  #alongEave(at: Place): Place {
    const [from] = this.#clicks;
    const { eave } = this.#level;

    return from && eave ? alongLine(from, eave, at) : at;
  }

  /** The level at `ray`, snapped unless Alt is held: from the wall's start, along a face's eave,
   * then from its end and square to the wall. */
  #placed({ ray, modifiers }: Pointed, desk: Desk): Snapped | undefined {
    const [from, to] = this.#clicks;
    const last = to ?? from;
    const level = from === undefined ? levelAt({ ray, modifiers }, desk) : this.#level;
    const at = penned(ray, level, desk, { off: modifiers.alt, ...(last && { from: last }) });

    if (at === undefined || from === undefined) return at;

    if (to === undefined) return { ...at, place: this.#alongEave(at.place) };

    const { square } = wallOf(from, to);
    const depth = depthAt(from, to, at.place);

    return { ...at, place: [to[0] + square[0] * depth, to[1] + square[1] * depth] };
  }

  #refresh(): void {
    const [from, to] = this.#clicks;
    const asking = this.#asking;

    if (asking !== undefined && from !== undefined && to !== undefined) {
      this.#shown = {
        rectangle: { corners: cornersOf(from, to, asking.depth) },
        asking: true,
      };

      return;
    }

    this.#refreshed();
  }

  /** What the clicks and the pointer show while nothing is asked. */
  #refreshed(): void {
    const at = this.#pointed?.at.place;
    const outline = outlineOf(this.#clicks, at);
    const fields = at === undefined ? [] : fieldsOf(this.#clicks, at);
    const anchor = this.#anchor;
    const snap = this.#pointed?.at.name;
    // The outline lies at the face's height where it is drawn on a roof face.
    const height = this.#level.standing === "ground" ? {} : { height: this.#level.height };

    this.#shown = {
      ...(this.#fresh !== undefined && { fresh: this.#fresh }),
      waits: WAITS[this.#clicks.length] ?? "corner",
      ...(outline && { rectangle: { corners: outline, ...height } }),
      ...(anchor && fields.length > 0 && { values: { at: anchor, fields } }),
      ...(snap && this.#pointed && { snap: { at: this.#pointed.pixel, name: snap } }),
    };
  }
}

export const rectangle = (): ChosenMode => new Drawing();
