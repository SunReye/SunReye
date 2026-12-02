/// <reference types="bun" />
// fallow-ignore-file coverage-gaps -- a profile, read by a person; run by hand with `bun run bench:workers`.
// The year's run over Web Workers in a real browser (ADR 37, #999), outside the gate: the page's
// results pool on the profile's plant in this host's Chromium, at 1, 2, 4, 8 and 12 Workers. It
// builds the release WASM and the native half's runs, serves the page and reports each row's
// median and longest time and the Workers' WASM memory with the page's engine's. It judges
// none. `bun run bench:workers 4,12 "input 1"` takes counts, then words a row's name holds.
import { chromium } from "playwright";

const root = new URL("../", import.meta.url).pathname;
const out = `${root}target/bench/browser/`;
const [counts = "1,2,4,8,12", ...words] = process.argv.slice(2);

function sh(command: readonly string[]): void {
  const { exitCode } = Bun.spawnSync([...command], {
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
  });

  if (exitCode !== 0) throw new Error(`${command.join(" ")} failed`);
}

// The native half writes the runs; its cheapest row is enough.
sh(["cargo", "bench", "--locked", "-p", "sunreye-scene", "--bench", "year", "--", "plan: compile"]);

sh(["bun", "run", "--cwd", "packages/pv-wasm", "wasm"]);

const built = await Bun.build({
  entrypoints: [`${root}scripts/bench-workers/page.ts`, `${root}scripts/bench-workers/worker.ts`],
  outdir: out,
  target: "browser",
  format: "esm",
  minify: true,
});

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a build log, only read.
if (!built.success) throw new Error(built.logs.map(({ message }) => message).join("\n"));

const files = new Map([
  ["/pv.wasm", `${root}packages/pv-wasm/dist/pv.wasm`],
  ["/plant.json", `${root}crates/scene/benches/year/plant.json`],
  ["/page.js", `${out}page.js`],
  ["/worker.js", `${out}worker.js`],
]);

for (const name of ["year-clear", "year-cabled", "year-soiled", "shed", "plant-limited"])
  files.set(`/${name}.json`, `${root}target/bench/${name}.json`);

const server = Bun.serve({
  port: 0,
  fetch: ({ url }) => {
    const { pathname } = new URL(url);

    if (pathname === "/")
      return new Response('<!doctype html><script type="module" src="page.js"></script>', {
        headers: { "content-type": "text/html" },
      });

    const path = files.get(pathname);

    return path === undefined ? new Response(null, { status: 404 }) : new Response(Bun.file(path));
  },
});

const browser = await chromium.launch();

try {
  const page = await browser.newPage();
  const query = new URLSearchParams([["workers", counts], ...words.map((word) => ["row", word])]);

  await page.goto(`http://localhost:${String(server.port)}/?${query.toString()}`);
  await page.waitForFunction(
    () => window.measured !== undefined || window.failed !== undefined,
    undefined,
    { timeout: 0 },
  );

  const failed = await page.evaluate(() => window.failed);

  if (failed !== undefined) throw new Error(failed);

  const measured = (await page.evaluate(() => window.measured)) ?? [];
  const cores = await page.evaluate(() => navigator.hardwareConcurrency);

  console.log(`\nThe year's run over Web Workers in Chromium, ${String(cores)} cores: in ms.`);
  console.log(
    `${"".padEnd(44)}${"workers".padStart(8)}${"median".padStart(10)}${"worst".padStart(10)}${"MiB".padStart(8)}`,
  );

  for (const { workers, name, times, memory } of measured) {
    const sorted = times.toSorted((a, b) => a - b);
    const [median, worst] = [sorted[Math.floor(sorted.length / 2)] ?? 0, sorted.at(-1) ?? 0];

    console.log(
      `${name.padEnd(44)}${String(workers).padStart(8)}${median.toFixed(0).padStart(10)}${worst.toFixed(0).padStart(10)}${(memory / 2 ** 20).toFixed(0).padStart(8)}`,
    );
  }
} finally {
  await browser.close();
  await server.stop();
}
