// The aerial image Home lends the editor (ADR 33): what the core stores, as one thing to draw.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the core's client, and generated types are mutable. */
import type { Corners } from "@sunreye/builder/editor";
import type { Core, Problem } from "../api/core.ts";
import type { Site } from "../api/site.ts";

/** The picture, where it lies and whose it is. */
export interface Lent {
  /** An object URL of the picture; the page revokes it when it is let go. */
  readonly url: string;
  readonly corners: Corners;
  readonly credit: string;
}

/** Makes the URL a picture is shown by. */
export interface Urls {
  make(picture: Blob): string;
}

const OBJECT_URLS: Urls = { make: (picture) => URL.createObjectURL(picture) };

/** A corner as two finite metres; none for a malformed one. */
function point(corner: readonly number[]): readonly [number, number] | undefined {
  const [x, z] = corner;

  return x !== undefined && z !== undefined && Number.isFinite(x) && Number.isFinite(z)
    ? [x, z]
    : undefined;
}

/** The four corners of `frame`; none for a frame that holds other. */
function cornersOf(corners: readonly (readonly number[])[]): Corners | undefined {
  const [first, second, third, fourth, ...extra] = corners.map((corner) => point(corner));

  if (first === undefined || second === undefined || third === undefined || fourth === undefined)
    return undefined;

  return extra.length === 0 ? [first, second, third, fourth] : undefined;
}

/** The core's stored image as the editor draws it; none where the core holds none, or the frame
 * is not a square's four corners. */
export async function lentAerial(
  core: Pick<Core, "aerialFrame" | "aerialImage">,
  urls: Urls = OBJECT_URLS,
): Promise<Lent | undefined> {
  const frame = await core.aerialFrame();

  if ("problem" in frame) return undefined;

  const corners = cornersOf(frame.corners);

  if (corners === undefined) return undefined;

  const picture = await core.aerialImage();

  if ("problem" in picture) return undefined;

  return { url: urls.make(picture), corners, credit: frame.credit };
}

/** What the image depends on: none until the site is known, the viewer's one, else when the stored
 * image was fetched. */
export function loadKey(site?: Site | Problem): string | undefined {
  if (site === undefined) return undefined;

  return "problem" in site ? "viewer" : (site.loadedAt ?? "none");
}
