// The package as npm would ship it (ADR 25): a consumer with no build step opens a geometry engine
// in the installed artifact.

import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const here = new URL(".", import.meta.url).pathname;

let out = "";

/** Packs the package in `dir` and installs the tarball where a consumer's resolver finds it. */
async function install(dir: string, name: string): Promise<void> {
  const pack = Bun.spawnSync(["bun", "pm", "pack", "--quiet", "--destination", out], { cwd: dir });

  if (pack.exitCode !== 0) throw new Error(pack.stderr.toString());

  const tarball = join(out, pack.stdout.toString().trim().split("/").pop() ?? "");
  const installed = join(out, "node_modules", "@sunreye", name);

  await mkdir(installed, { recursive: true });
  Bun.spawnSync(["tar", "-xzf", tarball, "-C", installed, "--strip-components=1"]);
}

beforeAll(async () => {
  out = await mkdtemp(join(tmpdir(), "sunreye-pv-wasm-"));
  await Promise.all([install(here, "pv-wasm"), install(join(here, "../scene"), "scene")]);
  await Bun.write(join(out, "package.json"), JSON.stringify({ type: "module" }));
});

afterAll(async () => {
  await rm(out, { recursive: true, force: true });
});

test("the package ships the artifact alone", async () => {
  const files = await readdir(join(out, "node_modules", "@sunreye", "pv-wasm"), {
    recursive: true,
  });

  expect(files.toSorted()).toEqual(["dist", "dist/pv.wasm", "package.json"]);
});

/** What a consumer's module prints when Bun runs it from beside the installed package. */
async function run(consumer: string): Promise<string> {
  await Bun.write(join(out, "consumer.js"), consumer);

  const ran = Bun.spawnSync(["bun", "consumer.js"], {
    cwd: out,
    env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
  });

  return ran.stdout.toString() + ran.stderr.toString();
}

test("a consumer opens a geometry engine in the installed artifact", async () => {
  const printed = await run(`
import { openEngine } from "@sunreye/scene";

const wasm = new URL(import.meta.resolve("@sunreye/pv-wasm/pv.wasm"));
const { instance } = await WebAssembly.instantiate(await Bun.file(wasm).bytes());
const engine = openEngine(instance.exports);

engine.apply({ op: "drawRectangle", corners: [[0, 0], [4, -3]], eaveHeight: 3 });
console.log(JSON.parse(engine.save()).scene.buildings.length);
`);

  expect(printed.trim()).toBe("1");
});
