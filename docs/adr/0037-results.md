# 37. Results

Status: accepted (2026-11-26), amended (2026-12-01)

## Context

The `pv` crate already runs a year with Perez transposition, beam and diffuse shading per bypass-diode substring, a typical year and a loss chain (ADR 17), but shows little of it beyond yield. A professional plan explains where a roof is good and what each module loses. ADR 25 lists the simulation's views the builder gains; this ADR fixes them.

## Decision

**On the existing engine.** Results are step 3 of the build order (ADR 30), drawn from the engine as it is: the loss chain, substring shading, Perez sky and typical year (ADR 17). No second model.

**Views.**
- *Irradiance map:* each roof face's annual irradiation in kWh/m² on a sampled grid, by the same shading and sky model as the year's run.
- *Loss per module:* each module's annual loss, broken down by cause.
- *Shadows:* an animation over the day and over the year.
- *Sun path:* the sun's path against the horizon.
- *Loss chain:* a diagram from irradiation on the planes to AC.

**Module tab.** The Module filter (ADR 31) shows the irradiance map before and while modules are placed.

**What the engine keeps.** Beyond today's outputs, a year's run keeps:
- per module, its annual numbers, losses by cause included;
- per roof face, its irradiance sampled on the grid.

**(amended 2026-12-01, spec #911)** What the grilling settled.

- *Results* is what a run answers: a year's results from a year's run, an instant's results from one instant.
- *Where.* A year's results and the maps are computed in the browser, in Web Workers, on the scene as it stands, unsaved included. Home's core runs the same code natively for its forecast alone (ADR 38): it has no year's-run API and stores no year's results until something in Home reads one. The core serves the rounded location's typical year (ADR 17) to the admin alone, whose the location is; the browser fetches no weather.
- *When.* An instant's results follow every edit. A year's results and the maps run again once edits pause; a new edit cancels the run, and the last answer stays shown, marked "veraltet".
- *Kept between runs,* each under a hash of exactly what it reads, and equal to a full run to the bit, by test:
  - the shading table per module: a moved occluder retraces only the modules and sky nodes its old and new outline can cover, a moved module itself alone;
  - each MPPT input's DC power per step: an input's year reads only its own strings' modules, so an edit to one input leaves the others;
  - everything after DC (cables, the inverter's curve, clipping, the AC cable, the shares below) is arithmetic over the kept powers, so a changed loss, cable or inverter type solves nothing again.
  Rerunning only the steps whose shade changed is built only where the profile shows it paying: a moved occluder changes its neighbours' sky views at every step.
- *Across sessions.* The browser keeps them in IndexedDB under the same hashes, so an unchanged plant opens on its results. A cache only: never saved with the document, never sent to the core, dropped when the crate's version changes.
- *Maps without a year's pass.* The typical year's beam and circumsolar energy on a plane is binned once per plane onto the shading table's sky grid; a sample's irradiation is that sum over its unshaded nodes and the diffuse light by its sky view. A map needs no modules and shows on a bare roof.
- *Grid.* Square, in the face's plane, aligned to its eave, at 0.5 m, coarsened where a scene would pass a sample cap; a benchmark sets the cap and writes it here. A sample outside the face is empty. A map is dropped when its face changes.
- *Colour scale.* One for the whole scene, from 0 to its highest sample, on one perceptually even sequential ramp. The legend reads kWh/m² a year and, under the pointer, the value and its share of the best spot (ADR 21).
- *Without a location* there is no map, and a note links to the location settings. With one and no typical year yet it reads "wird berechnet". No clear sky stands in.
- *Loss per module.* The losses that arise per module (`horizon` to `temperature`, ADR 17) are its own. Mismatch is exact: its own peak less what it delivers at the operating point free of limits. `string`, `mppt_limits`, `dc_cable`, `inverter`, `clipping` and `ac_cable` are shared by each module's delivered power, step by step. A module's losses sum to its whole loss, and the modules' to the chain's, loss by loss.
- *The answer's shape,* a published contract across the WASM boundary: per module under its scene id, its annual energy and annual loss per loss id, no months; per roof face under its id, the grid's origin, axes, spacing and size, its values a typed array after a JSON header, as meshes cross; strings, inputs, inverters and chains as ADR 17 has them, by month, under scene ids.
- *Shadows* are the time slider played (ADR 35), no view of their own. *Tag* plays the picked day from sunrise to sunset; *Jahr* holds the picked time and steps through the 21st of each month.
- *Sun path.* A diagram of azimuth against elevation for the picked module, or a picked face's centre: the sun's monthly paths with hour lines, the horizon profile, and the scene's silhouette from that module's nodes of the shading table. No arc is drawn in the scene.
- *Ertrag.* The views sit in a fifth filter (ADR 31).
- *Speed.* Ceilings, on the profile's plant in WASM, measured by benchmark and never asserted in a test: a year's results within 5 s of a minimal edit (one occluder or module moved, one string rewired), within 0.5 s of a changed loss, cable or inverter type, a map within 2 s, a run with nothing kept within 10 s. They are ceilings, not targets: the owner wants results near real time, so any exact saving the profile shows is taken. The first ticket after the plant path profiles it and records where the time goes.
- *Savings.* Exact ones first: like substrings share one solve (ADR 17), wherever the plant path's profile shows it does not yet; a run with nothing kept splits its months over Web Workers and adds them in calendar order, the same to the bit at any worker count. Then, only if solves still dominate the profile, a table of curves by irradiance and cell temperature may replace the diode solve: everywhere, core and browser alike, never beside the exact solve, and only while the pvlib proof keeps its bounds (ADR 17).

**(amended 2026-12-02, #997)** The irradiance maps as built.

- *The grid.* The rows rise from the face's eave; a sample's value is read at its middle, and one whose middle lies off the face is empty, so a face whose length is no whole number of samples leaves its last column or row partly empty. A fixed face takes a map as a roof face does. Samples are read 2 cm off the face, where a module is.
- *Stage.* A sample's value is the year's run's light at the `diffuse_shading` stage: past the horizon and the scene, before the glass. An unshaded face's map equals the run's to 1e-9, horizon or none, by test.
- *Answer.* `Engine::maps` and `engine_maps`: per face its id, origin (a corner of the grid on the face's plane), `across`, `up`, spacing, columns, rows, and `columns × rows` values, row by row from the eave, as `f32` after the JSON header, NaN where empty. A refusal of weather or a horizon of another shape is `invalid_number`, as a year's run's.
- *Sample cap: 10,000 samples on faces.* Over it every face takes one wider spacing, the narrowest that keeps the scene within it, and nothing is refused. Measured (`bun run bench:maps` in WASM, `bun run bench:scene -- maps` natively; the proof's hourly year at Berlin, this host's i5-14500, median of five):

  | Scene | Samples | WASM | Native |
  |---|---:|---:|---:|
  | The benchmark's large house, 16 faces | 1,372 | 0.90 s | 0.50 s |
  | Satteldach 10 m, a chimney per 5 m | 588 | 0.13 s | 0.08 s |
  | 20 m | 1,148 | 0.24 s | 0.14 s |
  | 40 m | 2,268 | 0.44 s | 0.26 s |
  | 80 m | 4,508 | 0.86 s | 0.49 s |
  | 160 m | 8,988 | 1.67 s | 1.31 s |
  | 320 m, coarsened | 9,480 | 2.75 s | 1.74 s |

  The cap is where the roofs' samples cross the ceiling: about 0.19 ms a sample in WASM, so 10,000 samples take some 1.9 s. It bounds samples, not casters: every caster costs its share of every node, so the 320 m roof's 64 chimneys take it to 2.75 s at the cap. The large house, the densest scene measured, is its map within 0.9 s. The profile's plant is built in `pv`'s own tests on face frames of its own, not as a scene the engine handle can load, so the large house stands in for it until the year's run's profile (#996) settles what the profile's plant is in WASM.
- *Savings taken, all exact.* Each caster's shadow finds the samples it may cover instead of a bounding ball per patch (natively, the large house from 2.4 s over a clear quarter-hour year to 0.7 s over the proof's hourly year; binning either year takes under 0.05 s); its bounds use unfused arithmetic (WASM 1.8 s to 0.9 s, natively 0.7 s to 0.5 s; see `docs/pv-model.md`).
- *Not yet.* Maps are run whole each time; keeping them per face under a hash of what each reads, and splitting faces over Web Workers, are #999's.

## Open

- **Run time** (spec #911). The split of a year's run on the plant path, to be measured by its first profile.

## Considered options

- **A second, faster model for the views.** Rejected: its numbers would differ from the yield's.
- **An hourly preview before the quarter-hour year** (2026-12-01). Rejected: two numbers for one plant, the second model again.
- **The year's run in the core, served to the browser** (2026-12-01). Rejected: it could not read an unsaved scene, and the smallest boards have no time for it.
- **A scale per face** (2026-12-01). Rejected: a north face would read as bright as a south one.
- **`rayon` in the browser** (2026-12-01). Rejected: it needs shared memory and cross-origin isolation headers; months over Workers need neither.

## Consequences

A year's run keeps numbers per module and per face, so what it stores grows with the plant. The browser keeps each input's DC power per step, in memory and in IndexedDB.
