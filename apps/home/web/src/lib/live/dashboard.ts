// Which dashboard a browser opens on (ADR 11, 20).
import type { Reader } from "@sunreye/builder";
import type { Core, Layout, Live } from "../api/core.ts";

export type { Reader };

export type View = "3d" | "2d";

/** Where each browser keeps its toggle. */
export const CHOICE = "sunreye.dashboard";

/** The toggle as a browser kept it; null before it was first used. */
export function keptChoice(value: string | null): View | null {
  return value === "3d" || value === "2d" ? value : null;
}

/** What a browser can and chose. `choice` is its toggle; null before it was first used. */
export interface Means {
  readonly scene: boolean;
  readonly webgl2: boolean;
  readonly lowPower: boolean;
  readonly choice: View | null;
}

export interface Shown {
  readonly shows: View;
  /** Whether the toggle between them is offered. */
  readonly toggles: boolean;
}

/** The 3D scene once a scene exists, unless WebGL2 is missing, power is saved or 2D chosen. */
export function dashboard({ scene, webgl2, lowPower, choice }: Means): Shown {
  const toggles = scene && webgl2 && !lowPower;

  return { shows: toggles && choice !== "2d" ? "3d" : "2d", toggles };
}

/** A layout that has a scene: the geometry engine's document (ADR 30). */
export type SceneLayout = Layout & { readonly document: string };

/** The layout in force when it has a scene; viewers read it too (ADR 20). */
export async function sceneLayout(
  core: Readonly<Pick<Core, "layout">>,
): Promise<SceneLayout | null> {
  const read = await core.layout().catch(() => null);

  return read === null || "problem" in read || read.document === undefined || read.document === null
    ? null
    : { ...read, document: read.document };
}

/** The devices reporting a connected vehicle, whose car places park a car (ADR 35 *Car places*);
 * none until the stream answers. */
export function connectedLoadpoints(live?: Live): number[] {
  if (live === undefined || "problem" in live) return [];

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the core's own values.
  return Object.entries(live.devices).flatMap(([id, series]) =>
    series["ev.connected"] === 1 ? [Number(id)] : [],
  );
}

/** The scene's occlusion bake by its key (ADR 35); none where the core has none or cannot say. */
export const bakeReader =
  (core: Readonly<Pick<Core, "occlusionBake">>) =>
  async (key: string): ReturnType<Reader> => {
    const read = await core.occlusionBake(key);

    return "problem" in read ? undefined : read;
  };

/** An uploaded car body's own occlusion bake by its id (ADR 35 *Cars*); none where the core has
 * none or cannot say. */
export const bodyBakeReader =
  (core: Readonly<Pick<Core, "bodyBake">>) =>
  async (id: string): ReturnType<Reader> => {
    const read = await core.bodyBake(id);

    return "problem" in read ? undefined : read;
  };

/** Reads an uploaded car body's bytes from the core; none where it refuses. */
export const bodyReader =
  (core: Readonly<Pick<Core, "carBody">>) =>
  async (id: string): ReturnType<Reader> => {
    const read = await core.carBody(id);

    return "problem" in read ? undefined : read;
  };
