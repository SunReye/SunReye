/// <reference types="bun" />
// fallow-ignore-file coverage-gaps -- needs a GPU and a browser; run by hand with `bun run bench:editor`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a report is a Map, only read. */
// The editor's drag-frame benchmark (ADR 31 *Benchmark*, #930), outside the gate: a drag of the
// benchmark house, one preview, one mesh update and one redraw, in Chromium on this host's GPU at
// 1× and 4× CPU throttle, five fresh browsers each, one at a time. It reports the main thread's time
// for a frame, as milliseconds and divided by a calibration loop's under the same throttle, its
// median and longest over 60 previews, and the GPU's time apart. It judges none: the target is
// one drag frame within 16 ms at 4×. `bun run bench:editor <level>` draws at that 3D quality
// (default Hoch, which Auto picks on the reference laptop).

const RATES = [1, 4] as const;
const RUNS = 5;

const web = new URL("../apps/home/web/", import.meta.url).pathname;

/** What one browser's run found: each fact by name, as the benchmark printed it. */
type Report = ReadonlyMap<string, string>;

/** One browser's run of the benchmark: the report it printed. */
async function run(rate: number, level: string): Promise<Report> {
  const child = Bun.spawn(["bun", "run", "bench:drag", "drag.bench", "--silent=false"], {
    cwd: web,
    env: {
      ...process.env,
      SUNREYE_GL: "gpu",
      VITE_BENCH_RATE: String(rate),
      VITE_BENCH_LEVEL: level,
    },
    stdout: "pipe",
    stderr: "pipe",
  });

  const [out, err] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);

  await child.exited;

  const facts = out
    .split("\n")
    .filter((line) => line.startsWith("BENCH "))
    .map((line): [string, string] => {
      const [, name = "", ...value] = line.split(" ");

      return [name, value.join(" ")];
    });

  if (facts.length === 0) throw new Error(`no report from the run:\n${out}\n${err}`);

  return new Map(facts);
}

const middle = (values: readonly number[]): number =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? Number.NaN;

const fixed = (value: string, width = 8): string => Number(value).toFixed(1).padStart(width);

const number = (report: Report, name: string): number => Number(report.get(name));

function row(name: string, report: Report): string {
  const gpu = report.get("gpuMedian");

  return [
    name.padEnd(6),
    fixed(report.get("calibration") ?? ""),
    fixed(report.get("preview") ?? ""),
    fixed(report.get("show") ?? ""),
    fixed(report.get("redraw") ?? ""),
    fixed(report.get("median") ?? ""),
    fixed(report.get("longest") ?? ""),
    number(report, "medianRatio").toFixed(2).padStart(8),
    number(report, "longestRatio").toFixed(2).padStart(8),
    gpu === "unavailable" ? "unavailable".padStart(8) : fixed(gpu ?? ""),
  ].join("");
}

const HEAD = [
  "run".padEnd(6),
  "calib".padStart(8),
  "preview".padStart(8),
  "show".padStart(8),
  "redraw".padStart(8),
  "median".padStart(8),
  "longest".padStart(8),
  "med/cal".padStart(8),
  "long/cal".padStart(8),
  "gpu med".padStart(8),
].join("");

function say(text: string): void {
  process.stdout.write(`${text}\n`);
}

/** The five runs at `rate`, one fresh browser after another. */
async function runs(rate: number, level: string): Promise<Report[]> {
  const reports: Report[] = [];

  for (let i = 1; i <= RUNS; i++) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- one browser at a time, by design.
    reports.push(await run(rate, level));
  }

  return reports;
}

function summary(reports: readonly Report[]): string {
  const of = (name: string): number => middle(reports.map((report) => number(report, name)));

  const gpu = reports.every((report) => report.get("gpuMedian") !== "unavailable")
    ? `${of("gpuMedian").toFixed(1)} ms`
    : "unavailable";

  return `median of the ${RUNS} runs: total ${of("median").toFixed(1)} ms, ${of("medianRatio").toFixed(2)} of the calibration; longest ${of("longest").toFixed(1)} ms; GPU ${gpu}`;
}

async function main(): Promise<void> {
  const level = process.argv[2] ?? "high";

  for (const rate of RATES) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- one browser at a time, by design.
    const reports = await runs(rate, level);
    const [first] = reports;

    say(
      `\n${rate}× CPU throttle, 3D quality ${first?.get("level")}, occlusion ${first?.get("occlusion")}`,
    );
    say(`GPU: ${first?.get("gpu")}, pixel ratio ${first?.get("pixelRatio")}`);
    say(
      `A frame draws ${first?.get("draws")} calls, ${first?.get("triangles")} triangles. Milliseconds of main thread over 60 previews; med/cal is the median divided by the calibration loop's.`,
    );
    say(HEAD);

    for (const [i, report] of reports.entries()) say(row(String(i + 1), report));

    say(summary(reports));
  }
}

await main();
