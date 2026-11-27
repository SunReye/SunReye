// Line (ADR 31 *Drawing*, ADR 35 *Tracing*): a drawing tool. Each click after the first draws a
// line from the last, one undo step, snapped to what is there; the mode owns its drag. A chain
// that ends unclosed, by Esc or a click on its last point, takes its drawing out; a chain started
// takes out the drawings left open before, but the one it starts on (*Outlines left open*).
import type { Answer, Flat, Id } from "@sunreye/scene";
import type { Pixel, Vec3 } from "./camera.ts";
import { levelOf, penned, type Level } from "./pen.ts";
import type { Snapped } from "./snap.ts";
import { NOTHING, type Desk, type Pointed, type Shown, type Tool } from "./tool.ts";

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
  for (const building of desk.buildings())
    if (building !== kept && open(building, desk)) desk.step({ op: "delete", ids: [building] });
}

/** A line `answer` drew, where it drew one. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
function drawnBy({ created, changed }: Answer): Id | undefined {
  return created.find((id) => changed.derived.get(id)?.kind === "edge");
}

const same = (a: Flat, b: Flat): boolean => a[0] === b[0] && a[1] === b[1];

/** What shows: the line from the chain's last point to the pointer, and the snap that caught. */
function shownOf(chain: Chain | undefined, at: Snapped | undefined, pixel: Pixel): Shown {
  const height = chain?.level.height ?? 0;
  const to: Vec3 | undefined = at && [at.place[0], height, at.place[1]];
  const line = chain && to && { from: [chain.from[0], height, chain.from[1]] as const, to };
  const snap = at?.name && { at: pixel, name: at.name };

  if (line === undefined && snap === undefined) return NOTHING;

  return { ...(line && { line }), ...(snap && { snap }) };
}

class Line implements Tool {
  #chain: Chain | undefined;
  /** The pointer that went down. */
  #held: number | undefined;
  #shown: Shown = NOTHING;

  get shown(): Shown {
    return this.#shown;
  }

  pointer(input: Pointed, desk: Desk): void {
    const { phase, id, button } = input;

    if (phase === "down") {
      if (button === 0) this.#held = id;

      return;
    }

    const level = this.#chain?.level ?? levelOf(input.ray, desk);
    const from = this.#chain?.from;
    const at = penned(input.ray, level, desk, { off: input.modifiers.alt, ...(from && { from }) });

    if (phase === "up" && this.#held === id && at !== undefined) this.#clicked(at, level, desk);

    if (phase !== "move") this.#held = undefined;

    this.#shown = shownOf(this.#chain, phase === "move" ? at : undefined, input.pixel);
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

  #clicked(at: Snapped, level: Level, desk: Desk): void {
    const chain = this.#chain;

    if (chain === undefined) {
      const on = at.point ?? at.edge;

      tidied(on === undefined ? undefined : desk.buildingOf(on), desk);
      this.#chain = { level, from: at.place };
    } else if (same(at.place, chain.from)) this.#ended(desk);
    else {
      const answer = desk.step({ op: "drawLine", points: [chain.from, at.place] });

      if (answer === undefined) return;

      const edge = drawnBy(answer) ?? chain.edge;

      this.#chain = { level, from: at.place, ...(edge !== undefined && { edge }) };
    }
  }

  /** Ends the chain: its drawing goes where it closes no loop. */
  #ended(desk: Desk): void {
    const edge = this.#chain?.edge;
    const building = edge === undefined ? undefined : desk.buildingOf(edge);

    this.#chain = undefined;

    if (building !== undefined && open(building, desk))
      desk.step({ op: "delete", ids: [building] });
  }
}

export const line = (): Tool => new Line();
