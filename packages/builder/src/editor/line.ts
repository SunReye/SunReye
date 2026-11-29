// Line (ADR 31 *Drawing*, ADR 35 *Tracing*): a drawing tool. Each click after the first draws a
// line from the last, one undo step, snapped to what is there; the mode owns its drag. A chain
// that ends unclosed, by Esc or a click on its last point, takes its drawing out; a chain started
// takes out the drawings left open before, but the one it starts on (*Outlines left open*).
import type { Answer, Flat, Id } from "@sunreye/scene";
import type { Pixel, Vec3 } from "./camera.ts";
import { levelOf, penned, type Level } from "./pen.ts";
import type { Snapped } from "./snap.ts";
import { NOTHING, type Desk, type Pointed, type Shown, type ChosenMode } from "./mode.ts";

/** The chain under way: what it is drawn on, its last point, and the last line it drew. */
interface Chain {
  readonly level: Level;
  readonly from: Flat;
  readonly edge?: Id;
}

/** Whether `building` is a drawing whose lines close no loop: a graph of its points and edges
 * with no cycle. A building with a part is no drawing. */
function open(building: Id, { reads }: Desk): boolean {
  const read = reads.read([building]);

  if ("refused" in read) return false;

  const root = new Map<Id, Id>();

  const find = (id: Id): Id => {
    const up = root.get(id) ?? id;

    return up === id ? id : find(up);
  };

  for (const value of read.derived.values()) {
    if (value.kind === "part") return false;

    if (value.kind !== "edge") continue;

    const [from, to] = [find(value.from), find(value.to)];

    if (from === to) return false;

    root.set(from, to);
  }

  return true;
}

/** Takes out, each as one delete, the drawings left open but `kept`. */
function tidied(kept: Id | undefined, desk: Desk): void {
  for (const building of desk.known.buildings())
    if (building !== kept && open(building, desk))
      desk.steps.answer({ op: "delete", ids: [building] });
}

/** A line `answer` drew, where it drew one. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
function drawnBy({ created, changed }: Answer): Id | undefined {
  return created.find((id) => changed.derived.get(id)?.kind === "edge");
}

const same = (a: Flat, b: Flat): boolean => a[0] === b[0] && a[1] === b[1];

/** The line from the chain's last point to where the pointer snapped. */
function lineOf({ level, from }: Chain, { place }: Snapped): NonNullable<Shown["line"]> {
  const to: Vec3 = [place[0], level.height, place[1]];

  return { from: [from[0], level.height, from[1]], to };
}

/** What shows: the line from the chain's last point to the pointer, and the snap that caught. */
function shownOf(chain: Chain | undefined, at: Snapped | undefined, pixel: Pixel): Shown {
  if (at === undefined || (chain === undefined && at.name === undefined)) return NOTHING;

  return {
    ...(chain && { line: lineOf(chain, at) }),
    ...(at.name && { snap: { at: pixel, name: at.name } }),
  };
}

class Line implements ChosenMode {
  #chain: Chain | undefined;
  /** The pointer that went down. */
  #held: number | undefined;
  #shown: Shown = NOTHING;

  get shown(): Shown {
    return this.#shown;
  }

  pointer(input: Pointed, desk: Desk): void {
    const { phase, id, button } = input;

    if (phase === "down") this.#held = button === 0 ? id : this.#held;
    else if (phase === "move") this.#moved(input, desk);
    else {
      const clicked = phase === "up" && this.#held === id;

      this.#held = undefined;
      this.#shown = NOTHING;

      if (clicked) this.#clicked(input, desk);
    }
  }

  /** The chain follows the pointer, and the snap that caught is named. */
  #moved(input: Pointed, desk: Desk): void {
    this.#shown = shownOf(
      this.#chain,
      this.#pointed(input, this.#levelAt(input, desk), desk),
      input.pixel,
    );
  }

  /** The chain's level, or where one started at `input` would be drawn. */
  #levelAt({ ray }: Pointed, desk: Desk): Level {
    return this.#chain?.level ?? levelOf(ray, desk);
  }

  /** Where `input` points on `level`, snapped from the chain's last point unless Alt is held. */
  #pointed({ ray, modifiers }: Pointed, level: Level, desk: Desk): Snapped | undefined {
    const from = this.#chain?.from;

    return penned(ray, level, desk, { off: modifiers.alt, ...(from && { from }) });
  }

  /** Esc ends the chain under way, taking its drawing out where it is left open. */
  escape(desk: Desk): boolean {
    const chain = this.#chain;

    this.#ended(desk);
    this.#shown = NOTHING;

    return chain !== undefined;
  }

  /** Another step was taken: the chain is no longer the last one's. */
  forget(): void {
    this.#chain = undefined;
    this.#shown = NOTHING;
  }

  #clicked(input: Pointed, desk: Desk): void {
    const level = this.#levelAt(input, desk);
    const at = this.#pointed(input, level, desk);
    const chain = this.#chain;

    if (at === undefined) return;

    if (chain === undefined) this.#started(at, level, desk);
    else if (same(at.place, chain.from)) this.#ended(desk);
    else this.#drawn(chain, at.place, desk);
  }

  /** A chain's first click: the drawings left open go, but the one it starts on. */
  #started({ place, point, edge }: Snapped, level: Level, desk: Desk): void {
    const on = point ?? edge;

    tidied(on === undefined ? undefined : desk.known.buildingOf(on), desk);
    this.#chain = { level, from: place };
  }

  /** A line from the chain's last point to `place`, one step; refused, the chain stays. */
  #drawn(chain: Chain, place: Flat, desk: Desk): void {
    const answer = desk.steps.answer({ op: "drawLine", points: [chain.from, place] });

    if (answer === undefined) return;

    const edge = drawnBy(answer) ?? chain.edge;

    this.#chain = { ...chain, from: place, ...(edge !== undefined && { edge }) };
  }

  /** Ends the chain: its drawing goes where it closes no loop. */
  #ended(desk: Desk): void {
    const edge = this.#chain?.edge;
    const building = edge === undefined ? undefined : desk.known.buildingOf(edge);

    this.#chain = undefined;

    if (building !== undefined && open(building, desk))
      desk.steps.answer({ op: "delete", ids: [building] });
  }
}

export const line = (): ChosenMode => new Line();
