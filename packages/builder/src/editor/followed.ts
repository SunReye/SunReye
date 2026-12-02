// The page's results following the editor's engine (ADR 37, #1000): each step's scene is sent once
// the page is idle, a drag marks every answer stale, and the profile limits and buildings around
// it go with the scene, by reference while they are unchanged.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays; the service and its compiled WASM are driven. */
import type { Engine, Neighbour, ProfileLimits } from "@sunreye/scene";
import { Results } from "../results/service.ts";
import type { Opening } from "./opening.ts";
import { observed, type Call } from "./observed.ts";

/** What of the service the host reaches through the editor: its run, its instant, what it tells
 * (the maps too, which the view leaves out), its end. */
export type Handle = Pick<Results, "run" | "at" | "end" | "listen">;

/** What of the service the editor's steps tell. */
export type Follower = Pick<Results, "scene" | "editing">;

/** The calls that take a step, or end a drag, which shows the scene as it stands again. */
const STEPS: ReadonlySet<Call["name"]> = new Set([
  "load",
  "apply",
  "commit",
  "cancel",
  "undo",
  "redo",
]);

const NONE: readonly Neighbour[] = [];

const refused = (call: Call): boolean => call.result instanceof Object && "refused" in call.result;

/** The scene sent to `results` once `idle` runs, at most once per wait, with the buildings around
 * it and the profile limits as last handed. */
class Sender {
  neighbours = NONE;
  limits: Readonly<Record<number, ProfileLimits>> = {};
  #handed = "{}";
  #waiting = false;

  constructor(
    readonly engine: Readonly<Engine>,
    readonly results: Follower,
    readonly idle: (then: () => void) => void,
  ) {}

  /** Keeps `limits` where they differ from those last handed, and sends the scene. */
  hand(limits: Readonly<Record<number, ProfileLimits>>): void {
    const text = JSON.stringify(limits);

    if (text === this.#handed) return;

    this.limits = limits;
    this.#handed = text;
    this.send();
  }

  send(): void {
    if (this.#waiting) return;

    this.#waiting = true;
    this.idle(() => {
      this.#waiting = false;

      const document = this.engine.save();

      // A drag runs: its commit or cancel sends the scene.
      if (document instanceof Object) return;

      this.results.scene(document, this.neighbours, this.limits);
    });
  }
}

/** `engine`, telling `results` each step's scene once `idle` runs and each drag. */
export function followed(
  engine: Readonly<Engine>,
  results: Follower,
  idle: (then: () => void) => void,
): Engine {
  const sender = new Sender(engine, results, idle);

  const told = observed(engine, (call) => {
    if (refused(call)) return;

    if (call.name === "begin" || call.name === "preview") results.editing();
    else if (STEPS.has(call.name)) sender.send();
  });

  return {
    ...told,
    hand: (limits) => {
      told.hand(limits);
      sender.hand(limits);
    },
    surround: (neighbours) => {
      told.surround(neighbours);
      sender.neighbours = neighbours;
      sender.send();
    },
  };
}

/** What an editor opens on, its engine followed where the host runs results, and the service. */
export interface Following {
  readonly opening: Readonly<Opening>;
  readonly results: Results | undefined;
}

/** The page's results on `opening`'s engine, which merges their parts; none where the host runs
 * none. */
export function following(opening: Readonly<Opening>): Following {
  const { engine, clock, results: running } = opening;

  if (running === undefined) return { opening, results: undefined };

  const results = new Results({
    ...running,
    merge: (parts, warranty) => engine.mergeYears(parts, warranty),
  });

  return { opening: { ...opening, engine: followed(engine, results, clock.idle) }, results };
}
