// What a host of a stored scene asks of it beside its flow lines (ADR 35 *Live dashboard*): the
// cars it parks, its objects to label, where the camera puts them, and the light of its strings.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM, the editor and the engine, read in place. */
import type { Engine } from "@sunreye/scene";
import { pixelOf, type Pixel, type Vec3 } from "./camera.ts";
import { sceneGarage } from "./default-car.ts";
import type { Editor } from "./editor.ts";
import { litModules } from "./module-lit.ts";
import { readKinds } from "./read-kinds.ts";
import type { Renderer, Weather } from "./renderer.ts";
import { houseOf, objectsOf, type SceneObjects } from "./scene-objects.ts";
import type { Reader } from "./reader.ts";

export { houseOf };

export type { Reader, Weather };

/** Where the plant stands, for the sun's position. */
export interface Place {
  readonly latitude: number;
  readonly longitude: number;
}

/** The current time, place and weather that light a read-only scene (ADR 23, 35). */
export interface SkyAt {
  readonly place?: Place | undefined;
  /** Milliseconds since 1970. */
  readonly now?: number | undefined;
  readonly weather?: Weather | undefined;
  /** Measured PV share of peak (0 to 1) for snow-covered modules; null when none. */
  readonly share?: number | null | undefined;
  /** Steps directly instead of easing (first paint or still tier). */
  readonly instant?: boolean | undefined;
}

/** What a host reads of the scene and has it draw. */
export interface Hosting {
  /** Parks a car on each car place whose loadpoint device is `connected`, in its uploaded body
   * where `body` reads it. */
  readonly park: (connected: ReadonlySet<number>, body: Reader | undefined) => void;
  /** The scene's strings, equipment objects and car places, where their labels hang, and the
   * corners of the box round the house. Read once: the document is. */
  readonly objects: () => SceneObjects;
  /** Lights each string's modules by its share of its peak, 0 to 1; a string left out or of none
   * is dark. Eases over 400 ms unless `instant`. */
  readonly glow: (shares: ReadonlyMap<number, number | null>, instant?: boolean) => void;
  /** Lights the scene for the plant's current time and weather (ADR 23, 35). */
  readonly sky: (at: SkyAt) => void;
  /** Where `at` lands on the canvas as the camera stands; none behind it. */
  readonly pixel: (at: Vec3) => Pixel | undefined;
  /** Calls `moved` each time the camera moves; the answer stops it. */
  readonly follow: (moved: () => void) => () => void;
}

export interface HostedScene {
  readonly editor: Editor;
  readonly engine: Engine;
  readonly canvas: HTMLCanvasElement;
  readonly house: readonly Vec3[];
  readonly bodyBake?: Reader | undefined;
}

export function hosting(
  renderer: Renderer,
  { editor, engine, canvas, house, bodyBake }: HostedScene,
  plant: ReadonlySet<number> | undefined,
): Hosting {
  const modules = new Map(
    readKinds(engine, engine.elements(), ["string"]).map(([id, v]) => [id, v.modules]),
  );

  return {
    park: (connected, body) => {
      renderer.park(connected, sceneGarage(body, bodyBake));
    },
    objects: () => ({ objects: objectsOf(engine, plant), house }),
    glow: (shares, instant) => {
      renderer.glow(litModules(modules, shares), instant);
    },
    sky: ({ place, now, weather, share, instant }) => {
      const sun =
        place !== undefined && now !== undefined
          ? engine.sun({
              latitude: place.latitude,
              longitude: place.longitude,
              unix: Math.floor(now / 1000),
            })
          : undefined;

      renderer.sky(sun, weather, share ?? null, instant);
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
