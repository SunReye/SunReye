// A browser that already kept a view (ADR 32 *Kept per browser*): an editor opened over it opens
// there and frames nothing, so a test can aim through a camera it names.
import type { Camera } from "../../../../../../packages/builder/src/editor/camera.ts";
import type { Opening } from "../../../../../../packages/builder/src/editor/editor.ts";

/** A browser that kept the first canvas's 3D camera at `orbit`: the editor opens there and frames
 * nothing. */
export const keptAt = (orbit: Camera): NonNullable<Opening["views"]> => ({
  read: () =>
    JSON.stringify({
      main: {
        look: "3d",
        orbit,
        plan: { ...orbit, azimuth: 0, elevation: 90, orthographic: true },
      },
    }),
  write: () => {},
});
