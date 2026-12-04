// fallow-ignore-file coverage-gaps -- drives the real core and a browser; the gate runs it as a step.
// The editor's one journey in Home's app (spec #908 *Testing*, #931): the core the gate built
// serves the SPA it embeds, on a data directory of its own; in Chromium the admin opens the
// builder, draws a rectangle and saves it, and a browser that kept nothing opens the builder on
// the house the core stored.

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

const root = new URL("..", import.meta.url).pathname;

/** The core binary the gate's `core-bin` step built, unless `SUNREYE_CORE` names another. */
const CORE = process.env["SUNREYE_CORE"] ?? join(root, "target/debug/sunreye");

const PASSWORD = "correct horse";

/** A port nothing listens on, as the system gives one out. */
function freePort(): number {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = probe;

  void probe.stop(true);

  if (port === undefined) throw new Error("no free port");

  return port;
}

/** Whether the core at `base` answers yet, asked every 100 ms for up to `attempts` tries. */
async function answering(base: string, attempts: number): Promise<boolean> {
  const up = await fetch(`${base}/api/v1/session`).then(
    () => true,
    () => false,
  );

  if (up || attempts <= 1) return up;

  await Bun.sleep(100);

  return answering(base, attempts - 1);
}

/** A browser that kept no draft and no view, signed in as the admin. */
async function signedIn(browser: Readonly<Browser>, base: string): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: "de-DE",
  });

  const login = await context.request.post(`${base}/api/v1/login`, {
    data: { password: PASSWORD },
  });

  if (!login.ok()) throw new Error(`sign-in answered ${String(login.status())}`);

  // Headless Chromium draws in software: the lowest 3D quality keeps a frame short.
  await context.addInitScript(() => {
    localStorage.setItem("sunreye.3d-quality", "low");
  });

  return context;
}

/** The builder, once its engine is loaded and its scene opened. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's context.
async function builder(context: BrowserContext, base: string): Promise<Page> {
  const page = await context.newPage();

  // Software WebGL beside the gate's other steps: a frame may take seconds.
  page.setDefaultTimeout(240_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${base}/#/builder`);
  await page.getByRole("toolbar", { name: "Werkzeuge" }).waitFor();

  return page;
}

/** The buildings of the layout the core has in force. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's context.
async function storedBuildings(context: BrowserContext, base: string): Promise<number> {
  const layout: unknown = await (await context.request.get(`${base}/api/v1/layout`)).json();

  const document: unknown =
    layout instanceof Object && "document" in layout ? JSON.parse(String(layout.document)) : {};

  const scene = document instanceof Object && "scene" in document ? document.scene : {};

  return scene instanceof Object && "buildings" in scene && Array.isArray(scene.buildings)
    ? scene.buildings.length
    : 0;
}

/** Draws a building on the empty scene and saves it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page.
async function drawAndSave(page: Page): Promise<void> {
  // An empty scene offers the templates: what a stored house must not.
  await page.getByRole("region", { name: "Womit beginnen?" }).waitFor();

  const canvas = page.getByLabel("Gebäude-Editor");
  const box = await canvas.boundingBox();

  if (box === null) throw new Error("the editor has no canvas");

  // Over the canvas, off the shell's rail, which opens under a mouse resting at the page's edge;
  // then Gebäude zeichnen by its key: a wall in two clicks, its depth in a third.
  await canvas.hover({ position: { x: box.width * 0.5, y: box.height * 0.5 } });
  await page.keyboard.press("b");
  await page.getByRole("radio", { name: "Gebäude zeichnen", exact: true, checked: true }).waitFor();
  await canvas.click({ position: { x: box.width * 0.4, y: box.height * 0.6 } });
  await canvas.click({ position: { x: box.width * 0.6, y: box.height * 0.6 } });
  await canvas.click({ position: { x: box.width * 0.6, y: box.height * 0.75 } });
  await page.getByRole("status", { name: "Ungespeicherte Änderungen" }).waitFor();
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  // What the core kept is said in Save's popover.
  await page.getByRole("button", { name: "Speichern: Optionen" }).click();
  await page.getByText(/^Gespeichert, gilt ab /u).waitFor();
}

/** A reload of a saved builder URL goes to sign-in after the core loses its sessions. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page.
async function signedOutOnReload(page: Page, base: string): Promise<void> {
  const session = await page.request.get(`${base}/api/v1/session`);

  if (session.status() !== 401) throw new Error("the reboot did not end the session");

  await page.reload();

  const signIn = page.getByRole("button", { name: "Anmelden" });
  const tools = page.getByRole("toolbar", { name: "Werkzeuge" });

  await signIn.or(tools).first().waitFor();

  if (!(await signIn.isVisible()) || new URL(page.url()).hash !== "#/")
    throw new Error(`reload with an expired session stayed on ${new URL(page.url()).hash}`);
}

/** The journey against the core at `base`; throws at the first step that does not hold. */
async function journey(base: string, reboot: () => Promise<void>): Promise<void> {
  const setup = await fetch(`${base}/api/v1/setup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: PASSWORD }),
  });

  if (!setup.ok) throw new Error(`setup answered ${String(setup.status)}`);

  const browser = await chromium.launch();

  try {
    const first = await signedIn(browser, base);

    await drawAndSave(await builder(first, base));

    if ((await storedBuildings(first, base)) !== 1)
      throw new Error("the core did not store the rectangle's building");

    await first.close();

    // Another browser: no draft mirrored and no view kept, so what shows is what the core stored.
    const again = await builder(await signedIn(browser, base), base);

    if ((await again.getByRole("region", { name: "Womit beginnen?" }).count()) > 0)
      throw new Error("the builder opened on an empty scene: the stored house is not shown");

    if ((await again.getByRole("status", { name: "Ungespeicherte Änderungen" }).count()) > 0)
      throw new Error("the builder opened with unsaved changes");

    await reboot();
    await signedOutOnReload(again, base);
  } finally {
    await browser.close();
  }
}

if (import.meta.main) {
  const dataDir = await mkdtemp(join(tmpdir(), "sunreye-journey-"));
  const address = `127.0.0.1:${String(freePort())}`;
  const base = `http://${address}`;

  const boot = () =>
    Bun.spawn([CORE, "--data-dir", dataDir, "--listen", address], {
      stdio: ["ignore", "ignore", "inherit"],
    });

  let core = boot();

  const reboot = async (): Promise<void> => {
    core.kill();
    await core.exited;
    core = boot();

    if (!(await answering(base, 600))) throw new Error("the core did not restart");
  };

  try {
    if (!(await answering(base, 600))) throw new Error("the core did not start");

    await journey(base, reboot);
  } finally {
    core.kill();
    await core.exited;
    await rm(dataDir, { recursive: true, force: true });
  }
}
