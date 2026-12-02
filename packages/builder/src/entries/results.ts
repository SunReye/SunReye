// The page's results (ADR 37, #999): the service over Web Workers, the browser's Workers and how
// many to take. Loads neither Svelte nor three.js.

export { Results, type Clock, type Options, type Shown, type State } from "../results/service.ts";

export { spawn } from "../results/browser.ts";

export { workersFor } from "../results/months.ts";

export { Layers, buildOf, type Store } from "../results/store.ts";

export { indexedStore } from "../results/indexed.ts";
