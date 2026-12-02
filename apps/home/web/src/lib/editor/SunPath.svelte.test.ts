// A picked module's or roof face's sun path in Ertrag's inspector (ADR 37 *Sun path*, #1002): the
// paths on the 21st of each month, the horizon and the scene's silhouette apart, and under the
// pointer the month, the local time and whether the sun is free. The sun and the silhouette are
// the engine's; nothing here judges a pixel but where a sample stands.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine and its typed arrays. */
import "../../app.css";
import { expect, test } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fetchWasm } from "@sunreye/builder/editor";
import type { Neighbour } from "@sunreye/scene";
import EditorSunPath from "../../../../../../packages/builder/src/editor/EditorSunPath.svelte";
import {
  CHART,
  frameOf,
  xOf,
  yOf,
} from "../../../../../../packages/builder/src/editor/sun-chart.ts";
import { sunContext } from "../../../../../../packages/builder/src/editor/sun-lend.ts";
import { SunPaths } from "../../../../../../packages/builder/src/editor/sun-path.ts";
import { houseOn } from "../results/house.harness.ts";

const wasm = await fetchWasm();

const BERLIN = { latitude: 52.52, longitude: 13.38 };

/** 12:00 in Berlin on 2026-06-21, summer time. */
const MIDSUMMER = Date.UTC(2026, 5, 21, 10);

/** A wall 9 m tall along z 11, 4.5 m south of the house's modules. */
const WALL: Neighbour = {
  id: "DEHE0001",
  faces: [
    [
      [0, 0, 11],
      [10, 0, 11],
      [10, 9, 11],
      [0, 9, 11],
    ],
  ],
  shown: "shown",
};

function sunOf(walled: boolean, located = true) {
  const engine = houseOn(wasm);

  if (walled) engine.surround([WALL]);

  return new SunPaths(engine, {
    ...(located && { place: BERLIN }),
    zone: "Europe/Berlin",
    now: () => MIDSUMMER,
  });
}

const hill = Array.from({ length: 360 }, (_, degree): [number, number] => [degree - 180, 30]);

const chart = () => page.getByRole("application", { name: /Sonnenbahn/u });
const reading = () => page.getByTestId("sun-reading");

/** Moves the pointer onto the sample of `month` at `minutes`. */
async function pointAt(sun: SunPaths, month: number, minutes: number) {
  const sample = sun.paths?.months[month]?.points.find((point) => point.minutes === minutes);
  const frame = frameOf(sun.paths);
  const box = chart().element().getBoundingClientRect();

  if (sample === undefined) throw new Error("no such sample");

  await cdp().send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: box.left + (xOf(frame, sample.azimuth) / CHART.width) * box.width,
    y: box.top + (yOf(frame, sample.elevation) / CHART.height) * box.height,
  });
}

test("a picked module's sun path reads the sun's sample under the pointer: free, behind the scene, under the horizon", async () => {
  const sun = sunOf(true);

  const screen = await render(EditorSunPath, {
    props: { id: 15, kind: "module" },
    context: sunContext({ sun, horizon: undefined }),
  });

  await expect.element(page.getByText("Sonnenbahn", { exact: true })).toBeVisible();
  await expect.element(page.getByText("vom Modul aus gesehen")).toBeVisible();

  await expect.poll(() => reading().element().textContent).toContain("Zeiger auf eine Bahn");

  // High in June the sun clears the wall; low in December it stands behind it.
  await pointAt(sun, 5, 780);
  await expect
    .poll(() => reading().element().textContent)
    .toMatch(/Jun\.? · 13:00 Uhr: Sonne frei/u);
  await pointAt(sun, 11, 720);
  await expect
    .poll(() => reading().element().textContent)
    .toMatch(/Dez\.? · 12:00 Uhr: hinter der Szene/u);

  // Off the chart it reads nothing again.
  const box = chart().element().getBoundingClientRect();

  await cdp().send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: box.left - 5,
    y: box.top - 5,
  });
  await expect.poll(() => reading().element().textContent).toContain("Zeiger auf eine Bahn");
  await screen.unmount();

  // The same sun under a horizon of 30° is under it before the wall could take it.
  const hilly = await render(EditorSunPath, {
    props: { id: 15, kind: "module" },
    context: sunContext({ sun, horizon: hill }),
  });

  await pointAt(sun, 11, 720);
  await expect
    .poll(() => reading().element().textContent)
    .toMatch(/Dez\.? · 12:00 Uhr: unter dem Horizont/u);
  await hilly.unmount();
});

test("the horizon and the scene's silhouette are drawn apart, and only where there is one", async () => {
  const bare = await render(EditorSunPath, {
    props: { id: 15, kind: "module" },
    context: sunContext({ sun: sunOf(false), horizon: undefined }),
  });

  await expect.element(chart()).toBeVisible();
  expect(chart().element().querySelectorAll("rect[fill^='url(#hatch']")).toHaveLength(0);
  expect(chart().element().querySelectorAll("path.fill-muted-foreground\\/30")).toHaveLength(0);
  await bare.unmount();

  await render(EditorSunPath, {
    props: { id: 15, kind: "module" },
    context: sunContext({ sun: sunOf(true), horizon: hill }),
  });

  await expect.element(chart()).toBeVisible();
  expect(chart().element().querySelectorAll("rect[fill^='url(#hatch']").length).toBeGreaterThan(0);
  expect(chart().element().querySelectorAll("path.fill-muted-foreground\\/30")).toHaveLength(1);
});

test("a picked roof face's sun path is seen from its centre", async () => {
  const sun = sunOf(true);

  await render(EditorSunPath, {
    props: { id: 11, kind: "face" },
    context: sunContext({ sun, horizon: undefined }),
  });

  await expect.element(page.getByText("von der Mitte der Dachfläche aus gesehen")).toBeVisible();
  await pointAt(sun, 11, 720);
  await expect.poll(() => reading().element().textContent).toContain("hinter der Szene");
});

test("without a place, as for a viewer, there is no sun path", async () => {
  await render(EditorSunPath, {
    props: { id: 15, kind: "module" },
    context: sunContext({ sun: sunOf(false, false), horizon: undefined }),
  });

  await expect.element(page.getByText("Sonnenbahn", { exact: true })).not.toBeInTheDocument();
});

test("it fits a phone's width with no horizontal scroll", async () => {
  const host = document.createElement("div");

  host.style.width = "320px";
  document.body.append(host);

  const screen = await render(EditorSunPath, {
    target: host,
    props: { id: 15, kind: "module" },
    context: sunContext({ sun: sunOf(true), horizon: hill }),
  });

  await expect.element(chart()).toBeVisible();
  expect(chart().element().getBoundingClientRect().width).toBeLessThanOrEqual(320);
  expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth);
  await screen.unmount();
  host.remove();
});

test("keys read along the paths: Right along one, Up to the next higher, Home to its start", async () => {
  await render(EditorSunPath, {
    props: { id: 15, kind: "module" },
    context: sunContext({ sun: sunOf(true), horizon: undefined }),
  });

  chart().element().focus();
  // From none, the highest sun of the year: the June path at its peak.
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(() => reading().element().textContent).toMatch(/Jun\.? · \d+:\d\d Uhr/u);

  const first = reading().element().textContent;

  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(() => reading().element().textContent).not.toBe(first);
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(() => reading().element().textContent).toMatch(/Mai|Jul/u);
  await userEvent.keyboard("{Home}");
  await expect
    .poll(() => reading().element().textContent)
    .toMatch(/Uhr: von hinten|Uhr: Sonne frei/u);
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => reading().element().textContent).toContain("Zeiger auf eine Bahn");
});
