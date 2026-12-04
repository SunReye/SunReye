// Each editor canvas holds a 3D and a Plan camera, with a temporary roof view over them (ADR 32).
import {
  OPENING,
  orbited,
  PLAN,
  panned,
  pinched,
  pinchedIn,
  zoomed,
  zoomedIn,
  type Camera,
  type Canvas,
  type Pixel,
  type Ray,
  type Vec3,
} from "./camera.ts";
import { flownAt, isPreset, presetOf, type Flight, type Preset } from "./flight.ts";
import type { Kept, KeptViews } from "./kept-views.ts";
import type { Engine, Id } from "@sunreye/scene";
import { centreOf, framedAbout, framingOf, missesPlant, plantFrame, refitted } from "./framing.ts";

export type Look = "3d" | "plan";

export type Asked = Look | Preset | "northUp" | "back";

export type Shows = Look | "roof";

export interface Seen {
  readonly kind: Shows;
  readonly camera: Camera;
  readonly face?: Id;
}

export interface Opened {
  readonly canvases: Readonly<Record<string, Look>>;
  readonly now: () => number;
  readonly kept: KeptViews;
  readonly engine: Pick<Engine, "elements" | "read">;
  readonly orbit?: (() => readonly Vec3[]) | undefined;
}

interface Held {
  readonly size: Canvas;
  readonly look: Look;
  readonly orbit: Camera;
  readonly plan: Camera;
  readonly flight?: Flight;
  readonly roof?: { readonly face: Id; readonly camera: Camera };
  readonly framed?: readonly Look[];
}

export class Cameras {
  readonly #held = new Map<string, Held>();
  readonly #first: string;
  readonly #now: () => number;
  readonly #engine: Opened["engine"];
  readonly #orbit: Opened["orbit"];
  #shown: Readonly<Record<string, Seen>> = {};

  constructor({ canvases, now, kept, engine, orbit }: Readonly<Opened>) {
    this.#now = now;
    this.#engine = engine;
    this.#orbit = orbit;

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

  get shown(): Readonly<Record<string, Seen>> {
    return this.#shown;
  }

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

  resize(name: string, size: Canvas, first: boolean): void {
    const held = this.#of(name);
    const pivot = first ? centreOf(this.#orbit?.() ?? []) : undefined;
    const orbit = pivot === undefined ? held.orbit : { ...held.orbit, target: pivot };

    this.#held.set(name, { ...held, size, orbit });

    if (pivot !== undefined) this.#changed();
  }

  get flying(): boolean {
    return [...this.#held.values()].some(({ flight }) => flight !== undefined);
  }

  /** A kept editing camera only serves while it shows the plant. */
  missesPlant(name: string): boolean {
    const { look, orbit, size } = this.#of(name);

    return this.#orbit === undefined && look === "3d" && missesPlant(this.#engine, orbit, size);
  }

  frame(name: string): void {
    const { flight: _landed, ...held } = this.#of(name);
    const corners = this.#orbit?.() ?? [];
    const fit = framingOf(this.#engine);

    const orbit =
      this.#orbit === undefined
        ? plantFrame(this.#engine, held.orbit, held.size)
        : corners.length > 0
          ? framedAbout(held.orbit, corners, held.size)
          : fit(held.orbit, held.size);

    this.#held.set(name, {
      ...held,
      orbit,
      plan: fit(held.plan, held.size),
      framed: ["3d", "plan"],
    });
    this.#changed();
  }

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
    } else if (asked === "northUp") this.turn(name, () => 0);
    else
      this.#held.set(
        name,
        refitted({ ...still, look: asked }, this.#engine, this.#orbit === undefined),
      );

    this.#changed();
  }

  turn(name: string, to: (azimuth: number) => number): void {
    const { flight, roof } = this.#of(name);
    const from = flight?.to ?? this.cameraOf(name);

    if (roof === undefined) this.#fly(name, { ...from, azimuth: to(from.azimuth) });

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

  zoom(name: string, ray: Ray, factor: number): void {
    this.#move(name, (camera) =>
      this.#orbit ? zoomedIn(camera, factor) : zoomed(camera, ray, factor),
    );
  }

  pan(name: string, by: Pixel): void {
    if (!this.#orbit) this.#move(name, (camera) => panned(camera, this.#of(name).size, by));
  }

  pinch(name: string, from: readonly [Pixel, Pixel], to: readonly [Pixel, Pixel]): void {
    this.#move(name, (camera) =>
      this.#orbit ? pinchedIn(camera, from, to) : pinched(camera, this.#of(name).size, from, to),
    );
  }

  #move(name: string, change: (camera: Camera) => Camera): void {
    this.#held.set(name, this.#set(name, change(this.cameraOf(name))));
    this.#changed();
  }

  #fly(name: string, to: Camera): void {
    this.#held.set(name, {
      ...this.#of(name),
      flight: { from: this.cameraOf(name), to, start: this.#now() },
    });
  }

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

  kept(): KeptViews {
    const views: Record<string, Kept> = {};

    for (const [name, { look, orbit, plan }] of this.#held) views[name] = { look, orbit, plan };

    return views;
  }
}
