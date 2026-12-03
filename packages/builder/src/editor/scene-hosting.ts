// What a host of a stored scene asks of it beside its flow lines (ADR 35 *Live dashboard*): the
// cars it parks, its objects to label, where the camera puts them, and the light of its strings.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM, the editor and the engine, read in place. */
import type { Engine } from "@sunreye/scene";
import { motion } from "../motion/tier.svelte.ts";
import { pixelOf, type Pixel, type Vec3 } from "./camera.ts";
import { defaultCar, defaultCarBake } from "./default-car.ts";
import type { Editor } from "./editor.ts";
import { litModules } from "./module-lit.ts";
import { readKinds } from "./read-kinds.ts";
import type { Renderer } from "./renderer.ts";
import { objectsOf, type SceneObjects } from "./scene-objects.ts";

/** What a host reads of the scene and has it draw. */
export interface Hosting {
  /** Parks a car on each car place whose loadpoint device is `connected`, in its uploaded body
   * where `body` reads it. */
  readonly park: (
    connected: ReadonlySet<number>,
    body: ((id: string) => Promise<ArrayBuffer | undefined>) | undefined,
  ) => void;
  /** The scene's strings, equipment objects and car places, where their labels hang, and the
   * corners of the box round the house. Read once: the document is. */
  readonly objects: () => SceneObjects;
  /** Lights each string's modules by its share of its peak, 0 to 1; a string left out or of none
   * is dark. */
  readonly glow: (shares: ReadonlyMap<number, number | null>) => void;
  /** Where `at` lands on the canvas as the camera stands; none behind it. */
  readonly pixel: (at: Vec3) => Pixel | undefined;
  /** Calls `moved` each time the camera moves; the answer stops it. */
  readonly follow: (moved: () => void) => () => void;
}

export function hosting(
  renderer: Renderer,
  {
    editor,
    engine,
    canvas,
    bodyBake,
  }: Readonly<{
    editor: Editor;
    engine: Engine;
    canvas: HTMLCanvasElement;
    bodyBake?: ((id: string) => Promise<ArrayBuffer | undefined>) | undefined;
  }>,
  plant: ReadonlySet<number> | undefined,
): Hosting {
  const modules = new Map(
    readKinds(engine, engine.elements(), ["string"]).map(([id, v]) => [id, v.modules]),
  );

  return {
    park: (connected, body) => {
      renderer.park(connected, {
        template: defaultCar,
        body,
        still: () => motion.still,
        bake: (id) => (id === undefined ? defaultCarBake() : bodyBake?.(id)),
      });
    },
    objects: () => ({ objects: objectsOf(engine, plant), house: renderer.extent() ?? [] }),
    glow: (shares) => {
      renderer.glow(litModules(modules, shares));
    },
    pixel: (at) => {
      const camera = editor.view.cameras["main"]?.camera;

      return (
        camera && pixelOf(camera, { width: canvas.clientWidth, height: canvas.clientHeight }, at)
      );
    },
    follow: (moved) => editor.subscribe(moved),
  };
}
