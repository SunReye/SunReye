// Edit shape's handles (ADR 31 *Handles per mode*, #925): the points and edges of the one
// selected object, each where the engine's reading puts it. A part's stand on its eaves; a
// building's lines that no part stands on, on the ground.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Id, Reading } from "@sunreye/scene";
import type { OutlineHandle } from "./gizmo.ts";
import { eavesOf, edgesOf, placesOf } from "./sizing.ts";
import type { Stood } from "./stood.ts";

/** The points and edges `reading` reads as handles `height` above the ground, but those `seen`
 * already: the edges first, so that a press on a corner takes its point. */
function handlesAt(reading: Reading, height: number, seen: Set<Id>): OutlineHandle[][] {
  const places = placesOf(reading);
  const fresh = (id: Id): boolean => !seen.has(id) && seen.add(id).has(id);

  const lines = edgesOf(reading).flatMap(([id, { from, to }]): OutlineHandle[] => {
    const [start, end] = [places.get(from), places.get(to)];

    if (start === undefined || end === undefined || !fresh(id)) return [];

    const ends = [from, to] as const;

    return [
      {
        handle: "line",
        id,
        ends,
        from: [start[0], height, start[1]],
        to: [end[0], height, end[1]],
      },
    ];
  });

  const points = [...places].flatMap(([id, [x, z]]): OutlineHandle[] =>
    fresh(id) ? [{ handle: "point", id, at: [x, height, z] }] : [],
  );

  return [lines, points];
}

/** Edit shape's handles on `stood`: every edge, then every point. */
export function outlineHandles({ parts, all, whole }: Stood): OutlineHandle[] {
  const seen = new Set<Id>();

  const made = [...parts].map(([part, reading]) =>
    handlesAt(reading, eavesOf(reading, part), seen),
  );

  // A building's drawn lines are its shape too.
  if (whole) made.push(handlesAt(all, 0, seen));

  return [...made.flatMap(([lines = []]) => lines), ...made.flatMap(([, points = []]) => points)];
}
