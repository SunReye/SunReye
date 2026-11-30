// The component tests (ADR 13): all non-scene files run in one Vitest process against one shared
// software Chromium server, while only the 3D scene files shard across separate serial-browser
// processes so WebGL never starves one renderer. `COMPONENT_SHARDS` overrides the scene shard
// count (default 2 on GPU, up to 6 on software); `--record-timings` updates
// `apps/home/web/component-timings.json`; `--cache` skips files unchanged since their last green.

import { availableParallelism } from "node:os";
import { join } from "node:path";
import { Glob } from "bun";
import { chromium } from "playwright";
import { planComponents } from "./component-cache.ts";
import { readEnv } from "./gate-cache.ts";
import { launchOptions, renderer, type Renderer } from "../apps/home/web/gpu.ts";
import { SCENE } from "../apps/home/web/scene-tests.ts";

export interface Timed {
  readonly file: string;
  readonly ms: number;
  readonly scene: boolean;
}

export type Timings = Readonly<Record<string, number>>;

export interface RunPlan {
  readonly dom: readonly string[];
  readonly scene: readonly (readonly string[])[];
}

function lightest(loads: readonly number[]): number {
  let to = 0;

  for (const [i, load] of loads.entries()) if (load < (loads[to] ?? 0)) to = i;

  return to;
}

/** Splits `files` into one DOM run (longest first) and up to `n` scene shards balanced by time. */
export function deal(files: readonly Timed[], n: number): RunPlan {
  const dom = files
    .filter((t) => !t.scene)
    .toSorted((a, b) => b.ms - a.ms)
    .map(({ file }) => file);

  const buckets = Array.from({ length: n }, (): string[] => []);
  const loads = Array.from({ length: n }, () => 0);

  for (const { file, ms } of files.filter((t) => t.scene).toSorted((a, b) => b.ms - a.ms)) {
    const to = lightest(loads);

    buckets[to]?.push(file);
    loads[to] = (loads[to] ?? 0) + ms;
  }

  return { dom, scene: buckets.filter((shard: readonly string[]) => shard.length > 0) };
}

export interface Picked {
  readonly files: string[];
  readonly options: string[];
  readonly record: boolean;
  readonly cache: boolean;
}

/** Leading arguments filter files; options follow and are forwarded to each vitest. */
export function picked(files: readonly string[], args: readonly string[]): Picked {
  const first = args.findIndex((arg) => arg.startsWith("-"));
  const filters = args.slice(0, first === -1 ? args.length : first);
  const rawOptions = args.slice(filters.length);

  return {
    files: files.filter(
      (file) => filters.length === 0 || filters.some((filter) => file.includes(filter)),
    ),
    options: rawOptions.filter((arg) => arg !== "--record-timings" && arg !== "--cache"),
    record: rawOptions.includes("--record-timings"),
    cache: rawOptions.includes("--cache"),
  };
}

/** Merges committed baseline timings with fresher local vitest cache timings. */
export function mergeTimes(recorded: Timings, cached: Timings) {
  return { ...recorded, ...cached };
}

const TIMINGS_FILE = "component-timings.json";

async function readRecordedTimes(web: string): Promise<Record<string, number>> {
  const file = Bun.file(`${web}/${TIMINGS_FILE}`);

  if (!(await file.exists())) return {};

  const text = await file.text();
  const times: Record<string, number> = {};

  for (const [, name = "", ms = "0"] of text.matchAll(/"([^"]+\.svelte\.test\.ts)":\s*([\d.]+)/gu))
    times[name] = Number(ms);

  return times;
}

async function writeRecordedTimes(
  web: string,
  times: Timings,
  existing: readonly string[],
): Promise<void> {
  const present = new Set(existing);
  const sorted: Record<string, number> = {};

  for (const key of Object.keys(times)
    .filter((file) => present.has(file))
    .toSorted((a, b) => a.localeCompare(b))) {
    const ms = times[key];

    if (ms !== undefined) sorted[key] = Math.round(ms);
  }

  await Bun.write(`${web}/${TIMINGS_FILE}`, `${JSON.stringify(sorted, null, 2)}\n`);
}

/** Each file's time on its last run, in ms, read off vitest's results cache. */
async function lastTimes(web: string): Promise<Record<string, number>> {
  const times: Record<string, number> = {};

  for (const path of new Glob("node_modules/.vite/vitest/*/results.json").scanSync(web)) {
    // oxlint-disable-next-line no-await-in-loop -- one cache, rarely more.
    const cache = await Bun.file(`${web}/${path}`).text();

    for (const [, file = "", ms = "0"] of cache.matchAll(
      /"([^"]+\.svelte\.test\.ts)":\{[^}]*"duration":([\d.]+)/gu,
    ))
      times[file] = Math.max(times[file] ?? 0, Number(ms));
  }

  return times;
}

/** Scene shard count: `COMPONENT_SHARDS`, else 2 on GPU or cores/3 capped at 6 on software. */
export function shardCount(
  raw: string | undefined,
  cores: number,
  gl: Renderer = "software",
): number {
  if (raw === undefined) return gl === "gpu" ? 2 : Math.min(6, Math.max(1, Math.floor(cores / 3)));

  const n = Number(raw);

  if (raw.trim() === "" || !Number.isInteger(n) || n < 1)
    throw new RangeError(`COMPONENT_SHARDS must be a whole number of at least 1, not "${raw}"`);

  return n;
}

/** Concurrent pages for the DOM vitest: `VITEST_MAX_WORKERS`, else room beside scene shards. */
export function domWorkers(raw: string | undefined, cores: number, sceneShards: number): number {
  if (raw !== undefined && raw !== "") return Number(raw);

  return Math.min(8, Math.max(2, cores - sceneShards * 2));
}

const root = join(import.meta.dirname, "..");
const inRepo = (file: string) => `apps/home/web/${file}`;
const UNTIMED_MS = { scene: 10_000, dom: 2000 };

interface VitestJob {
  readonly files: readonly string[];
  readonly maxWorkers: number;
  readonly gl: Renderer;
}

/** Full Chrome's SingletonSocket fails Linux's 108-byte sun_path limit under long TMPDIRs. */
function launchEnv(gl: Renderer): Record<string, string> | undefined {
  if (gl !== "gpu" || (process.env["TMPDIR"] ?? "").length <= 40) return undefined;

  const env: Record<string, string> = {};

  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;

  env["TMPDIR"] = "/tmp";

  return env;
}

async function runVitest(
  web: string,
  job: Readonly<VitestJob>,
  options: readonly string[],
): Promise<number> {
  const env = launchEnv(job.gl);

  const launch =
    job.gl === "gpu"
      ? { ...launchOptions("gpu"), headless: true, ...(env !== undefined && { env }) }
      : {};

  const server = await chromium.launchServer(launch);

  try {
    const vitest = Bun.spawn(["vitest", "run", ...job.files, ...options], {
      cwd: web,
      env: {
        ...process.env,
        PATH: `${web}/node_modules/.bin:${process.env["PATH"] ?? ""}`,
        COMPONENT_WS_ENDPOINT: server.wsEndpoint(),
        VITEST_MAX_WORKERS: String(job.maxWorkers),
      },
      stdio: ["ignore", "inherit", "inherit"],
    });

    return await vitest.exited;
  } finally {
    await server.close();
  }
}

function buildJobs(plan: Readonly<RunPlan>, cores: number, gl: Renderer): VitestJob[] {
  const jobs: VitestJob[] = [];

  if (plan.dom.length > 0) {
    jobs.push({
      files: plan.dom,
      maxWorkers: domWorkers(process.env["VITEST_MAX_WORKERS"], cores, plan.scene.length),
      gl: "software",
    });
  }

  for (const shard of plan.scene) jobs.push({ files: shard, maxWorkers: 1, gl });

  return jobs;
}

if (import.meta.main) {
  const web = `${import.meta.dirname}/../apps/home/web`;
  const cores = availableParallelism();
  // Set before the cache plans, so a file's green on one renderer never stands for the other.
  const gl = renderer(process.env);
  const n = shardCount(process.env["COMPONENT_SHARDS"], cores, gl);

  process.env["SUNREYE_GL"] = gl;
  process.stderr.write(`components: drawing with ${gl}\n`);

  const recorded = await readRecordedTimes(web);
  const times = mergeTimes(recorded, await lastTimes(web));
  const scenes = SCENE.map((pattern) => new Glob(pattern));
  const allFiles = [...new Glob("src/**/*.svelte.test.ts").scanSync(web)];
  const { files: picks, options, record, cache } = picked(allFiles, process.argv.slice(2));

  const cachePlan = cache
    ? await planComponents(
        root,
        picks.map((file) => inRepo(file)),
        [...readEnv(process.env), ...options],
        process.env["GATE_FRESH"] === "1",
      )
    : null;

  const rerun = new Set(cachePlan?.run);
  const chosen = cachePlan === null ? picks : picks.filter((file) => rerun.has(inRepo(file)));

  if (cachePlan !== null)
    process.stderr.write(
      `components: ${picks.length - chosen.length} of ${picks.length} unchanged\n`,
    );

  const files = chosen.map((file) => {
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a glob, only matched.
    const scene = scenes.some((glob) => glob.match(file));

    return { file, scene, ms: times[file] ?? UNTIMED_MS[scene ? "scene" : "dom"] };
  });

  const jobs = buildJobs(deal(files, n), cores, gl);
  const codes = await Promise.all(jobs.map((job) => runVitest(web, job, options)));
  const code = codes.find((c) => c !== 0) ?? 0;

  if (code === 0 && record)
    await writeRecordedTimes(web, mergeTimes(recorded, await lastTimes(web)), allFiles);

  if (code === 0) await cachePlan?.keep();

  process.exitCode = code;
}
