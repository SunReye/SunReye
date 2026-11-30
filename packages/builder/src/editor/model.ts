// The model the editor draws (#930, #939, ADR 35 Look): the engine's meshes in matte clay, walls
// off-white and roof faces a cooler grey, or a part's own colour as a flat tint, each under its
// element's id and redrawn when an answer names it, in place where it kept its corners, so a
// drag's frames make nothing new on the GPU; the trim along the roof faces, drawn only; an item's
// mesh run by run in the finishes the engine names (#945); a refusal's meshes in red and, in the
// roof view, all but its face and the roof items on it at half opacity; the night light of its
// lit panes (#946); every module in one instanced draw (#957). It holds what the engine answered
// and nothing it could be asked for.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these, and an answer's meshes are typed arrays. */
import type { Answer, Id, Mesh as Answered } from "@sunreye/scene";
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  type InstancedMesh,
  Mesh,
  MeshStandardMaterial,
} from "three";
import { clay, roofing } from "../scene/materials.ts";
import { finished, PLAIN } from "./finished.ts";
import { Glow } from "./glow.ts";
import { ITEM_FINISHES, itemMaterials } from "./item-finishes.ts";
import { ModuleDraw } from "./module-draw.ts";
import { GroundLayers } from "./ground-layers.ts";
import { isRoofItem } from "./roof-kinds.ts";
import { outlineOf, surfaceOf, trimmed, type Outline, type Surface } from "./solids.ts";

const NONE: readonly never[] = [];

/** The red a refusal's meshes are drawn in. */
const RED = 0xef4444;

export class Model {
  /** What the studio's sun shades and its occlusion darkens: the meshes and nothing else. */
  readonly group = new Group();
  /** The engine's meshes by element id. */
  readonly solids = new Map<Id, Mesh>();
  /** The lit panes' glow, and the light they spill, which the host adds beside the model. */
  readonly glow = new Glow();

  readonly #finishes = {
    wall: finished(clay, { wall: true, faded: false }),
    roof: finished(roofing, { wall: false, faded: false }),
    wallFaded: finished(clay, { wall: true, faded: true }),
    roofFaded: finished(roofing, { wall: false, faded: true }),
    /** The trim's, kept across answers: a material three.js lets go of takes its program along,
     * and the next frame compiles it again. */
    trim: new MeshStandardMaterial({ roughness: 0.92 }),
    red: finished(() => new MeshStandardMaterial({ color: RED, roughness: 0.92 }), PLAIN),
  };

  /** An item's materials, by `ITEM_FINISHES`, its lit panes the glow's. */
  readonly #item = itemMaterials(() => this.glow.pane);
  readonly #layers = new GroundLayers();
  readonly modules = new ModuleDraw();

  /** Tinted finishes by surface, fade and colour, kept across answers as the clay's are. */
  readonly #tinted = new Map<string, MeshStandardMaterial>();
  /** Each tinted mesh's colour: a part's own roof or wall colour. */
  readonly #tints = new Map<Id, string>();
  readonly #surfaces = new Map<Id, Surface | "item">();
  /** Each roof face's corners, where its trim lies, and its colour. */
  readonly #outlines = new Map<Id, Outline>();
  #trim: InstancedMesh[] = [];
  #red: readonly Id[] = NONE;
  /** The roof view's face; none outside it. */
  #face: Id | undefined;
  /** Each roof item's face, which it shows with in the roof view. */
  readonly #onFace = new Map<Id, Id>();

  /** Draws what an engine call changed: each changed mesh in place of the one of its id, and none
   * for an element that went or whose mesh is empty. True when the model is not as it was. */
  show({ changed, deleted }: Answer): boolean {
    const laid = this.modules.show({ changed, deleted }, this.group);
    let moved = changed.meshes.size > 0;

    for (const [id, value] of changed.derived)
      if (isRoofItem(value)) this.#onFace.set(id, value.face);

    for (const id of deleted) moved = this.#drop(id) || moved;

    for (const [id, mesh] of changed.meshes) this.#redraw(id, mesh);

    if (moved) this.#moved();

    return moved || laid;
  }

  /** `mesh` drawn for `id`, in place where it can be; none where it is empty. */
  #redraw(id: Id, mesh: Answered): void {
    if (mesh.indices.length === 0) this.#drop(id);
    else if (!this.#refill(id, mesh)) {
      this.#drop(id);
      this.#add(id, mesh);
    }
  }

  /** What follows a change: the trim along the roofs, and the spill under the lit panes, which
   * by day is not laid, so a drag's answers cast no rays for it. */
  #moved(): void {
    this.#retrim();
    this.#layers.layer(this.solids);

    if (this.glow.on) this.glow.lay(this.#built());
  }

  /** How far the lamps are on (`Daylight.lamps`); answers whether anything glows another way. */
  light(lamps: number): boolean {
    const dark = !this.glow.on;
    const changed = this.glow.light(lamps);

    if (dark && this.glow.on) this.glow.lay(this.#built());

    return changed;
  }

  /** A refusal's meshes red, and in the roof view all but its face's and roof items' faded. */
  paint(red: readonly Id[], face?: Id): boolean {
    if (red === this.#red && face === this.#face) return false;

    this.#red = red;
    this.#face = face;
    this.modules.paint(red);

    for (const [id, solid] of this.solids) solid.material = this.#materialOf(id);

    return true;
  }

  dispose(): void {
    for (const id of this.solids.keys()) this.#drop(id);

    this.#shed(this.#trim);
    this.#trim = [];

    for (const finish of [...Object.values(this.#finishes), ...this.#item]) finish.dispose();

    this.glow.dispose();
    this.modules.dispose();

    for (const finish of this.#tinted.values()) finish.dispose();
  }

  #add(id: Id, mesh: Answered): void {
    const geometry = new BufferGeometry()
      .setAttribute("position", new BufferAttribute(mesh.positions, 3))
      .setIndex(new BufferAttribute(mesh.indices, 1));

    // The sun's shadow is biased along the normal, which a mesh of the engine's does not carry.
    geometry.computeVertexNormals();

    const solid = new Mesh(geometry);

    solid.castShadow = solid.receiveShadow = true;
    this.solids.set(id, solid);
    this.#learn(id, mesh);
    this.group.add(solid);
  }

  /** What `mesh` is, wall, roof or an item drawn run by run, so its clay, and a roof face's
   * outline, for the solid of `id`. */
  #learn(id: Id, mesh: Answered): void {
    const runs = mesh.finishes ?? NONE;
    const surface = runs.length > 0 ? "item" : surfaceOf(mesh);
    const solid = this.solids.get(id);
    let start = 0;

    this.#surfaces.set(id, surface);
    this.glow.learn(id, mesh);
    solid?.geometry.clearGroups();

    this.#layers.learn(id, mesh, solid);

    for (const { finish, count } of runs) {
      solid?.geometry.addGroup(start, count, ITEM_FINISHES.indexOf(finish));
      start += count;
    }

    if (mesh.tint === undefined) this.#tints.delete(id);
    else this.#tints.set(id, mesh.tint);

    if (surface === "roof") this.#outlines.set(id, { corners: outlineOf(mesh), colour: mesh.tint });
    else this.#outlines.delete(id);

    if (solid !== undefined) solid.material = this.#materialOf(id);
  }

  /** Lays `mesh` into the geometry drawn for `id` where it has as many corners and triangles: a
   * drag's previews move them, and the GPU's buffers are refilled, not made again. False where
   * there is none such. */
  #refill(id: Id, mesh: Answered): boolean {
    const geometry = this.solids.get(id)?.geometry;
    const position = geometry?.getAttribute("position");
    const index = geometry?.getIndex();

    if (
      geometry === undefined ||
      !(position instanceof BufferAttribute) ||
      index === null ||
      index === undefined ||
      position.array.length !== mesh.positions.length ||
      index.array.length !== mesh.indices.length
    )
      return false;

    position.array = mesh.positions;
    index.array = mesh.indices;
    position.needsUpdate = index.needsUpdate = true;
    geometry.computeVertexNormals();
    // Worked out again where next asked: culling and the shadow's fit read them.
    geometry.boundingBox = geometry.boundingSphere = null;
    this.#learn(id, mesh);

    return true;
  }

  /** Whether there was a mesh of `id` to drop. */
  #drop(id: Id): boolean {
    const solid = this.solids.get(id);

    if (solid === undefined) return false;

    this.group.remove(solid);
    solid.geometry.dispose();
    this.solids.delete(id);
    this.#surfaces.delete(id);
    this.#tints.delete(id);
    this.#outlines.delete(id);
    this.#layers.forget(id);
    this.glow.forget(id);
    this.#onFace.delete(id);

    return true;
  }

  /** The walls and roof faces: what a lit pane's spill may lie on. */
  #built(): Mesh[] {
    return [...this.solids].flatMap(([id, solid]) =>
      this.#surfaces.get(id) === "item" ? [] : [solid],
    );
  }

  /** Whether the solid of `id` shows at half opacity: in the roof view, all but its face and the
   * roof items on it. */
  #faded(id: Id): boolean {
    return this.#face !== undefined && id !== this.#face && this.#onFace.get(id) !== this.#face;
  }

  /** What the solid of `id` is drawn in: one material, which draws an item's runs alike, or an
   * item's own for each run. */
  #materialOf(id: Id): MeshStandardMaterial | MeshStandardMaterial[] {
    if (this.#red.includes(id)) return this.#finishes.red;

    const surface = this.#surfaces.get(id);
    const faded = this.#faded(id);
    const tint = this.#tints.get(id);

    if (tint !== undefined) return this.#tintedIn(tint, { roof: surface === "roof", faded });

    if (faded) return surface === "roof" ? this.#finishes.roofFaded : this.#finishes.wallFaded;

    if (surface === "item") return this.#item;

    return surface === "roof" ? this.#finishes.roof : this.#finishes.wall;
  }

  /** A part's own colour as a flat matte tint, in the clay's finish. */
  #tintedIn(
    tint: string,
    { roof, faded }: { roof: boolean; faded: boolean },
  ): MeshStandardMaterial {
    const key = `${roof ? "roof" : "wall"}|${faded ? "faded" : "full"}|${tint}`;
    const kept = this.#tinted.get(key);

    if (kept !== undefined) return kept;

    const made = finished(() => (roof ? roofing(tint) : clay(tint)), { wall: !roof, faded });

    this.#tinted.set(key, made);

    return made;
  }

  #retrim(): void {
    const kept = this.#trim;

    this.#trim = trimmed([...this.#outlines.values()], this.#finishes.trim, kept);
    this.#shed(kept.filter((run) => !this.#trim.includes(run)));

    for (const run of this.#trim) if (!kept.includes(run)) this.group.add(run);
  }

  #shed(runs: readonly InstancedMesh[]): void {
    for (const run of runs) {
      this.group.remove(run);
      run.geometry.dispose();
      run.dispose();
    }
  }
}
