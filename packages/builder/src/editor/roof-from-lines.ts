// Roof from lines (ADR 31, ADR 35 *Tracing*): a tap picks a drawing's lines, every outer line an
// eave until a tap makes it a gable end and a second an eave again; the menu says what a line is. Enter
// or "Dach erzeugen" makes the roof at once, 3 m eaves at 35°, one undo step, and leaves it
// selected in Resize, where its handles pull it up.
import type { Answer, Flat, Id, Operation, Standing } from "@sunreye/scene";
import type { Pixel } from "./camera.ts";
import type { Item } from "./menu.ts";
import { outerOf, type Drawn } from "./outer.ts";
import { levelOf, penned } from "./pen.ts";
import { type Desk, type Pointed, type Shown, type ChosenMode } from "./mode.ts";

/** A roof's eaves and its pitch as it is made: Resize pulls it from there. */
const EAVE_HEIGHT = 3;
const PITCH = 35;

/** How far above its eaves the trial roof's top is: its pitches tell the top that makes 35°. */
const TRIAL_RISE = 1;

/** The drawing picked: its lines, the outer ones, and those a tap or the menu marked. */
interface Picked {
  readonly standing: Standing;
  readonly lines: readonly Id[];
  readonly outer: readonly Id[];
  readonly gables: readonly Id[];
  readonly steps: readonly Id[];
}

/** The free lines of the drawing `building`: the edges no wall stands on, and the outer ones. */
function linesOf(building: Id, { reads }: Desk): Pick<Picked, "lines" | "outer"> | undefined {
  const read = reads.read([building]);

  if ("refused" in read) return undefined;

  const places = new Map<Id, Flat>();
  const lines: Drawn[] = [];

  for (const [id, value] of read.derived)
    if (value.kind === "point") places.set(id, [value.x, value.z]);
    else if (value.kind === "edge" && !read.meshes.has(id))
      lines.push({ id, from: value.from, to: value.to });

  return { lines: lines.map(({ id }) => id), outer: outerOf(lines, places) };
}

const without = (ids: readonly Id[], id: Id): readonly Id[] => ids.filter((each) => each !== id);

/** What an outer line is: an eave, a gable end or a step. */
const LINE_KINDS = ["eave", "gable", "step"] as const;

type LineKind = (typeof LINE_KINDS)[number];

const isLineKind = (action: string): action is LineKind =>
  LINE_KINDS.some((kind) => kind === action);

/** `line`'s kind in `picked`: a tap or the menu marked it, else an eave. */
function kindOf({ gables, steps }: Picked, line: Id): LineKind {
  if (gables.includes(line)) return "gable";

  return steps.includes(line) ? "step" : "eave";
}

/** `picked` with `line` made a `kind`. */
const marked = (picked: Picked, line: Id, kind: LineKind): Picked => ({
  ...picked,
  gables: kind === "gable" ? [...without(picked.gables, line), line] : without(picked.gables, line),
  steps: kind === "step" ? [...without(picked.steps, line), line] : without(picked.steps, line),
});

/** The eaves: the outer lines not marked. */
const eavesOf = ({ outer, gables, steps }: Picked): readonly Id[] =>
  outer.filter((id) => !gables.includes(id) && !steps.includes(id));

/** The roof of `picked` with its top `top` above what it stands on; none for a level roof. */
function roofOf(picked: Picked, top: number | undefined): Operation {
  const eaves = eavesOf(picked);

  return {
    op: "roofFromLines",
    edges: picked.lines,
    eaves,
    steps: picked.steps,
    eaveHeight: EAVE_HEIGHT,
    standing: picked.standing,
    ...(eaves.length > 0 && top !== undefined && { top }),
  };
}

/** The top at which the trial's steepest face would rise at 35°: every face's slope grows with
 * the rise by one factor (ADR 35 *Pulling up*). */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
function topOf({ created, changed }: Answer): number | undefined {
  let steepest = 0;

  // Its own faces: a face it stands on changes too.
  for (const id of created) {
    const value = changed.derived.get(id);

    if (value?.kind === "face")
      steepest = Math.max(steepest, Math.tan((value.pitch * Math.PI) / 180));
  }

  return steepest > 0
    ? EAVE_HEIGHT + (TRIAL_RISE * Math.tan((PITCH * Math.PI) / 180)) / steepest
    : undefined;
}

/** The part `answer` made. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
const partOf = ({ created, changed }: Answer): Id | undefined =>
  created.find((id) => changed.derived.get(id)?.kind === "part");

class RoofFromLines implements ChosenMode {
  #picked: Picked | undefined;
  /** The line a right click was on, for the menu's step. */
  #pointed: Id | undefined;
  #held: number | undefined;
  #shown: Shown = { waits: "outline" };

  get shown(): Shown {
    return this.#shown;
  }

  pointer(input: Pointed, desk: Desk): void {
    if (input.phase === "down" && input.button === 0) this.#held = input.id;
    else if (input.phase === "up" && this.#held === input.id) {
      this.#held = undefined;
      this.#tapped(input, desk);
    }
  }

  escape(): boolean {
    const held = this.#picked !== undefined;

    this.#picked = undefined;
    this.#show();

    return held;
  }

  forget(): void {
    this.#picked = undefined;
    this.#show();
  }

  /** Its own menu with lines picked: what an outer line is, ticking what it is now, and the roof
   * made, which Enter takes. */
  context(input: Pointed, desk: Desk): readonly Item[] | undefined {
    const picked = this.#picked;

    if (picked === undefined) return undefined;

    const line = this.#lineAt(input, desk);

    this.#pointed = line !== undefined && picked.outer.includes(line) ? line : undefined;

    const current = this.#pointed === undefined ? undefined : kindOf(picked, this.#pointed);

    return [
      ...(current === undefined
        ? []
        : LINE_KINDS.map((action): Item =>
            action === current ? { action, ticked: true } : { action },
          )),
      { action: "makeRoof", enter: true },
    ];
  }

  act(action: string, desk: Desk): boolean {
    const picked = this.#picked;

    if (picked === undefined) return false;

    if (action === "makeRoof" || action === "confirm") this.#made(picked, desk);
    else if (isLineKind(action) && this.#pointed !== undefined) {
      this.#picked = marked(picked, this.#pointed, action);
      this.#show();
    } else return false;

    return true;
  }

  /** The line in reach of `input`, on the level a chain there would be drawn on. */
  #lineAt({ ray, modifiers }: Pointed, desk: Desk): Id | undefined {
    const at = penned(ray, levelOf(ray, desk), desk, { off: false });

    // A middle is on its line too.
    return modifiers.alt ? undefined : at?.edge;
  }

  /** A tap on a line of the drawing picked marks it; on another drawing's, picks that one. */
  #tapped(input: Pointed, desk: Desk): void {
    const level = levelOf(input.ray, desk);
    const line = penned(input.ray, level, desk, { off: false })?.edge;
    const picked = this.#picked;

    if (line === undefined) return;

    if (picked?.lines.includes(line) === true) {
      if (picked.outer.includes(line)) this.#marked(picked, line, input.pixel);

      return;
    }

    const building = desk.known.buildingOf(line);
    const lines = building === undefined ? undefined : linesOf(building, desk);

    if (lines === undefined) return;

    this.#picked = { standing: level.standing, ...lines, gables: [], steps: [] };
    this.#show();
  }

  /** An outer line tapped: a gable end, or an eave again, named beside the pointer. */
  #marked(picked: Picked, line: Id, at: Pixel): void {
    const gable = !picked.gables.includes(line);

    this.#picked = {
      ...picked,
      gables: gable ? [...picked.gables, line] : without(picked.gables, line),
      steps: without(picked.steps, line),
    };
    this.#show({ at, name: gable ? "gable" : "eave" });
  }

  /** The roof made at once: a trial at a rise of 1 m tells the top at 35°, and the roof at that
   * top takes its place, one undo step; it is left selected in Resize. */
  #made(picked: Picked, desk: Desk): void {
    const trial = desk.steps.answer(roofOf(picked, EAVE_HEIGHT + TRIAL_RISE));

    if (trial === undefined) return;

    const top = topOf(trial);
    const made = top === undefined ? trial : desk.drag.amend(roofOf(picked, top));
    const part = made && partOf(made);

    if (part === undefined) return;

    desk.take([{ id: part, kind: "part" }]);
    desk.choose("resize");
  }

  #show(label?: Shown["label"]): void {
    const picked = this.#picked;

    this.#shown =
      picked === undefined
        ? { waits: "outline" }
        : {
            waits: "marking",
            traced: {
              lines: picked.lines,
              eaves: eavesOf(picked),
              gables: picked.gables,
              steps: picked.steps,
            },
            ...(label && { label }),
          };
  }
}

export const roofFromLines = (): ChosenMode => new RoofFromLines();
