import { expect, test } from "vitest";
import { render } from "vitest-browser-svelte";
import "../../app.css";
import { connect, type Transport } from "../api/core.ts";
import AboutSettings from "./AboutSettings.svelte";

const CREDIT =
  "Geobasisdaten © Hessische Verwaltung für Bodenmanagement und Geoinformation (HVBG), DOP20";

/** The credit line as a text of the page: the licence's link follows it in the same paragraph. */
const CREDIT_LINE = /Geobasisdaten © Hessische Verwaltung/u;

/** Whose data the region outline is, as the core's region list says. */
const OUTLINES = [
  {
    region: "Hessen",
    credit: "© GeoBasis-DE / BKG (2025), vereinfacht",
    licence: "Datenlizenz Deutschland – Namensnennung – Version 2.0",
    licenceUrl: "https://www.govdata.de/dl-de/by-2-0",
  },
];

/** A core that holds a loaded site (its frame), or none (the frame is refused `site.none`). */
function core(loaded: boolean): Transport {
  return {
    base: "http://core.test/",
    fetch: (request) =>
      Promise.resolve(
        request.url.endsWith("/api/v1/site/outlines")
          ? Response.json(OUTLINES)
          : loaded
            ? Response.json({
                width: 2500,
                height: 2500,
                corners: [
                  [0, 0],
                  [1, 0],
                  [1, 1],
                  [0, 1],
                ],
                credit: CREDIT,
                licence: "Datenlizenz Deutschland – Zero – Version 2.0",
                licenceUrl: "https://www.govdata.de/dl-de/zero-2-0",
              })
            : Response.json(
                { status: 404, code: "site.none" },
                { status: 404, headers: { "content-type": "application/problem+json" } },
              ),
      ),
  };
}

test("About credits the default car under CC BY: title, author, source, licence and changes", async () => {
  const screen = await render(AboutSettings, { core: connect(core(false)) });

  const links = [
    [
      "2024 Tesla Model 3 + Interior",
      "https://sketchfab.com/3d-models/61ddcbdbd3854c239e0c95bf60b00022",
    ],
    ["tonielpro520", "https://sketchfab.com/tonielpro520"],
  ] as const;

  await Promise.all(
    links.map(([name, href]) =>
      expect.element(screen.getByRole("link", { name })).toHaveAttribute("href", href),
    ),
  );
  await expect.element(screen.getByText(/ohne Innenraum, Embleme und Texturen/u)).toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "CC BY 4.0" }).first())
    .toHaveAttribute("href", "https://creativecommons.org/licenses/by/4.0/");
});

test("About also credits the spot prices, as shown beside them", async () => {
  const screen = await render(AboutSettings, { core: connect(core(false)) });

  await expect.element(screen.getByText("Börsenstrompreis")).toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "energy-charts.info" }))
    .toHaveAttribute("href", "https://energy-charts.info");
  await expect
    .element(screen.getByRole("link", { name: "Bundesnetzagentur | SMARD.de" }))
    .toHaveAttribute("href", "https://www.smard.de");
  expect(screen.getByRole("link", { name: "CC BY 4.0" }).elements()).toHaveLength(2);
});

test("About lists the credit and licence of the site data loaded", async () => {
  const screen = await render(AboutSettings, { core: connect(core(true)) });

  await expect.element(screen.getByText("Öffentliche Umgebungsdaten")).toBeVisible();
  await expect.element(screen.getByText(CREDIT_LINE)).toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "Datenlizenz Deutschland – Zero – Version 2.0" }))
    .toHaveAttribute("href", "https://www.govdata.de/dl-de/zero-2-0");
});

test("About lists no site data while none is loaded", async () => {
  const screen = await render(AboutSettings, { core: connect(core(false)) });

  await expect.element(screen.getByText("Börsenstrompreis")).toBeVisible();
  expect(screen.getByText("Öffentliche Umgebungsdaten").query()).toBeNull();
  expect(screen.getByText(CREDIT_LINE).query()).toBeNull();
});

test("About credits the region outline Home ships, loaded site or not", async () => {
  const screen = await render(AboutSettings, { core: connect(core(false)) });

  await expect.element(screen.getByText("Umriss der Region")).toBeVisible();
  await expect
    .element(screen.getByText(/© GeoBasis-DE \/ BKG \(2025\), vereinfacht/u))
    .toBeVisible();
  await expect
    .element(
      screen.getByRole("link", { name: "Datenlizenz Deutschland – Namensnennung – Version 2.0" }),
    )
    .toHaveAttribute("href", "https://www.govdata.de/dl-de/by-2-0");
});
