// fallow-ignore-file coverage-gaps -- the browser benchmark's page; run by hand with `bun run bench:workers`.
// The results Worker the browser benchmark spawns: the page's own.
// oxlint-disable-next-line import/no-unassigned-import -- the Worker serves as it loads.
import "../../../../../packages/builder/src/results/worker.ts";
