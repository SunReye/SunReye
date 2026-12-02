// The controller's cameras (ADR 32, #908 *Cameras*): one camera state per canvas of the one
// editor. Each canvas holds a 3D camera and a Plan camera and shows one of them, or the roof view
// over them. Turning, panning, zooming and flying change the camera a canvas shows.
import {
  OPENING,
  orbited,
  PLAN,
  panned,
  pinched,
  zoomed,
  type Camera,
  type Canvas,
  type Pixel,
  type Ray,
} from "./camera.ts";
import { flownAt, isPreset, presetOf, type Flight, type Preset } from "./flight.ts";
import type { Kept, KeptViews } from "./kept-views.ts";
import type { Engine, Id } from "@sunreye/scene";
import { framingOf, refitted } from "./framing.ts";

/** What a canvas can be switched to show (ADR 32 *Switching*). */
export type Look = "3d" | "plan";

/** What a canvas's view bar asks for: the compass turns the camera north up, Back leaves the
 * roof view (ADR 32). */
export type Asked = Look | Preset | "northUp" | "back";

/** Which camera a canvas shows: the 3D, the Plan camera or the roof view. */
export type Shows = Look | "roof";

/** What a canvas shows, as the view state publishes it. */
export interface Seen {
  readonly kind: Shows;
  readonly camera: Camera;
  /** The roof view's face: the others show at half opacity. */
  readonly face?: Id;
}

export interface Opened {
  readonly canvases: Readonly<Record<string, Look>>;
  /** Milliseconds since 1970. */
  readonly now: () => number;
  /** What the browser kept of each canvas. */
  readonly kept: KeptViews;
  /** Read to frame the scene. */
  readonly engine: Pick<Engine, "elements" | "read">;
}

interface Held {
  readonly size: Canvas;
  readonly look: Look;
  readonly orbit: Camera;
  readonly plan: Camera;
  /** The flight the camera it shows is on. */
  readonly flight?: Flight;
  /** The roof view over them: leaving it shows the camera as it was. */
  readonly roof?: { readonly face: Id; readonly camera: Camera };
  /** The cameras still where framing put them: each frames the scene again when shown. */
  readonly framed?: readonly Look[];
}

export class Cameras {
  readonly #held = new Map<string, Held>();
  readonly #first: string;
  readonly #now: () => number;
  readonly #engine: Opened["engine"];
  #shown: Readonly<Record<string, Seen>> = {};

  /** The canvases by name, each with the camera it opens on unless the browser `kept` another;
   * the first is the one an input that names none is on. */
  constructor({ canvases, now, kept, engine }: Readonly<Opened>) {
    this.#now = now;
    this.#engine = engine;

    const names = Object.keys(canvases);
    const [first] = names;

    if (first === undefined) throw new RangeError("no canvas");

    this.#first = first;

    for (const name of names)
      this.#held.set(name, {
        size: { width: 1, height: 1 },
        ...(kept[name] ?? { look: canvases[name] ?? "3d", orbit: OPENING, plan: PLAN }),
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

  sizeOf(name: string): Canvas {
    return this.#of(name).size;
  }

  cameraOf(name: string): Camera {
    const { roof, look, orbit, plan } = this.#of(name);

    return roof?.camera ?? (look === "3d" ? orbit : plan);
  }

  /** Shows `face`'s roof view on canvas `name` through `camera`; from one roof view to another,
   * it flies there and the camera to come back to stays. */
  roof(name: string, face: Id, camera: Camera): void {
    const { flight: _grounded, ...held } = this.#of(name);

    this.#held.set(name, { ...held, roof: { face, camera: held.roof?.camera ?? camera } });

    if (held.roof !== undefined) this.#fly(name, camera);

    this.#changed();
  }

  /** Leaves the roof views whose face `leaving` names, and their flights; answers whether one
   * was left. */
  leave(leaving: (face: Id) => boolean = () => true): boolean {
    let left = false;

    for (const [name, { roof, flight: _grounded, ...held }] of this.#held)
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

  /** Puts canvas `name`'s 3D and Plan cameras where they frame the scene, each at its turn. */
  frame(name: string): void {
    const { flight: _landed, ...held } = this.#of(name);
    const fit = framingOf(this.#engine);
    const [orbit, plan] = [fit(held.orbit, held.size), fit(held.plan, held.size)];

    this.#held.set(name, { ...held, orbit, plan, framed: ["3d", "plan"] });
    this.#changed();
  }

  /** Switches canvas `name` to show a camera, or flies its 3D camera to a preset, which frames
   * the scene from its side. */
  look(name: string, asked: Asked): void {
    const held = this.#of(name);
    const { flight, roof, ...still } = held;

    if (asked === "back") this.leave((face) => face === roof?.face);
    else if (isPreset(asked)) {
      if (held.look === "3d" && roof === undefined)
        this.#fly(
          name,
          framingOf(this.#engine)(
            presetOf(flight === undefined ? held.orbit : flight.to, asked),
            held.size,
          ),
        );
    } else if (asked === "northUp") {
      // The camera shown, 3D or Plan, north up as it looks down; the roof view faces its face.
      if (roof === undefined)
        this.#fly(name, { ...(flight?.to ?? this.cameraOf(name)), azimuth: 0 });
    } else this.#held.set(name, refitted({ ...still, look: asked }, this.#engine));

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

  /** Two fingers on canvas `name` moved from `from` to `to`. */
  pinch(name: string, from: readonly [Pixel, Pixel], to: readonly [Pixel, Pixel]): void {
    const { size } = this.#of(name);

    this.#move(name, (camera) => pinched(camera, size, from, to));
  }

  /** Changes the camera canvas `name` shows by hand: a flight stops where it got to. */
  #move(name: string, change: (camera: Camera) => Camera): void {
    this.#held.set(name, this.#set(name, change(this.cameraOf(name))));
    this.#changed();
  }

  #fly(name: string, to: Camera): void {
    const from = this.cameraOf(name);

    this.#held.set(name, { ...this.#of(name), flight: { from, to, start: this.#now() } });
  }

  /** Canvas `name` with the camera it shows put at `camera`, on no flight: no longer framed. */
  #set(name: string, camera: Camera): Held {
    const { flight: _landed, ...held } = this.#of(name);

    if (held.roof !== undefined) return { ...held, roof: { ...held.roof, camera } };

    const moved = { ...held, framed: held.framed?.filter((look) => look !== held.look) ?? [] };

    return held.look === "3d" ? { ...moved, orbit: camera } : { ...moved, plan: camera };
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
