// The aerial image under the editor (ADR 33): the host lends it, the toggle in the views puts it
// away or back, its credit shows while it does, and "My house is here" places the exact position
// on the image while no building stands.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import "../../app.css";
import type { ComponentProps } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { keepOpening, onCanvas, onDesktop, played, overlap } from "./canvas.harness.ts";
import { press } from "./pointer.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

onDesktop();

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-12-02T00:00:00Z", warnings: [] }),
};

/** A one-pixel picture: the aerial image's bytes do not matter to what is drawn around it. */
const PICTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==";

const CREDIT = "© Hessische Verwaltung für Bodenmanagement und Geoinformation";

const AERIAL = {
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
function house(): string {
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

async function opened(extra: Partial<ComponentProps<typeof Editor>>): Promise<void> {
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

const toggle = () => page.getByRole("button", { name: "Luftbild", exact: true });

test("over an empty scene the image shows with its credit, and the toggle puts it away", async () => {
  await opened({ aerial: AERIAL });

  await expect.element(toggle()).toHaveAttribute("aria-pressed", "true");
  await expect.element(page.getByText(CREDIT)).toBeVisible();

  await userEvent.click(toggle());

  await expect.element(toggle()).toHaveAttribute("aria-pressed", "false");
  expect(page.getByText(CREDIT).query()).toBeNull();
});

test("over a scene with a building the image starts put away, and the toggle brings it", async () => {
  await opened({ aerial: AERIAL, document: house() });

  await expect.element(toggle()).toHaveAttribute("aria-pressed", "false");
  expect(page.getByText(CREDIT).query()).toBeNull();

  await userEvent.click(toggle());

  await expect.element(page.getByText(CREDIT)).toBeVisible();
});

/** A building drawn in Rectangle with real pointers over an empty scene. */
async function drawn(): Promise<void> {
  await userEvent.keyboard("b");
  await press("mouse", [onCanvas(0.4, 0.4)]);
  await press("mouse", [onCanvas(0.55, 0.55)]);
  played();
}

test("the image puts itself away once, when the first building appears, and the person's toggle wins after", async () => {
  await opened({ aerial: AERIAL });

  await expect.element(toggle()).toHaveAttribute("aria-pressed", "true");

  await drawn();

  await expect.element(toggle()).toHaveAttribute("aria-pressed", "false");

  await userEvent.click(toggle());
  await expect.element(toggle()).toHaveAttribute("aria-pressed", "true");

  // A second building does not put it away again.
  await userEvent.keyboard("{Escape}");
  await userEvent.keyboard("b");
  await press("mouse", [onCanvas(0.2, 0.7)]);
  await press("mouse", [onCanvas(0.3, 0.8)]);
  played();

  await expect.element(toggle()).toHaveAttribute("aria-pressed", "true");
});

test("with no image lent there is no toggle and no credit", async () => {
  await opened({});

  expect(toggle().query()).toBeNull();
  expect(page.getByText(CREDIT).query()).toBeNull();
});

test("My house is here is offered while no building stands, and a click on the image tells the place", async () => {
  const here = vi.fn<(at: { x: number; z: number }) => void>();

  await opened({ aerial: AERIAL, onhere: here });

  await page.getByRole("button", { name: "Hier steht mein Haus" }).click();
  await expect.element(page.getByText("Klicke dein Haus im Luftbild an")).toBeVisible();

  const [x, y] = onCanvas(0.5, 0.6);

  await userEvent.click(page.getByLabelText("Gebäude-Editor"), {
    position: { x: x - onCanvas(0, 0)[0], y: y - onCanvas(0, 0)[1] },
  });

  expect(here).toHaveBeenCalledTimes(1);

  const at = here.mock.calls[0]?.[0] ?? { x: NaN, z: NaN };

  // The opening camera looks at the origin: the middle of the canvas is near it.
  expect(Math.abs(at.x)).toBeLessThan(30);
  expect(Math.abs(at.z)).toBeLessThan(30);
});

test("the toggle stands in the view bar; the credit and My house is here stand in the bottom zones, clear of it and of each other", async () => {
  await opened({ aerial: AERIAL, onhere: vi.fn() });
  // Move asks for an object: the status line says so.
  await userEvent.click(page.getByRole("button", { name: "Verschieben" }));
  await page.getByRole("button", { name: "Hier steht mein Haus" }).click();

  const bar = page.getByRole("group", { name: "Ansicht" });

  await expect.element(bar.getByRole("button", { name: "Luftbild", exact: true })).toBeVisible();

  const shown = [
    bar.element(),
    page.getByRole("group", { name: "Status" }).element(),
    page.getByText(CREDIT).element(),
    page.getByText("Klicke dein Haus im Luftbild an").element(),
    page.getByRole("button", { name: "Abbrechen" }).element(),
  ];

  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();

  for (const [at, one] of shown.entries()) {
    // In the bottom zones: the lower half of the canvas.
    expect(one.getBoundingClientRect().top).toBeGreaterThan(canvas.top + canvas.height / 2);

    for (const other of shown.slice(at + 1)) expect(overlap(one, other)).toBe(false);
  }
});

test("My house is here is not offered with a building, nor without the host's say", async () => {
  await opened({ aerial: AERIAL, onhere: vi.fn(), document: house() });
  await userEvent.click(toggle());

  expect(page.getByRole("button", { name: "Hier steht mein Haus" }).query()).toBeNull();
});

test("without the host's say My house is here is not offered over an empty scene either", async () => {
  await opened({ aerial: AERIAL });

  expect(page.getByRole("button", { name: "Hier steht mein Haus" }).query()).toBeNull();
});
