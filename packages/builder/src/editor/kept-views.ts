// Each canvas's last view, kept per browser (ADR 32 *Switching*, ADR 35 *Rendering*): which
// camera it showed and where its 3D and its Plan camera stood. What cannot be read is not kept.
import type { Camera } from "./camera.ts";

/** Where the host keeps the views: a browser's local storage. */
export interface Keeping {
  /** What was last written; none where nothing was or it cannot be read. */
  readonly read: () => string | null;
  readonly write: (text: string) => void;
}

/** Each canvas's view as kept, by its name. */
export type KeptViews = Readonly<Record<string, Kept>>;

/** One canvas's view as kept. */
export interface Kept {
  readonly look: "3d" | "plan";
  readonly orbit: Camera;
  readonly plan: Camera;
}

function isCamera(value: unknown): value is Camera {
  return (
    value instanceof Object &&
    "target" in value &&
    Array.isArray(value.target) &&
    value.target.length === 3 &&
    value.target.every((n) => Number.isFinite(n)) &&
    "azimuth" in value &&
    Number.isFinite(value.azimuth) &&
    "elevation" in value &&
    Number.isFinite(value.elevation) &&
    "distance" in value &&
    Number.isFinite(value.distance) &&
    (!("orthographic" in value) || value.orthographic === true || value.orthographic === false)
  );
}

function isKept(value: unknown): value is Kept {
  return (
    value instanceof Object &&
    "look" in value &&
    (value.look === "3d" || value.look === "plan") &&
    "orbit" in value &&
    isCamera(value.orbit) &&
    "plan" in value &&
    isCamera(value.plan)
  );
}

/** The views kept in `text`, by canvas; one that cannot be read is left out. */
export function keptOf(text: string | null): KeptViews {
  try {
    const value: unknown = JSON.parse(text ?? "{}");

    return value instanceof Object
      ? Object.fromEntries(
          Object.entries(value).filter(
            (entry: readonly [string, unknown]): entry is [string, Kept] => isKept(entry[1]),
          ),
        )
      : {};
  } catch {
    return {};
  }
}
