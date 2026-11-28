// A pitched roof's trim (ADR 20 Look): caps along its ridges and hips, gutters along its eaves.
// Found on the faces the pv crate laid out; drawn only, never shading.
import {
  Color,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";
import type { Face, Point } from "../builder/pv.ts";
import { dot, normal } from "../builder/vector.ts";
import { TONE } from "./materials.ts";
import { level } from "./surfaces.ts";

/** An edge of a roof face, in the crate's frame, with its face's colour. */
export interface Edge {
  readonly from: Point;
  readonly to: Point;
  readonly colour?: string;
}

export interface Trim {
  /** Where two pitched faces meet and fall away: a ridge or a hip, not a valley. */
  readonly ridges: readonly Edge[];
  /** A pitched face's level, lowest edge. */
  readonly eaves: readonly Edge[];
  /** A pitched face's sloping outer edge. */
  readonly verges: readonly Edge[];
}

/** A point to the millimetre: the crate gives a shared corner twice, a rounding apart. */
const key = ([x, y, z]: Point): string =>
  `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;

/** An edge's key, whichever way it runs. */
function span(from: Point, to: Point): string {
  const [a, b] = [key(from), key(to)];

  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** An edge with its face's corners and lowest height. */
type Side = Edge & { readonly low: number; readonly face: readonly Point[] };

/** Each pitched roof face's edges. */
function sides(faces: readonly Face[]): Side[] {
  return faces
    .filter((face) => face.surface === "roof" && !level(face))
    .flatMap(({ corners, colour }) => {
      const low = Math.min(...corners.map((corner) => corner[2]));

      return corners.flatMap((from, i) => {
        const to = corners[(i + 1) % corners.length];

        if (to === undefined) return [];

        const side = { from, to, low, face: corners };

        return [colour === undefined ? side : { ...side, colour }];
      });
    });
}

/** Metres an eave may lie over its face's lowest corner. */
const LEVEL = 0.001;

/** Whether two faces meeting along a line rise from it: a corner of one stands over the other's
 * plane. */
function valley(one: Side, other: Side): boolean {
  const up = normal(one.face);

  return other.face.some(
    (corner) =>
      dot([corner[0] - one.from[0], corner[1] - one.from[1], corner[2] - one.from[2]], up) > LEVEL,
  );
}

const bare = ({ from, to, colour }: Side): Edge =>
  colour === undefined ? { from, to } : { from, to, colour };

/** The ridges, hips and eaves of the pitched roofs among `faces`. */
export function edges(faces: readonly Face[]): Trim {
  const all = sides(faces);
  const met = new Map<string, number>();

  for (const { from, to } of all) {
    const at = span(from, to);

    met.set(at, (met.get(at) ?? 0) + 1);
  }

  const first = new Map<string, Side>();

  return {
    // Each line two faces share, once, where they fall away from it.
    ridges: all.flatMap((side) => {
      const at = span(side.from, side.to);
      const before = first.get(at);

      first.set(at, before ?? side);

      return met.get(at) === 2 && before !== undefined && !valley(before, side)
        ? [bare(before)]
        : [];
    }),
    eaves: all
      .filter(
        ({ from, to, low }) =>
          met.get(span(from, to)) === 1 &&
          Math.abs(from[2] - to[2]) < LEVEL &&
          from[2] - low < LEVEL,
      )
      .map((side) => bare(side)),
    verges: all
      .filter(({ from, to }) => met.get(span(from, to)) === 1 && Math.abs(from[2] - to[2]) >= LEVEL)
      .map((side) => bare(side)),
  };
}

/** A roof's own tone, for a roof without a colour. */
const ROOF = TONE.roof;

/** Metres: a ridge cap's radius, a verge tile's, a gutter's, and how far a gutter hangs under
 * its eave. */
const CAP = 0.09;
const VERGE = 0.05;
const GUTTER = 0.06;
const HUNG = 0.05;

/** East, north, up to three.js: x east, y up, z south. */
const toThree = ([east, north, up]: Point): Vector3 => new Vector3(east, up, 0 - north);

/** An edge with its round's radius and how far the round hangs under it. */
export type Round = Edge & { readonly radius: number; readonly drop: number };

/** Lays `run` into `mesh`'s instances, which hold at least as many; it draws that many. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws with it.
export function lay(mesh: InstancedMesh, run: readonly Round[]): void {
  const [matrix, turn, up] = [new Matrix4(), new Quaternion(), new Vector3(0, 1, 0)];

  for (const [i, { from, to, colour, radius, drop }] of run.entries()) {
    const [a, b] = [toThree(from), toThree(to)];
    const along = new Vector3().subVectors(b, a);
    const length = along.length();

    turn.setFromUnitVectors(up, along.normalize());
    a.add(b).multiplyScalar(0.5).y -= drop;
    mesh.setMatrixAt(i, matrix.compose(a, turn, new Vector3(radius, length, radius)));
    mesh.setColorAt(i, new Color(colour ?? ROOF));
  }

  mesh.count = run.length;
  mesh.instanceMatrix.needsUpdate = true;

  if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;

  // Worked out again where next asked: culling reads them.
  mesh.boundingBox = mesh.boundingSphere = null;
}

/** Rounds laid along `run` in one instanced mesh. */
export function rounds(
  run: readonly Round[],
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws with it.
  material: MeshStandardMaterial,
): InstancedMesh {
  const mesh = new InstancedMesh(new CylinderGeometry(1, 1, 1, 8, 1, true), material, run.length);

  lay(mesh, run);
  mesh.name = "trim";

  return mesh;
}

const round = (edge: Edge, radius: number): Round => Object.assign({ radius, drop: 0 }, edge);

const matte = (): MeshStandardMaterial => new MeshStandardMaterial({ roughness: 0.92 });

/** The rounds of the trim of the pitched roofs among `faces`: a run of caps and verges in the
 * roof's colour, and one of gutters in the roof's own tone; none that is empty. */
export function runs(faces: readonly Face[]): (readonly Round[])[] {
  const { ridges, eaves, verges } = edges(faces);

  const caps: Round[] = [
    ...ridges.map((edge) => round(edge, CAP)),
    ...verges.map((edge) => round(edge, VERGE)),
  ];

  const gutters = eaves.map(({ from, to }) => ({ from, to, radius: GUTTER, drop: HUNG }));

  return [caps, gutters].filter((run: readonly Round[]) => run.length > 0);
}

/** The trim of the pitched roofs among `faces`: caps and verges in the roof's colour, and
 * gutters in the roof's own tone, all matte; nothing without any. */
export function trim(faces: readonly Face[]): InstancedMesh[] {
  return runs(faces).map((run) => rounds(run, matte()));
}
