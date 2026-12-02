// What lies over the roof faces of the model (ADR 35 *Look*, ADR 37, #957, #1001): the roof a
// selected face keeps free of modules, and the irradiance maps, which sit under that shade. Both
// are overlays, drawn after the model.
import { MapDraw } from "../maps/map-draw.ts";
import type { Sighted } from "../maps/sight.ts";
import { KeptShade } from "./kept-shade.ts";

/** What the maps are drawn from: the sight's maps, scale and whether they are stale. */
export type Mapped = Pick<Sighted, "maps" | "scale" | "stale">;

export class OverRoof {
  readonly shade = new KeptShade();
  readonly maps = new MapDraw();

  /** What goes into the studio's scene, the maps first so the shade is drawn over them. */
  get overlays() {
    return [this.maps.group, this.shade.mesh] as const;
  }

  dispose(): void {
    this.shade.dispose();
    this.maps.dispose();
  }
}
