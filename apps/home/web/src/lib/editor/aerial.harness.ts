// Shared by the aerial image's editor tests (ADR 33): a one-pixel picture lent as the image, a house
// to stand in the scene, and the editor opened over them.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import "../../app.css";
import type { ComponentProps } from "svelte";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { keepOpening } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-12-02T00:00:00Z", warnings: [] }),
};

/** A one-pixel picture: the aerial image's bytes do not matter to what is drawn around it. */
const PICTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==";

export const CREDIT = "© Hessische Verwaltung für Bodenmanagement und Geoinformation";

export const AERIAL = {
  url: PICTURE,
  corners: [
    [-50, -50],
    [50, -50],
    [50, 50],
    [-50, 50],
  ],
  credit: CREDIT,
} as const;

/** A house, so the scene has a building. */
export function house(): string {
  const engine = openEngine(wasm);

  const answer = engine.apply({
    op: "drawRectangle",
    corners: [
      [-2, 2],
      [2, -1],
    ],
    eaveHeight: 3,
  });

  if ("refused" in answer) throw new TypeError(answer.refused.code);

  const saved = engine.save();

  if (saved instanceof Object) throw new TypeError(saved.refused.code);

  return saved;
}

export async function opened(extra: Partial<ComponentProps<typeof Editor>>): Promise<void> {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    ...extra,
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
}

export const toggle = () => page.getByRole("button", { name: "Luftbild", exact: true });
