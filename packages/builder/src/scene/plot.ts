// The ground the studio stands a scene on (ADR 20 Look): a floor that fades into the page round
// the plot, and fog past it, which the weather's closes in by its metres of visibility (ADR 23).
import { Fog, type Mesh, Vector2 } from "three";
import { ground } from "./backdrop.ts";
import { untone, type Triple } from "./tone.ts";
import { fogMetres, type SceneWeather } from "./weather.ts";
import { weathered } from "./weathered.ts";

/** Where the fog starts and ends in clear air, as radii of the plot and metres past them: far
 * off, so only the far ground melts into the page. */
const CLEAR = { near: [4, 40], far: [16, 160] } as const;

/** The nearest the weather's fog ends, as radii of the plot and metres past them: just past the
 * plot's far side (3.5 radii from the camera that frames it), so dense 50 m fog veils the house
 * heavily without erasing it while remaining distinct from 200 m visibility. */
const VEILED = [3.6, 5] as const;

/** The share of the visibility at which linear fog is whole. Air takes a thing's contrast by
 * the distance's exponent, down to a fiftieth at the visibility (Koschmieder): a line from the
 * camera with that slope is whole at the visibility over ln 50, about a quarter of it. */
const WHOLE = 1 / Math.log(50);

/** The floor fades into the page from four fifths of the plot's radius to twice it (ADR 35
 * *Look*). */
const FADE = { start: 0.8, end: 2 } as const;
const BUILDER_FADE = { start: 250, end: 1000 } as const;

/** The radius of a plot nothing stands on yet, in metres: about a house's, so the floor an empty
 * scene shows is the place one will stand on. */
export const EMPTY = 7;

export class Plot {
  #radius = EMPTY;
  readonly #editing: boolean;

  readonly #fade = {
    centre: { value: new Vector2() },
    start: { value: EMPTY * FADE.start },
    end: { value: EMPTY * FADE.end },
  };

  readonly floor: Mesh = ground(this.#fade);

  /** How far the weather's fog has closed in, 0 to 1. */
  #mist = 0;

  /** Metres from the camera to the plot's middle. */
  #stand = 0;

  /** Far ground and trees melt into its colour, the page's. */
  readonly fog = new Fog(0xffffff);

  constructor(editing = false) {
    this.#editing = editing;
    this.floor.name = "floor";
    this.fit(0, 0, EMPTY);
  }

  /** Fits the floor's fade and the fog to the plot: its centre east and south, and its radius in
   * metres. */
  fit(east: number, south: number, radius: number): void {
    this.#radius = radius;
    this.#fade.centre.value.set(east, south);
    this.#fade.start.value = Math.max(radius * FADE.start, this.#editing ? BUILDER_FADE.start : 0);
    this.#fade.end.value = Math.max(radius * FADE.end, this.#editing ? BUILDER_FADE.end : 0);

    const side = 2 * this.#fade.end.value;

    this.floor.position.x = east;
    this.floor.position.z = south;
    this.floor.scale.set(side, side, 1);
    this.#reach();
  }

  /** How far from the plot's middle the floor's fade starts and ends, in metres. */
  get faded() {
    return { start: this.#fade.start.value, end: this.#fade.end.value };
  }

  /** The `weather` on the floor and in the fog, which lands on `air`, the backdrop's colour. */
  weather(weather: SceneWeather, air: Triple, exposure: number): void {
    this.fog.color.setRGB(...untone(air, exposure));
    this.mist(weather.fog);
    weathered(this.floor, weather);
  }

  /** The camera stands `metres` from the plot's middle. One farther off than it frames the plot
   * from, zoomed out or a parallel camera's far eye, has the air start past the plot's far side:
   * no distance fogs the model out. */
  stand(metres: number): void {
    this.#stand = metres;
    this.#reach();
  }

  /** Closes the fog in `density` of the way, 0 to 1. */
  mist(density: number): void {
    this.#mist = density;
    this.#reach();
  }

  /** In metres from the camera, as the air is: the weather's fog ends at about a quarter of its
   * visibility and starts next to the camera, so it deepens across the plot. Thinner air starts
   * farther off, by the square of how far it ends, up to clear air's own distances. */
  #reach(): void {
    const radius = this.#radius;
    const at = ([radii, past]: readonly [number, number]): number => radius * radii + past;
    const clear = at(CLEAR.far);
    const far = Math.min(clear, Math.max(fogMetres(this.#mist) * WHOLE, at(VEILED)));
    const back = Math.max(0, this.#stand + radius - at(CLEAR.near));

    this.fog.far = far + back;
    this.fog.near = at(CLEAR.near) * (far / clear) ** 2 + back;
  }
}
