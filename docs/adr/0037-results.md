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

## Open

- **Run time** (spec #911). The split of a year's run on the plant path, to be measured by its first profile.
- **Sample cap** (spec #911). The map's sample cap, set by benchmark.

## Considered options

- **A second, faster model for the views.** Rejected: its numbers would differ from the yield's.
- **An hourly preview before the quarter-hour year** (2026-12-01). Rejected: two numbers for one plant, the second model again.
- **The year's run in the core, served to the browser** (2026-12-01). Rejected: it could not read an unsaved scene, and the smallest boards have no time for it.
- **A scale per face** (2026-12-01). Rejected: a north face would read as bright as a south one.
- **`rayon` in the browser** (2026-12-01). Rejected: it needs shared memory and cross-origin isolation headers; months over Workers need neither.

## Consequences

A year's run keeps numbers per module and per face, so what it stores grows with the plant. The browser keeps each input's DC power per step, in memory and in IndexedDB.
