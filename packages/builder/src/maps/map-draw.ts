// The irradiance maps drawn on the model (ADR 37, #1001, ADR 35 Look): each face's own triangles,
// 1 cm out of the roof, carry its map as a texture, so the face's outline clips it, the last
// partly empty row and column with it. An overlay, like the shade a face keeps free: drawn after
// the model against its depth, so a module laid on the face, which stands over the roof, hides
// its own patch and the rest of the map shows round it. A face is built again only when its map or
// the scene's scale is another object than it was drawn from, and freed when it goes.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these, and a map's values are typed arrays. */
import type { FaceMap, Id } from "@sunreye/scene";
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from "three";
import { colours } from "./colours.ts";
import type { Scale } from "./scale.ts";
import type { Sighted } from "./sight.ts";

/** Metres a map lies over its roof: KeptShade's, so the roof does not cut it. */
const LIFT = 0.01;

/** How much of the roof shows through a map, fresh and "veraltet". */
const OPACITY = { fresh: 0.92, stale: 0.5 } as const;

/** What a face is drawn from, to tell whether it must be drawn again. */
interface Drawn {
  readonly map: FaceMap;
  readonly max: number;
  readonly source: BufferGeometry;
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
}

type Vec3 = readonly [number, number, number];

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Where the grid's texture reads each vertex of the roof `from`: along the eave over the face's
 * columns, up the slope over its rows. */
function uvOf(map: FaceMap, position: BufferAttribute): Float32Array {
  const uv = new Float32Array(position.count * 2);
  const [width, height] = [map.columns * map.spacing, map.rows * map.spacing];

  for (let at = 0; at < position.count; at += 1) {
    const from: Vec3 = [
      position.getX(at) - map.origin[0],
      position.getY(at) - map.origin[1],
      position.getZ(at) - map.origin[2],
    ];

    uv[at * 2] = dot(from, map.across) / width;
    uv[at * 2 + 1] = dot(from, map.up) / height;
  }

  return uv;
}

/** The roof `source`'s corners lifted out of it along the map's normal, with the grid's texture
 * coordinates. */
function laid(map: FaceMap, source: BufferGeometry): BufferGeometry | undefined {
  const position = source.getAttribute("position");

  if (!(position instanceof BufferAttribute)) return undefined;

  const [a, b] = [map.across, map.up];

  const normal: Vec3 = [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];

  const lifted = new Float32Array(position.count * 3);

  for (let at = 0; at < position.count; at += 1) {
    lifted[at * 3] = position.getX(at) + normal[0] * LIFT;
    lifted[at * 3 + 1] = position.getY(at) + normal[1] * LIFT;
    lifted[at * 3 + 2] = position.getZ(at) + normal[2] * LIFT;
  }

  const geometry = new BufferGeometry();

  geometry.setAttribute("position", new BufferAttribute(lifted, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvOf(map, position), 2));

  const { index } = source;

  if (index !== null) geometry.setIndex(new BufferAttribute(index.array, 1));

  return geometry;
}

const opacityOf = (stale: boolean): number => (stale ? OPACITY.stale : OPACITY.fresh);

/** `map` on `roof`'s triangles as one mesh; none for a roof without corners. */
function meshOf(
  map: FaceMap,
  scale: Scale,
  stale: boolean,
  roof: BufferGeometry,
): Mesh<BufferGeometry, MeshBasicMaterial> | undefined {
  const geometry = laid(map, roof);

  if (geometry === undefined) return undefined;

  const texture = new DataTexture(
    colours(map, scale),
    map.columns,
    map.rows,
    RGBAFormat,
    UnsignedByteType,
  );

  // A sample is a measure, not a point on a slope: each shows as its own, in the ramp's own
  // colours as the legend draws them.
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  const mesh = new Mesh(
    geometry,
    new MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: opacityOf(stale),
      depthWrite: false,
      side: DoubleSide,
    }),
  );

  mesh.userData["face"] = map.id;

  return mesh;
}

export class MapDraw {
  /** What the host adds beside the model, as an overlay. */
  readonly group = new Group();

  readonly #drawn = new Map<Id, Drawn>();

  constructor() {
    // Before the shade a face keeps free, which is drawn over a map.
    this.group.renderOrder = -1;
  }

  /** The meshes drawn, by the roof face each carries a map of. */
  get faces(): ReadonlyMap<Id, Mesh<BufferGeometry, MeshBasicMaterial>> {
    return new Map([...this.#drawn].map(([id, { mesh }]) => [id, mesh]));
  }

  /** Shows or hides every map. */
  visible(shown: boolean): void {
    this.group.visible = shown;
  }

  /** Draws `shown`'s faces on the roof faces among `solids` that carry them; none clears. */
  show(
    shown: Pick<Sighted, "maps" | "scale" | "stale"> | undefined,
    solids: ReadonlyMap<Id, Mesh>,
  ): void {
    const faces = shown?.maps?.faces ?? [];
    const kept = new Set(faces.map(({ id }) => id));

    for (const id of this.#drawn.keys()) if (!kept.has(id)) this.#free(id);

    if (shown === undefined) return;

    for (const map of faces) this.#face(map, shown, solids.get(map.id));
  }

  dispose(): void {
    for (const id of this.#drawn.keys()) this.#free(id);
  }

  #face(map: FaceMap, { scale, stale }: Pick<Sighted, "scale" | "stale">, roof?: Mesh): void {
    const drawn = this.#drawn.get(map.id);

    if (drawn?.map === map && drawn.max === scale.max && drawn.source === roof?.geometry) {
      drawn.mesh.material.opacity = opacityOf(stale);

      return;
    }

    if (drawn !== undefined) this.#free(map.id);

    if (roof === undefined) return;

    const built = meshOf(map, scale, stale, roof.geometry);

    if (built === undefined) return;

    this.group.add(built);
    this.#drawn.set(map.id, { map, max: scale.max, source: roof.geometry, mesh: built });
  }

  #free(id: Id): void {
    const drawn = this.#drawn.get(id);

    if (drawn === undefined) return;

    this.#drawn.delete(id);
    this.group.remove(drawn.mesh);
    drawn.mesh.geometry.dispose();
    drawn.mesh.material.map?.dispose();
    drawn.mesh.material.dispose();
  }
}
