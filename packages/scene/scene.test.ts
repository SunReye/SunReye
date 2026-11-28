// The package as npm would ship it (ADR 25), imported and type-checked by a consumer with no build
// step.

import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const here = new URL(".", import.meta.url).pathname;
const tsrs = join(here, "../../node_modules/.bin/tsrs");

let out = "";

/** Packs the package and installs the tarball where a consumer's resolver finds it. */
async function publish(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "sunreye-scene-"));
  const pack = Bun.spawnSync(["bun", "pm", "pack", "--quiet", "--destination", dir], { cwd: here });

  if (pack.exitCode !== 0) throw new Error(pack.stderr.toString());

  const tarball = join(dir, pack.stdout.toString().trim().split("/").pop() ?? "");
  const installed = join(dir, "node_modules", "@sunreye", "scene");

  await mkdir(installed, { recursive: true });
  Bun.spawnSync(["tar", "-xzf", tarball, "-C", installed, "--strip-components=1"]);
  await Bun.write(
    join(dir, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: { strict: true, noEmit: true, module: "nodenext", types: [] },
      include: ["consumer.ts"],
    }),
  );

  return dir;
}

beforeAll(async () => {
  out = await publish();
});

afterAll(async () => {
  await rm(out, { recursive: true, force: true });
});

let checkIndex = 0;

type Checked = Readonly<{ code: number; said: string }>;

/** A module that type-checks: exit 0, nothing said; a killed checker says nothing too. */
const CHECKS: Checked = { code: 0, said: "" };

/** The type checker's exit code and what it says of a consumer's module. */
async function check(consumer: string): Promise<Checked> {
  const id = ++checkIndex;
  const file = `consumer-${String(id)}.ts`;
  const config = `tsconfig-${String(id)}.json`;

  await Promise.all([
    Bun.write(join(out, file), consumer),
    Bun.write(
      join(out, config),
      JSON.stringify({
        compilerOptions: { strict: true, noEmit: true, module: "nodenext", types: [] },
        include: [file],
      }),
    ),
  ]);

  const proc = Bun.spawn([tsrs, "-p", config], { cwd: out, stdout: "pipe", stderr: "pipe" });

  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  return { code, said: stdout + stderr };
}

test("a consumer types a module type with its datasheet", async () => {
  const sheet = `
import type { ModuleType } from "@sunreye/scene";

export const moduleType: Pick<ModuleType, "id" | "width" | "height"> = { id: 1, width: 1.1, height: 1.7 };
`;

  expect(await check(sheet)).toEqual(CHECKS);
});

test("a consumer opens the geometry engine with the shipped wrapper, typed", async () => {
  const consumer = `
import { openEngine, type Engine, type Operation } from "@sunreye/scene";

export const house: Operation = { op: "drawRectangle", corners: [[0, 0], [4, -3]], eaveHeight: 3 };

export const open = (exports: WebAssembly.Exports): Engine => openEngine(exports);
`;

  const module: unknown = await import(Bun.resolveSync("@sunreye/scene", out));

  expect(await check(consumer)).toEqual({ ...CHECKS });
  expect(Object.prototype.hasOwnProperty.call(module, "openEngine")).toBe(true);
});
