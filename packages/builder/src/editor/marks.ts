// What is drawn over the model (#930, ADR 35 Look): Rectangle's outline on the ground, the outlines
// of what picking names, drawn through it, a module's round its panel, and the roof a selected face
// keeps free of modules (#957), Lay row's ghost (#966), Wire's strings (#960), optimizers' and
// micro-inverters' markers (#969, #971), with the handles' and drawings' groups. All of them are
// overlays: out of the model's shadows and its occlusion, and drawn after it.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these. */
import type { Id, Landed, Triangle } from "@sunreye/scene";
import {
  BufferAttribute,
  BufferGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  type Mesh,
  type Object3D,
} from "three";
import { cssColour } from "../scene/backdrop.ts";
import { asOverlay } from "../scene/overlays.ts";
import { GhostDraw } from "./ghost-draw.ts";
import type { Look } from "./looks.ts";
import { OverRoof, type Mapped } from "./over-roof.ts";
import type { ModuleDraw } from "./module-draw.ts";
import { DeviceDraw, MICRO_INVERTER_LOOK, OPTIMIZER_LOOK } from "./device-draw.ts";
import { runsOf, WireDraw, type Wired } from "./wire-draw.ts";

export type { Look, Mapped };

type Outline = NonNullable<Look["outline"]>;

const NO_OUTLINE: Outline = { selected: [], hovered: [] };

const NONE: readonly Id[] = [];

/** Metres a helper lies over the ground, so the floor does not cut it. */
const OVER = 0.02;

export class Marks {
  /** What goes into the studio's scene, each an overlay. */
  readonly overlays: readonly Object3D[];

  /** Rectangle's outline on the ground, drawn after the model and through it. */
  readonly #rectangle = new LineLoop(
    new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(12), 3)),
    new LineBasicMaterial({ color: 0x2563eb, depthTest: false }),
  );

  /** The outlines over the model, drawn through it: the selection's, and the hovered faintly. */
  readonly #group = new Group();
  readonly #lines: (LineSegments | LineLoop)[] = [];
  #outlined = NO_OUTLINE;
  readonly #selected = new LineBasicMaterial({ color: 0x2563eb, depthTest: false });
  readonly #hovered = new LineBasicMaterial({
    color: 0x2563eb,
    depthTest: false,
    transparent: true,
    opacity: 0.35,
  });

  readonly #solids: ReadonlyMap<Id, Mesh>;
  readonly #modules: ModuleDraw;
  readonly #roof = new OverRoof();
  readonly #ghost = new GhostDraw();
  readonly #wires: WireDraw;
  readonly #optimizers: DeviceDraw;
  readonly #micros: DeviceDraw;

  /** Marks over the `solids` and `modules` of the model, beside `others`, the handles' and
   * drawings' groups. */
  constructor(solids: ReadonlyMap<Id, Mesh>, modules: ModuleDraw, others: readonly Object3D[]) {
    this.#solids = solids;
    this.#modules = modules;
    this.#wires = new WireDraw(modules, cssColour);
    this.#optimizers = new DeviceDraw(modules, OPTIMIZER_LOOK);
    this.#micros = new DeviceDraw(modules, MICRO_INVERTER_LOOK);
    this.#rectangle.visible = false;
    this.#rectangle.renderOrder = 1;
    this.#group.renderOrder = 2;
    this.overlays = [
      this.#rectangle,
      this.#group,
      ...this.#roof.overlays,
      this.#ghost.mesh,
      this.#wires.group,
      this.#optimizers.group,
      this.#micros.group,
      ...others,
    ].map((object) => asOverlay(object));
  }

  /** Gebäude zeichnen's outline on the ground or a roof face, or none: a wall drawn there and
   * back, or the rectangle. */
  rectangle(outline: Look["rectangle"]): void {
    this.#rectangle.visible = outline !== undefined;

    if (outline === undefined) return;

    const { corners, height = 0 } = outline;
    const at = this.#rectangle.geometry.getAttribute("position");
    const round = corners.length === 4 ? corners : [...corners, ...corners.toReversed()];

    for (const [index, [x, z]] of round.slice(0, 4).entries())
      at.setXYZ(index, x, height + OVER, z);

    at.needsUpdate = true;
  }

  /** Shades the roof a selected face keeps free; none hides it. */
  shade(triangles: readonly Triangle[] | undefined): void {
    this.#roof.shade.show(triangles);
  }

  /** The irradiance maps on the roof faces among the model's meshes; none clears them. */
  maps(shown: Mapped | undefined): void {
    this.#roof.maps.show(shown, this.#solids);
  }

  /** Shows or hides the maps. */
  mapped(shown: boolean): void {
    this.#roof.maps.visible(shown);
  }

  /** Lay row's ghost; none hides it. */
  ghost(ghost?: Landed): void {
    this.#ghost.show(ghost);
  }

  /** Wire's strings and AC circuits, tinted and their wiring order drawn, and the modules
   * `toWire` outlined; none outside Wire. */
  wire(wired: Wired | undefined, toWire: readonly Id[] = NONE): void {
    this.#wires.draw(wired === undefined ? undefined : runsOf(wired), toWire);
  }

  /** The Ertrag level's loss tint, after Wire's: Wire's tints clear it. */
  losses(look: Look): void {
    this.#modules.tintedBy(look);
  }

  /** A marker on each module `marked`, under an optimizer, and one of another look on each
   * `micro`, under a micro-inverter. */
  markDevices(marked: readonly Id[], micro: readonly Id[]): void {
    this.#optimizers.draw(marked);
    this.#micros.draw(micro);
  }

  /** Outlines what `outline` names; the same outline again changes nothing. */
  outline(outline: Look["outline"] = NO_OUTLINE): void {
    if (outline === this.#outlined) return;

    this.#outlined = outline;
    this.trace();
  }

  /** Outlines the meshes picking names, each drawn without an index so no mesh count grows: again
   * after an answer, which may have replaced them. */
  trace(): void {
    this.#wires.trace();
    this.#optimizers.trace();
    this.#micros.trace();

    for (const line of this.#lines) line.geometry.dispose();

    this.#lines.length = 0;
    this.#group.clear();

    const { selected, hovered } = this.#outlined;

    for (const [ids, material] of [
      [hovered, this.#hovered],
      [selected, this.#selected],
    ] as const)
      for (const id of ids) {
        const line = this.#lineOf(id, material);

        if (line === undefined) continue;

        line.renderOrder = 2;
        this.#lines.push(line);
        this.#group.add(line);
      }
  }

  /** The outline of `id`: a solid's edges, or a module's panel round its corners (#910). */
  #lineOf(id: Id, material: LineBasicMaterial): LineSegments | LineLoop | undefined {
    const solid = this.#solids.get(id);

    if (solid !== undefined) return new LineSegments(new EdgesGeometry(solid.geometry), material);

    const corners = this.#modules.corners(id);

    return corners === undefined
      ? undefined
      : new LineLoop(new BufferGeometry().setFromPoints([...corners]), material);
  }

  dispose(): void {
    this.#wires.dispose();
    this.#optimizers.dispose();
    this.#micros.dispose();
    this.#roof.dispose();
    this.#ghost.dispose();
    this.#outlined = NO_OUTLINE;
    this.trace();
    this.#rectangle.geometry.dispose();
    this.#selected.dispose();
    this.#hovered.dispose();
  }
}
