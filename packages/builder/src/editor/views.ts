// The controller's one door to its cameras (ADR 32, #908 *Cameras*, #927): navigation ahead of
// the mode, the views' button, the roof view and "Ansicht ausrichten", and each canvas's last view
// kept in the browser once it comes to rest. It reads the engine only to frame a face and to find
// an edge; navigating never reaches it.
import type { Engine, Id } from "@sunreye/scene";
import { edgeNear, levelled, REACH_PX, type Ends } from "./align.ts";
import {
  metresPerPixel,
  onGround,
  pixelOfRay,
  rayThrough,
  type Camera,
  type Canvas,
  type Pixel,
  type Ray,
} from "./camera.ts";
import { Cameras, type Asked, type Look, type Seen } from "./cameras.ts";
import { Hands, type Taken } from "./hands.ts";
import { keptOf, type Keeping } from "./kept-views.ts";
import type { Item } from "./menu.ts";
import type { Picked } from "./filter.ts";
import { faceUnder, roofCamera } from "./roof.ts";
import type { Pointed } from "./mode.ts";

export type { Asked, Canvas, Keeping, Look, Seen };

/** The wheel turned over a canvas, or a trackpad's pinch, which the browser tells as one. */
export interface WheelInput {
  /** From the camera through the pointer. */
  readonly ray: Ray;
  /** Pixels it scrolled: under none zooms in. */
  readonly delta: number;
  /** The canvas it is on, by the host's name; none, the editor's first. */
  readonly canvas?: string;
}

/** How much a pixel of wheel zooms: 120, a mouse's notch, about a quarter. */
const ZOOM = 0.002;

export interface Seeing {
  readonly engine: Pick<Engine, "read" | "nearby" | "pick" | "elements">;
  /** The host's canvases by name, each with the camera it opens on; one 3D canvas for none. */
  readonly canvases?: Readonly<Record<string, Look>> | undefined;
  /** Milliseconds since 1970. */
  readonly now: () => number;
  readonly keeping?: Keeping | undefined;
}

export class Views {
  readonly #engine: Seeing["engine"];
  readonly #cameras: Cameras;
  readonly #hands = new Hands();
  readonly #keeping: Keeping | undefined;
  /** The pointers down on any canvas: no view is kept while a hand is on one. */
  readonly #down = new Set<number>();
  /** What showed when the views were last kept, or found kept, and what was written then. */
  #kept: Readonly<Record<string, Seen>>;
  #written: string | undefined;
  /** The edge the menu's "Ansicht ausrichten" levels, on the canvas it was opened on. */
  #aligning: { readonly canvas: string; readonly ends: Ends } | undefined;
  /** The canvases whose size is known, and those to frame once it is: a size comes after the
   * scene, and a view the browser kept is never framed over. */
  readonly #sized = new Set<string>();
  readonly #unframed: Set<string>;

  constructor({ engine, canvases, now, keeping }: Readonly<Seeing>) {
    this.#engine = engine;
    this.#keeping = keeping;
    const kept = keptOf(keeping?.read() ?? null);
    const opened = canvases ?? { main: "3d" };

    this.#cameras = new Cameras({
      canvases: opened,
      now,
      kept,
      engine,
    });
    this.#unframed = new Set(Object.keys(opened).filter((name) => kept[name] === undefined));
    this.#kept = this.#cameras.shown;
  }

  /** What each canvas shows: another object whenever that changes. */
  get shown(): Readonly<Record<string, Seen>> {
    return this.#cameras.shown;
  }

  get flying(): boolean {
    return this.#cameras.flying;
  }

  /** The name of the canvas an input that names none is on. */
  get first(): string {
    return this.#cameras.first;
  }

  cameraOf(name: string): Camera {
    return this.#cameras.cameraOf(name);
  }

  sizeOf(name: string): Canvas {
    return this.#cameras.sizeOf(name);
  }

  /** The ground under the middle of the first canvas; none where its camera sees none there. */
  middle(): readonly [number, number] | undefined {
    const { width, height } = this.sizeOf(this.first);

    return onGround(
      rayThrough(this.cameraOf(this.first), this.sizeOf(this.first), [width / 2, height / 2]),
    );
  }

  /** Where canvas `name` shows the pointer `ray` runs from; none for one not ahead of it. */
  pixelOf(name: string, ray: Ray): Pixel | undefined {
    return pixelOfRay(this.cameraOf(name), this.sizeOf(name), ray);
  }

  resize(name: string, size: Canvas): void {
    this.#cameras.resize(name, size);

    // A canvas not laid out yet has no size to frame for.
    if (size.width <= 0 || size.height <= 0) return;

    this.#sized.add(name);

    if (this.#unframed.delete(name)) this.#framed(name);
  }

  /** A whole scene came, a template's or a restored draft's: every canvas frames it, and no
   * roof view of what was there stays. */
  frame(): void {
    this.#cameras.leave();

    for (const name of Object.keys(this.shown))
      if (this.#sized.has(name)) this.#framed(name);
      else this.#unframed.add(name);
  }

  /** Frames canvas `name`. A framed view is the editor's, not the user's last: it is not kept,
   * so the next open frames what stands there then. */
  #framed(name: string): void {
    this.#cameras.frame(name);
    this.#kept = this.#cameras.shown;
  }

  /** What canvas `name`'s views' button, camera switch or Back asks for. */
  look(name: string, asked: Asked): void {
    this.#cameras.look(name, asked);
    this.#keep();
  }

  /** A frame: the flights play to the clock's now. */
  tick(): void {
    this.#cameras.tick();
    this.#keep();
  }

  /** The wheel: zooms to the cursor. */
  wheel(input: Readonly<WheelInput>): void {
    this.#cameras.zoom(input.canvas ?? this.first, input.ray, Math.exp(input.delta * ZOOM));
    this.#keep();
  }

  /** A key pressed or let go: Space held makes a left drag pan. Answers whether it was Space. */
  space(key: string, held: boolean): boolean {
    if (key !== " ") return false;

    this.#hands.space(held);

    return true;
  }

  /** A pointer on canvas `name`: answers whether it navigated, in any mode. */
  pointer(name: string, input: Pointed): Taken {
    if (input.phase === "down") this.#down.add(input.id);
    else if (input.phase !== "move") this.#down.delete(input.id);

    const taken = this.#hands.pointer(input, {
      pan: (by) => {
        this.#cameras.pan(name, by);
      },
      pinch: (from, to) => {
        this.#cameras.pinch(name, from, to);
      },
    });

    this.#keep();

    return taken;
  }

  /** A mode's drag that navigates: it orbits in 3D and pans the Plan camera and roof view. */
  dragged(name: string, by: readonly [number, number]): void {
    this.#cameras.dragged(name, by);
  }

  /** Shows `face`'s roof view on canvas `name`, framed as the engine reads the face now; its own
   * face clicked again, the view stays where it was panned. */
  roof(name: string, face: Id): void {
    if (this.shown[name]?.face === face) return;

    const reading = this.#engine.read([face]);
    const mesh = "refused" in reading ? undefined : reading.meshes.get(face);
    const camera = mesh && roofCamera(mesh.positions, mesh.indices, this.sizeOf(name));

    if (camera !== undefined) this.#cameras.roof(name, face, camera);
  }

  /** A double click on canvas `name` with `picked` selected: the one roof face, or module on a
   * face, opens its roof view. Answers whether one opened. */
  opens(name: string, picked: readonly Picked[]): boolean {
    const [one] = picked;

    const face =
      picked.length === 1 && (one?.kind === "face" || one?.kind === "module")
        ? faceUnder(this.#engine, one.id)
        : undefined;

    if (face !== undefined) this.roof(name, face);

    return face !== undefined;
  }

  /** Leaves the roof views whose face `leaving` names, every one where it names none; answers
   * whether one was left. */
  leave(leaving?: (face: Id) => boolean): boolean {
    const left = this.#cameras.leave(leaving);

    this.#keep();

    return left;
  }

  /** What a right click along `ray` on canvas `name` adds to the menu: in the Plan camera, an
   * edge near it offers to lay it level. */
  menu(name: string, ray: Ray): readonly Item[] {
    const ends =
      this.shown[name]?.kind === "plan"
        ? edgeNear(
            this.#engine,
            ray,
            REACH_PX * metresPerPixel(this.cameraOf(name), this.sizeOf(name)),
          )
        : undefined;

    this.#aligning = ends && { canvas: name, ends };

    return ends === undefined ? [] : [{ action: "alignView" }];
  }

  /** What a right click that picked `picked` adds to the menu: the one roof face's roof view, until
   * canvas `name` shows it. */
  roofable(name: string, picked: readonly Picked[]): readonly Item[] {
    const [one] = picked;

    return picked.length === 1 && one?.kind === "face" && this.shown[name]?.face !== one.id
      ? [{ action: "roofView" }]
      : [];
  }

  /** What the menu's "Ansicht ausrichten" and "Dachansicht" do, on the first canvas. */
  take(action: "alignView" | "roofView", picked: readonly Picked[]): void {
    if (action === "alignView") this.align();
    else this.opens(this.first, picked);
  }

  /** Whether the menu's "Ansicht ausrichten" has an edge to level. */
  get aligning(): boolean {
    return this.#aligning !== undefined;
  }

  /** "Ansicht ausrichten": the Plan camera turns the least that lays the menu's edge level. */
  align(): void {
    const aligning = this.#aligning;

    if (aligning !== undefined)
      this.#cameras.turn(aligning.canvas, (azimuth) => levelled(azimuth, aligning.ends));
  }

  /** Keeps each canvas's view in the browser once it changed and has come to rest: no hand on a
   * canvas and no camera flying. */
  #keep(): void {
    const { shown } = this.#cameras;

    if (this.#keeping === undefined || this.#kept === shown) return;

    if (this.#down.size > 0 || this.flying) return;

    const text = JSON.stringify(this.#cameras.kept());

    // A roof view opened or left changes what shows, not what is kept.
    if (text !== this.#written) this.#keeping.write(text);

    this.#written = text;
    this.#kept = shown;
  }
}
