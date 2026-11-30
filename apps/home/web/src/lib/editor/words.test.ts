/// <reference types="bun" />
// The editor words every refusal and warning of the engine, and its own reasons, in German and
// English (#908, #923).
import { expect, test } from "bun:test";
import type { Why } from "../../../../../../packages/builder/src/editor/menu.ts";
import { unkeptWords, worded } from "../../../../../../packages/builder/src/editor/words.ts";

/** `crates/scene`'s codes (ADR 31), and the editor's own. */
const WHYS: readonly Why[] = [
  "above_wall_top",
  "collapsing_face",
  "crossing_face",
  "door_off_ground",
  "drag_running",
  "device_placed",
  "duplicate_id",
  "fixed_face",
  "id_beyond_counter",
  "invalid_number",
  "malformed_document",
  "negative_overhang",
  "no_base_edge",
  "no_drag",
  "no_outline",
  "no_room",
  "nothing_to_redo",
  "nothing_to_undo",
  "off_face",
  "open_part",
  "other_operation",
  "overhang_shrunk",
  "overlapping_opening",
  "overlapping_balcony",
  "overlapping_part",
  "overlapping_roof_item",
  "past_wall_end",
  "touching_building",
  "unknown_field",
  "unknown_format_version",
  "unknown_id",
  "wrong_kind",
  "one_object",
  "roof_not_here",
  "no_device",
];

test("a refusal is worded in German, and in English when the app speaks it", () => {
  expect(worded("touching_building")).toBe("Das Gebäude würde ein anderes berühren.");
  expect(worded("touching_building", "en")).toBe("The building would touch another.");
});

test.each(["de", "en"] as const)("every code has a word of its own in %s", (locale) => {
  const words = WHYS.map((why) => worded(why, locale));

  expect(new Set(words).size).toBe(WHYS.length);
  expect(words.filter((word) => word.includes("_"))).toEqual([]);
});

test("a Save refused for its modules' place says how many and their roof faces", () => {
  const misplaced = [
    { face: 11, number: 1, modules: 2 },
    { face: 12, number: 2, modules: 1 },
  ];

  expect(unkeptWords({ problem: "layout.module-place" }, misplaced, () => "", "en")).toBe(
    "3 modules need a new place, on roof face 1, 2: move them onto free roof inside the setback, or delete them.",
  );
  expect(unkeptWords({ problem: "layout.document" }, undefined, (code) => code)).toBe(
    "layout.document",
  );
});
