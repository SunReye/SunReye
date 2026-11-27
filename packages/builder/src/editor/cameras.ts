// The controller's cameras (ADR 32, #908 *Cameras*): one camera state per canvas of the one
// editor. Each canvas holds a 3D camera and a Plan camera and shows one of them, or the roof view
// over them. Turning, panning, zooming and flying change the camera a canvas shows.
import {
  OPENING,
  orbited,
  panned,
  rayThrough,
  zoomed,
  type Camera,
  type Canvas,
  type Pixel,
  type Ray,
} from "./camera.ts";
import { flownAt, isPreset, presetOf, type Flight, type Preset } from "./flight.ts";
import type { Kept, KeptViews } from "./kept-views.ts";
import type { Id } from "@sunreye/scene";

/** What a canvas can be switched to show (ADR 32 *Switching*). */
export type Look = "3d" | "plan";

/** What a canvas's views' button, camera switch and Back ask for: "Norden oben" turns the Plan
 * camera north up, Back leaves the roof view (ADR 32). */
export type Asked = Look | Preset | "northUp" | "back";

/** Which camera a canvas shows: the 3D, the Plan camera or the roof view. */
export type Shows = Look | "roof";

const middleOf = ([a, b]: readonly [Pixel, Pixel]): Pixel => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** How far apart two fingers are; never none, so a ratio of two stays finite. */
const spreadOf = ([a, b]: readonly [Pixel, Pixel]): number =>
  Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));

/** What a canvas shows, as the view state publishes it. */
export interface Seen {
  readonly kind: Shows;
  readonly camera: Camera;
  /** The roof view's face: the others show at half opacity. */
  readonly face?: Id;
}

/** Where the Plan camera opens: straight down on the origin, north up, as wide as the 3D. */
const PLAN: Camera = {
  target: [0, 0, 0],
  azimuth: 0,
  elevation: 90,
  distance: OPENING.distance,
  orthographic: true,
};

/** What the cameras are opened on. */
export interface Opened {
  readonly canvases: Readonly<Record<string, Look>>;
  /** Milliseconds since 1970. */
  readonly now: () => number;
  /** What the browser kept of each canvas. */
  readonly kept: KeptViews;
}

/** One canvas's cameras. */
interface Held {
  readonly size: Canvas;
  readonly look: Look;
  readonly orbit: Camera;
  readonly plan: Camera;
  /** The flight the camera it shows is on. */
  readonly flight?: Flight;
  /** The roof view over them: leaving it shows the camera as it was. */
  readonly roof?: { readonly face: Id; readonly camera: Camera };
}

export class Cameras {
  readonly #held = new Map<string, Held>();
  readonly #first: string;
  readonly #now: () => number;
  #shown: Readonly<Record<string, Seen>> = {};

  /** The canvases by name, each with the camera it opens on unless the browser `kept` another;
   * the first is the one an input that names none is on. */
  constructor({ canvases, now, kept }: Readonly<Opened>) {
    this.#now = now;

    const names = Object.keys(canvases);
    const [first] = names;

    if (first === undefined) throw new RangeError("no canvas");

    this.#first = first;

    for (const name of names)
      this.#held.set(name, {
        size: { width: 1, height: 1 },
        look: canvases[name] ?? "3d",
        orbit: OPENING,
        plan: PLAN,
        ...kept[name],
      });

    this.#changed();
  }

  /** What each canvas shows: another object whenever that changes. */
  get shown(): Readonly<Record<string, Seen>> {
    return this.#shown;
  }

  /** The name of the canvas an input that names none is on. */
  get first(): string {
    return this.#first;
  }

  /** Canvas `name`'s size in CSS pixels. */
  sizeOf(name: string): Canvas {
    return this.#of(name).size;
  }

  /** The camera canvas `name` shows. */
  cameraOf(name: string): Camera {
    const { roof, look, orbit, plan } = this.#of(name);

    return roof?.camera ?? (look === "3d" ? orbit : plan);
  }

  /** Shows `face`'s roof view on canvas `name` through `camera`; from one roof view to another,
   * the camera to come back to stays. */
  roof(name: string, face: Id, camera: Camera): void {
    const { flight: _grounded, ...held } = this.#of(name);

    this.#held.set(name, { ...held, roof: { face, camera } });
    this.#changed();
  }

  /** Leaves the roof views whose face `leaving` names; answers whether one was left. */
  leave(leaving: (face: Id) => boolean = () => true): boolean {
    let left = false;

    for (const [name, { roof, ...held }] of this.#held)
      if (roof !== undefined && leaving(roof.face)) {
        this.#held.set(name, held);
        left = true;
      }

    this.#changed();

    return left;
  }

  resize(name: string, size: Canvas): void {
    this.#held.set(name, { ...this.#of(name), size });
  }

  /** Whether a camera is on a flight: the host plays frames until none is. */
  get flying(): boolean {
    return [...this.#held.values()].some(({ flight }) => flight !== undefined);
  }

  /** Switches canvas `name` to show a camera, or flies its 3D camera to a preset. */
  look(name: string, asked: Asked): void {
    const held = this.#of(name);
    const { flight, roof, ...still } = held;

    if (asked === "back") this.leave((face) => face === roof?.face);
    else if (isPreset(asked)) {
      if (held.look === "3d" && roof === undefined)
        this.#fly(name, presetOf(flight === undefined ? held.orbit : flight.to, asked));
    } else if (asked === "northUp") this.turn(name, () => 0);
    else this.#held.set(name, { ...still, look: asked });

    this.#changed();
  }

  /** Flies canvas `name`'s Plan camera, where it shows it, to the turn `to` gives for its own. */
  turn(name: string, to: (azimuth: number) => number): void {
    const { look, plan, flight, roof } = this.#of(name);
    const from = flight === undefined ? plan : flight.to;

    if (look === "plan" && roof === undefined)
      this.#fly(name, { ...from, azimuth: to(from.azimuth) });

    this.#changed();
  }

  /** Plays the flights to the clock's now. */
  tick(): void {
    for (const [name, { flight }] of this.#held)
      if (flight !== undefined) {
        const camera = flownAt(flight, this.#now());
        const held = this.#set(name, camera);

        this.#held.set(name, camera === flight.to ? held : { ...held, flight });
      }

    this.#changed();
  }

  /** A navigating drag of `by` pixels on canvas `name`: it orbits the 3D camera and pans the
   * Plan camera and the roof view, whose orbit is locked. */
  dragged(name: string, by: Pixel): void {
    const { look, size, roof } = this.#of(name);

    this.#move(name, (camera) =>
      look === "3d" && roof === undefined
        ? orbited(camera, by, size.height)
        : panned(camera, size, by),
    );
  }

  /** Zooms canvas `name`'s camera by `factor`, keeping what `ray` points at where it shows. */
  zoom(name: string, ray: Ray, factor: number): void {
    this.#move(name, (camera) => zoomed(camera, ray, factor));
  }

  /** Moves canvas `name`'s camera across its view so the scene follows `by` pixels. */
  pan(name: string, by: Pixel): void {
    const { size } = this.#of(name);

    this.#move(name, (camera) => panned(camera, size, by));
  }

  /** Two fingers on canvas `name` moved from `from` to `to`: what was under their middle follows
   * it, and the scene grows as they spread. */
  pinch(name: string, from: readonly [Pixel, Pixel], to: readonly [Pixel, Pixel]): void {
    const { size } = this.#of(name);
    const [before, after] = [middleOf(from), middleOf(to)];

    this.#move(name, (camera) => {
      const moved = panned(camera, size, [after[0] - before[0], after[1] - before[1]]);
      const ray = rayThrough(moved, size, after);

      return zoomed(moved, ray, spreadOf(from) / spreadOf(to));
    });
  }

  /** Changes the camera canvas `name` shows by hand: a flight stops where it got to. */
  #move(name: string, change: (camera: Camera) => Camera): void {
    this.#held.set(name, this.#set(name, change(this.cameraOf(name))));
    this.#changed();
  }

  /** Flies the camera canvas `name` shows to `to`. */
  #fly(name: string, to: Camera): void {
    const from = this.cameraOf(name);

    this.#held.set(name, { ...this.#of(name), flight: { from, to, start: this.#now() } });
  }

  /** Canvas `name` with the camera it shows put at `camera`, on no flight. */
  #set(name: string, camera: Camera): Held {
    const { flight: _landed, ...held } = this.#of(name);

    if (held.roof !== undefined) return { ...held, roof: { ...held.roof, camera } };

    return held.look === "3d" ? { ...held, orbit: camera } : { ...held, plan: camera };
  }

  #of(name: string): Held {
    const held = this.#held.get(name);

    if (held === undefined) throw new RangeError(`no canvas ${name}`);

    return held;
  }

  #changed(): void {
    const shown: Record<string, Seen> = {};
    let changed = false;

    for (const name of this.#held.keys()) {
      const was = this.#shown[name];
      const { look, roof } = this.#of(name);
      const camera = this.cameraOf(name);

      // A canvas whose camera did not change keeps what it showed: its renderer draws nothing.
      shown[name] =
        was?.camera === camera && was.face === roof?.face
          ? was
          : roof === undefined
            ? { kind: look, camera }
            : { kind: "roof", camera, face: roof.face };
      changed ||= shown[name] !== was;
    }

    if (changed) this.#shown = shown;
  }

  /** What the browser keeps of each canvas: never a roof view. */
  kept(): KeptViews {
    const views: Record<string, Kept> = {};

    for (const [name, { look, orbit, plan }] of this.#held) views[name] = { look, orbit, plan };

    return views;
  }
}
