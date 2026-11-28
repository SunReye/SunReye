// The studio the editor draws in (#930, #939, ADR 35 Look): the model in white clay under the fixed
// afternoon sun, on a floor that fades into the page, in this browser's 3D quality, with tilt-shift
// and depth of field off, and Ultra's refining burst on each picture it settles on. It draws when
// told and keeps no loop; what it asks for is a redraw, which the renderer paces.
import { Box3, Sphere, type Group, type OrthographicCamera, type PerspectiveCamera } from "three";
import { cssColour } from "../scene/backdrop.ts";
import { Burst } from "../scene/burst.ts";
import { daylight, theme } from "../scene/light.ts";
import { openStudio, type Opened } from "../scene/studio-look.svelte.ts";
import type { Studio } from "../scene/studio.ts";

/** The page's colour, which the backdrop and the floor's fade land on. */
const PAGE = "var(--background)";

function dark(): boolean {
  return document.documentElement.classList.contains("dark");
}

export class Stage {
  readonly studio: Studio;
  readonly #opened: Opened;
  readonly #watch: MutationObserver;
  readonly #stop: () => void;
  readonly #burst: Burst;

  /** A studio on `canvas` through `camera`, with tilt-shift and depth of field off while
   * `editing`; `changed` asks for a redraw when its look does; no picture is refined while
   * `held`. */
  constructor(
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws on it.
    canvas: HTMLCanvasElement,
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws with it.
    camera: PerspectiveCamera | OrthographicCamera,
    editing: boolean,
    changed: () => void,
    held: () => boolean,
  ) {
    this.#opened = openStudio(canvas, camera);
    this.studio = this.#opened.studio;
    this.#burst = new Burst(this.studio, held);
    this.#light();
    // Light and dark mode are the root element's class.
    this.#watch = new MutationObserver(() => {
      this.#light();
      changed();
    });
    this.#watch.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    // The 3D quality is the browser's choice and the frame watch's: each change draws again.
    this.#stop = $effect.root(() => {
      $effect(() => {
        this.#opened.follow(editing);
        changed();
      });
    });
  }

  /** Draws a frame, then refines it in Ultra's burst unless held or changed first. From the first
   * frame on the frame watch (ADR 21) judges the device, and not by the compiling that came
   * first. The editor draws on a change and runs no loop of its own, so the watch's own idle
   * frames are the evidence, and a drag that strains the device steps Auto's 3D quality down as
   * it does the dashboard's. */
  draw(): void {
    this.studio.render();
    this.#opened.settle();
    this.#burst.start();
  }

  /** The picture is about to change: what refined the last one is void. */
  rest(): void {
    this.#burst.rest();
  }

  /** Draws through `camera` from the next frame on, `back` metres farther from the plot than it
   * frames it. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws with it.
  aim(camera: PerspectiveCamera | OrthographicCamera, back: number): void {
    if (camera !== this.studio.camera) this.studio.aim(camera, back);
  }

  /** Fits the sun's shadow and the floor's fade to what `model` holds, and draws the sun's
   * shadow again: something that casts one changed. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js measures it.
  fit(model: Group): void {
    const bounds = new Box3().setFromObject(model).getBoundingSphere(new Sphere());

    if (bounds.isEmpty()) bounds.center.set(0, 0, 0);

    this.studio.frame(bounds.center, bounds.radius);
  }

  dispose(): void {
    this.#burst.rest();
    this.#stop();
    this.#watch.disconnect();
    this.#opened.close();
    this.studio.dispose();
  }

  #light(): void {
    this.studio.light(daylight(null), theme(dark()), cssColour(PAGE));
  }
}
