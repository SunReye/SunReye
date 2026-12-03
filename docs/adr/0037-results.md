# 37. Results

Status: accepted (2026-11-26), amended (2026-12-01, 2026-12-02)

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
- *Across sessions.* The browser keeps them in IndexedDB under the same hashes, so an unchanged plant opens on its results. A cache only: never saved with the document, never sent to the core, dropped when the crate's version changes (as built, when the WASM build changes; #999 below).
- *Maps without a year's pass.* The typical year's beam and circumsolar energy on a plane is binned once per plane onto the shading table's sky grid; a sample's irradiation is that sum over its unshaded nodes and the diffuse light by its sky view. A map needs no modules and shows on a bare roof.
- *Grid.* Square, in the face's plane, aligned to its eave, at 0.5 m, coarsened where a scene would pass a sample cap; a benchmark sets the cap and writes it here. A sample outside the face is empty. A map is dropped when its face changes.
- *Colour scale.* One for the whole scene, from 0 to its highest sample, on one perceptually even sequential ramp. The legend reads kWh/m² a year and, under the pointer, the value and its share of the best spot (ADR 21).
- *Without a location* there is no map, and a note links to the location settings. With one and no typical year yet it reads "wird berechnet". No clear sky stands in.
- *Loss per module.* The losses that arise per module (`horizon` to `temperature`, ADR 17) are its own. Mismatch is exact: its own peak less what it delivers at the operating point free of limits. `string`, `mppt_limits`, `dc_cable`, `inverter`, `clipping` and `ac_cable` are shared by each module's delivered power, step by step. A module's losses sum to its whole loss, and the modules' to the chain's, loss by loss.
- *The answer's shape,* a published contract across the WASM boundary: per module under its scene id, its annual energy and annual loss per loss id, no months; per roof face under its id, the grid's origin, axes, spacing and size, its values a typed array after a JSON header, as meshes cross; strings, inputs, inverters and chains as ADR 17 has them, by month, under scene ids.
- *Shadows* are the time slider played (ADR 35), no view of their own. *Tag* plays the picked day from sunrise to sunset; *Jahr* holds the picked time and steps through the 21st of each month.
  **(amended 2026-12-02, #1003)** As built, ADR 35's *Time slider* amendment: the slider's clear sky is an instant of the page's results with `clear: true`, which frees every MPPT input of its limits; the year's run is never asked for it.
- *Sun path.* A diagram of azimuth against elevation for the picked module, or a picked face's centre: the sun's monthly paths with hour lines, the horizon profile, and the scene's silhouette from that module's nodes of the shading table. No arc is drawn in the scene.
- *Ertrag.* The views sit in a fifth filter (ADR 31).
- *Speed.* Ceilings, on the profile's plant in WASM, measured by benchmark and never asserted in a test: a year's results within 5 s of a minimal edit (one occluder or module moved, one string rewired), within 0.5 s of a changed loss, cable or inverter type, a map within 2 s, a run with nothing kept within 10 s. They are ceilings, not targets: the owner wants results near real time, so any exact saving the profile shows is taken. The first ticket after the plant path profiles it and records where the time goes.
- *Savings.* Exact ones first: like substrings share one solve (ADR 17), wherever the plant path's profile shows it does not yet; a run with nothing kept splits its months over Web Workers and adds them in calendar order, the same to the bit at any worker count. Then, only if solves still dominate the profile, a table of curves by irradiance and cell temperature may replace the diode solve: everywhere, core and browser alike, never beside the exact solve, and only while the pvlib proof keeps its bounds (ADR 17).

**(amended 2026-12-02, #996)** *Where a year's run spends its time, and each module's year.*

- *The profile.* `bun run bench:year` loads the profile's plant as the scene's own steps build it (`crates/scene/benches/year/plant.json`, `src/tests/profile_plant.rs`): `pv`'s owner-like house, an 18 m × 10 m Satteldach at 35° with a chimney, a neighbour, a broadleaf, a conifer and a pole, 46 modules in three strings on two MPPT inputs of one typed inverter, 39 occluders. It runs a clear 2026 at Berlin at quarter hours (35 040 samples, about 17 500 lit) through `Engine::year`, natively and in the release WASM build. Median of 3 native and 5 WASM samples, in seconds:

  | Run | Native, #994 | Native | WASM |
  | --- | --- | --- | --- |
  | Trace the shading table | 0.64 | 0.65 | |
  | Lay the sky views | 0.002 | 0.002 | |
  | A year, nothing kept | 20.7 | 21.3 | 38.2 |
  | A year, the table kept | 20.0 | 20.6 | 35.8 |
  | The same, overcast | 23.3 | 24.1 | 43.1 |
  | The same, no MPPT limits | 19.5 | 19.8 | 35.0 |
  | Each lit sample as an instant on one plan, no tallies | | 17.9 | |
  | The roof faces' maps (#997), same year | | 0.13 | 0.32 |

  "Native" is with each module's year. WASM runs at 1.7× native.

- *The split.* About 3 % is the trace, and the step is the rest. Within a step (`pv`'s stage profile on the layout path at #994, since removed with `Layout` (#995): the same `Nodes::step`, but tracing the beam at the sun under an open sky, so its shade share is a tracer's, not a lookup's) the operating point is about 80 %: each candidate voltage inverts every other string's curve on its input, and each inversion solves every circuit's diode several times; how that splits against the golden section's refinement to 1e-13 is not yet measured. Shade is about 10 %, and the curves and the datasheet fit about 10 %. Sun and transposition are under 1 %. The tallies, the loss chain and each module's, cost 15 % over the instants alone; each module's year added 3 % to the run. MPPT limits cost 4 %. Overcast costs 17 % more than clear natively, 20 % in WASM. At #991's cap of 512 racked modules the trace alone takes 143 s natively, so there the trace dominates.

- *Where it stands.* Nothing kept, a year in WASM takes 3.8× the 10 s ceiling, and a kept one is far past the 5 s and 0.5 s ceilings.

- *The exact savings it points to, in order.*
  1. The months over Web Workers: the same to the bit at any count (each month adds up alone), and it divides the wall time by the cores a browser lends.
  2. The operating point, once its inside is measured. A string's current at its own sample voltages already costs no solve: the inversion lands on the sample and stops. What remains is each other string's inversion at those voltages, and the peak's refinement. Equal circuits on one input's strings can share each diode solve, which is exact to the bit. A coarser refinement is not exact (`docs/pv-model.md`, *Cost*).
  3. The kept layers (#998): a changed loss, cable or inverter type is arithmetic over each input's kept DC power, which no solve repeats. That is the 0.5 s ceiling.
  4. Overcast's extra 17 %, not yet explained. Under an open sky that same profile found overcast cheaper than clear, but about equal once sky views are laid. The suspect is the views setting substrings apart by more than the 2 % merge, so they no longer share circuits.
  5. The trace per module (#998), which is what #991's cap needs.

  Not exact to the bit, so only everywhere at once with the pvlib proof held: `f64::mul_add` is a software `fma` call on wasm32 (#997 halved the maps in WASM by dropping it from their bounds). The year's run still calls it in the diode and string curves, the operating point's 80 % of a step, and in the shade tracer, Perez and the sun. Located, not measured: a year in WASM runs at 1.7× native, and how much of that is `fma` is not split out. The table of curves stays the last resort: solves do dominate, but it is inexact.

- *Each module's year* (ADR 17's chain, `module_year.rs`). This replaces the 2026-12-01 *Loss per module*, which shared `string` and `mppt_limits` by delivered power, pending the owner's ruling. A module's chain has its inverter's or micro-inverter's steps.
  - Horizon to temperature are its own, each merged circuit's figure taken by each substring it holds.
  - `string` is its own too: what its string's loss leaves of its own peak. It is not shared, because a string's loss is on the current all its modules carry alike.
  - Mismatch is its own peak less what it delivers at the input's peak free of limits: its string's watts there by its share of the string's voltage at that current. A module behind an optimizer takes its optimizer's share by its own peak. A bypassed module's share is negative: its diodes dissipate.
  - `mppt_limits` is the same split at the operating point. `dc_cable` is its string's factor, and `inverter`, `clipping` and `ac_cable` its inverter's factor at each stage. So each loss after mismatch is shared by what each module carries into it, within the string, input or inverter it arises in. An input its start voltage keeps off charges all its modules' free watts to `mppt_limits`, and none of the inverter's losses after it, by test; sharing by delivered power at the free point would charge them inverter losses on power they never carried.
  - A module's losses sum to its whole loss. The modules' sum to their inverters' and micro-inverters' chains, loss by loss, within 1e-9, by test; the plant's chain truncates (ADR 17), so the test reads the inverters' chains.
  - Counted modules of a typed string have no id: their string and chain hold them, and no module entry does.

- *The answer's shape, per module.* `modules`: every module the scene places, in its order, `{id, energy, losses}`, in Wh over the run with no months. `losses` is keyed by loss id, and only for the losses its inverter's chain has. An unwired module, or one on what carries no power, answers `energy: 0` and no losses. The light on its plane is `energy` plus its losses. It crosses as JSON in the reply's header, typed `ModuleYear` in `@sunreye/scene`. `pv` keeps each module's months, so the Workers can add them up.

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

  The cap is where the roofs' samples cross the ceiling: about 0.19 ms a sample in WASM, so 10,000 samples take some 1.9 s. It bounds samples, not casters: every caster costs its share of every node, so the 320 m roof's 64 chimneys take it to 2.75 s at the cap. The large house, the densest scene measured, is its map within 0.9 s. The profile's plant loads through the engine handle since #996: over its clear quarter-hour year its two faces' 1,064 samples take 0.32 s in WASM, 0.13 s natively (`bun run bench:year maps`), within the 2 s ceiling.
- *Savings taken, all exact.* Each caster's shadow finds the samples it may cover instead of a bounding ball per patch (natively, the large house from 2.4 s over a clear quarter-hour year to 0.7 s over the proof's hourly year; binning either year takes under 0.05 s); its bounds use unfused arithmetic (WASM 1.8 s to 0.9 s, natively 0.7 s to 0.5 s; see `docs/pv-model.md`).
- *Not yet.* Maps are run whole each time; keeping them per face under a hash of what each reads, and splitting faces over Web Workers, were #999's, which found neither needed (below).

**(amended 2026-12-02, #998)** *Results kept between runs, as built.*

- *An instant's answer* is under the scene's ids too, as a year's is: `strings` `{id, power}` in the scene's order, `inputs` `{device, input, current, voltage, power}`, `inverters` `{device, dc, ac}` with `ac` absent without an inverter type, `microInverters` `{id, dc, ac}`, `acCircuits` `{id, power}`, in watts (`Engine::results`, `engine_results`, typed `Powered` in `@sunreye/scene`).
- *What is kept* (`pv`'s `kept.rs`, `unit_year.rs`, `docs/pv-model.md`, *Kept between runs*). A unit is an MPPT input with its strings, modules and optimizers, or a micro-inverter. Each unit's year is kept under a hash of what it reads: its nodes by value, its substrings' rows of the shading table, their sky views, and the occluders a step may trace it against at the sun. Every unit's year also hangs on the location, the weather and its step, the horizon and the soiling. After DC a run is arithmetic over the kept samples. The shading table keeps each module's column wherever it moved in the plant's order; a changed occluder retraces only the cells, a module at a node, that the tracer's own bound says it may shade. A run's `ran` names the inputs, micro-inverters and modules it computed afresh, by test, and is no part of the answer across WASM.
- *Byte-identical, by test* (`crates/scene/src/tests/kept_results.rs`): after each of nothing changed, a module moved, a module unwired, the pole moved, a DC cable changed, a warranty given, the inverter's AC rating and efficiency changed, its inputs' current limit changed, soiling changed, and undo, the kept answer's bytes equal a fresh engine's, and the inputs rerun are named. A moved module retraces itself alone; a shed moved north of the house retraces only north-face modules and reruns their input alone.
- *Where "solves nothing again" does not hold.* Soiling is on the light before the circuits, so it reruns every unit. An inverter type's MPPT limits rerun its inputs: the window and current limit move the operating point. A string's own loss reruns its input. Cables, the AC rating and efficiency, and the warranty rerun nothing.
- *Memory.* A unit keeps each lit sample's watts per module: about 17,500 samples × 8 bytes per module, some 70 MB at #991's 512 modules.
- *Inexact savings taken everywhere at once* (ADR 17, amended): no fused multiply-add, and an input's peak voltage sought to 1e-8. The pvlib proofs keep their bounds.
- *The operating point's inside,* by diode solves over the clear year (111.7 M): sampling the curves 10 %, each circuit's own peak 6 %, the window 0.4 %, the candidate scan 38 %, the golden refinement 38 %, the peak free of limits 4.5 %, splitting and handing down 2.4 %. Alike strings on one input now take their currents once, and a refined peak's power is read once, both exact.
- *Overcast* costs 16 % more solves than clear (129.1 M), in sampling (+46 %) and own peaks (+48 %): diffuse light sets substrings' irradiance apart by more than the 2 % merge, so more distinct circuits are solved. That is the model, not a fault.
- *The profile* (`bun run bench:year`, or `bun run bench:year <word>…` for the rows whose names hold a word; this host's i5-14500, median of 3 native and 5 WASM samples; the bench as it now stands, 3 samples in each half, reads the same within 1 %), in seconds. Module 49 is on input 2, alone in its string of 14 modules; module 35 and the north face, which the shed shades, are on input 1, with two strings of 16 in parallel. The table kept rows follow an answer to another weather. Each "after" row follows an answer to the clear year, with one edit to the plant or to what the run is given. All the edit rows share one warmed engine: an edit, its undo and its redo are each a timed minimal edit, so the bench runs no cold year per sample, and a full run takes 33 minutes rather than an hour:

  | Run | Native, #996 | Native | WASM, #996 | WASM | Ceiling |
  | --- | --- | --- | --- | --- | --- |
  | Trace the shading table | 0.65 | 0.24 | | | |
  | A year, nothing kept | 21.3 | 17.5 | 38.2 | 27.5 | 10 |
  | A year, the table kept | 20.6 | 17.3 | 35.8 | 27.3 | |
  | The same, overcast | 24.1 | 20.3 | 43.1 | 31.8 | |
  | The same, no MPPT limits | 19.8 | 16.3 | 35.0 | 26.0 | |
  | After nothing changed | | 0.05 | | 0.07 | |
  | After a module moved, input 2 | | 3.1 | | 4.8 | 5 |
  | After a module unwired, input 2 | | 2.9 | | 4.4 | 5 |
  | After a module unwired, input 1 | | 13.3 | | 21.1 | 5 |
  | After the shed moved, input 1 | | 21.5 | | 33.9 | 5 |
  | After the pole moved, both inputs | | 17.3 | | 27.4 | 5 |
  | After a DC cable changed | | 0.05 | | 0.07 | 0.5 |
  | After soiling changed | | 17.3 | | 27.2 | 0.5 |
  | After the inputs' current limit changed | | 18.8 | | 29.8 | 0.5 |
  | The roof faces' maps | 0.13 | 0.09 | 0.32 | 0.10 | 2 |

  An edit to one input's modules or shade reruns that input alone. A changed cable reruns nothing. The shed's row costs more than input 1's share of a plain year: its shade on the north face sets that string's substrings apart, so they share fewer circuits.
- *Missed.*
  - *5 s on input 1.* Each of its years scans and refines two strings in parallel, so a minimal edit there takes 21.1 s in WASM, and 33.9 s with the shed's shade on it. A minimal edit meets 5 s only on input 2 (4.4–4.8 s), and only with the peak sought to 1e-8: at 1e-13 a moved module there would take about 6.3 s.
  - *5 s for an occluder both inputs see.* The pole changes the sky views of the modules around it, and a view is read at every step, so both inputs rerun whole: 27.4 s. Rerunning only the steps whose shade changed cannot help, as the ADR foresaw.
  - *0.5 s for soiling and the MPPT limits.* Both rerun the units they reach (above): 27.2 s and 29.8 s. A cable, the AC rating and efficiency, and the warranty meet it (0.07 s).
  - *10 s for a year with nothing kept:* 2.8× it.
  - Next: Workers divide what remains by the cores a browser lends (#999), and the table of curves has its issue (#1006).
- *The trace at #991's cap,* a rack field of 512 modules (`cargo bench -p sunreye-scene --bench operations -- trace`): 33 s natively, from 143 s at #991, mostly the unfused tracer. An edit retraces only the modules and cells it changes (above); a first trace at the cap is not cut further.

**(amended 2026-12-02, #999)** *The run in the browser.*

- *Parts by UTC month.* `Engine::year_part(run, months)` runs the year over those UTC months alone, and `Engine::merge_years(parts, warranty)` merges parts into the year under the scene's ids. The merge takes each month from the part that ran it, rather than adding the parts, since adding would lose a negative zero's sign. It derives every total, the plant's chain and each year's yield as one run does. One, two and four parts give the bytes of `Engine::year`, natively and through the handle, by test.
- *Over WASM.* `engine_year_part`'s input is how many months, each month, then the run's text. The engine parses a run once and keeps it under the hash of its text, so a Worker can send the same run with each month. The part follows the reply's header as text. `engine_year_merge` takes `{"parts": [...], "warranty": ...}`, built from the parts' texts without parsing them. In `@sunreye/scene` these are `Engine.yearPart(runText, months)` and `Engine.mergeYears(parts, warranty)`.
- *Kept per month.* A plan keeps the years of its last twelve runs, each under its own run hash, so a Worker that runs its months one by one keeps each of them. A fresh engine is therefore the only one with nothing kept, and the profile's "nothing kept" rows open a fresh engine for each sample.
- *The typical year.* `GET /api/v1/typical-year`, admin only, answers the rounded location's typical year as the scene's steps: `{latitude, longitude, sources, weather: {start, step: 1800, ghi, dni, dhi, temperature, wind}}`, 2001 from its first half hour's middle (quarter hours, 900 s, before #1008). A core task makes it once per rounded location from the archive's newest twenty whole UTC years among the twenty-five before the current one (`Archive::year`, Open-Meteo's hourly means), picks the months at the hour and splits them into half hours (ADR 17, amended for #1008), and keeps it in `typical_year`; a year kept at another step is made again, so a home made before #1008 asks the archive for its twenty years once more. Each year is asked up to three times: Open-Meteo's archive leaves some requests hanging, and a year that never answers is passed over rather than holding up the rest. A failed pass is retried after a wait that doubles from a minute up to an hour. Without a location it answers `location.none`; before the year is made, `typical-year.pending` ("wird berechnet"); where fewer than twenty whole years come back, `typical-year.archive`. That shortfall is held in memory alone, so a restart asks the archive again. Made live for Berlin in 276 s: 1,105 kWh/m² global horizontal a year.
- *The page's results service* (`@sunreye/builder/results`, `Results`). One pool of Workers runs the year's parts, one solo Worker answers the instant and the maps; each Worker holds its own engine, loaded from `engine.save()` after every step, and the page's engine merges the parts. The handed profile limits and the neighbours go with each scene, since the plant reads them. Nothing it holds is saved with the document or sent to the core, by test.
  - *Instant.* The solo Worker answers it after every step. `save()` is refused mid-drag, so during a drag every answer is marked stale and nothing runs until the step lands.
  - *Year and maps* run once no step, run or drag has come for a pause. A new edit marks the shown answers stale, cancels the run, and the run answers nothing. A cancel takes effect between months: a month under way, and a trace, run to their end. Tested on the service with a fake clock and Workers on the test's thread, held between months.
  - *Months over Workers.* Each Worker owns its months for the session, assigned heaviest first by their lit samples, so each keeps the years of its own months. The pool has `min(12, max(1, cores − 2))` Workers. A refused scene answers every ask until one is taken; a Worker that throws fails the run, and the next scene asks again.
  - *Maps* run whole in the solo Worker: 0.10 s on the profile's plant, a twentieth of their ceiling, so neither keeping them per face nor splitting faces over Workers is built.
- *How "an edit's inputs" is split.* An input's year cannot be divided by unit any further: its strings meet on one operating point at every step. So the split is by months of whatever reruns. A moved module reruns its input's year over all Workers at once, and the pole's both inputs do the same. Every row is divided by the Workers, not only a year with nothing kept.
- *Kept across sessions.* The shading table crosses as bytes under a hash of the scene it was traced from, and takes only on that scene; each unit's kept years cross as their samples' bits (`Engine::kept_table`, `kept_years`, `keep`; `engine_kept`, `engine_keep`). The page stores the table once and each Worker's years under its slot, in IndexedDB, under a short SHA-256 of the pv.wasm bytes rather than the crate's version: every crate is 5.0.0, so a version would never change while the model did. A new build is a new key, so a new crate version still drops them, and opening drops every other build's. Before its first run and instant, each Worker takes them; after each fresh year the page stores them. An unchanged plant then opens with no trace and no unit run afresh: its first year is merges of kept samples. A browser without IndexedDB runs as with nothing kept, by test.
- *The profile over Workers,* after #1007's exact solver savings, measured once with #1000 (`bun run bench:workers [counts] [words]`: the page's pool in headless Chromium on this host, 18 cores; median of 3, in seconds; WASM memory is every Worker's and the page's engine's). Each row is the bench's year row of the same name (#998); the last column is #999's at 12 Workers, before #1007:

  | Run | 1 | 2 | 4 | 8 | 12 | 12, #999 | Ceiling |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | A year, nothing kept | 3.33 | 1.91 | 1.52 | 0.87 | 1.66 | 3.5 | 10 |
  | After a module moved, input 2 | 1.20 | 0.75 | 0.55 | 0.31 | 0.36 | 0.64 | 5 |
  | After a module unwired, input 1 | 2.20 | 1.14 | 0.85 | 0.46 | 0.37 | 2.4 | 5 |
  | After the pole moved, both inputs | 3.12 | 1.78 | 1.31 | 0.60 | 0.56 | 3.2 | 5 |
  | After the shed moved, input 1 | 3.33 | 2.91 | 1.92 | 1.34 | 1.18 | 4.95 | 5 |
  | After a DC cable changed | 0.47 | 0.29 | 0.10 | 0.19 | 0.08 | 0.09 | 0.5 |
  | After soiling changed, first time | 3.68 | 2.28 | 0.82 | 0.93 | 0.41 | 3.1 | 0.5 |
  | After the inputs' current limit changed | 3.75 | 2.54 | 0.95 | 1.21 | 0.52 | 3.4 | 0.5 |
  | WASM memory, MiB | 26 | 41 | 66 | 129 | 192 | 192 | |
  | A year, opened on what IndexedDB kept | 0.45 | 0.36 | 0.16 | 0.42 | 0.15 | 0.17 | |

  The opened row is a new session (its Workers spawned and loaded) from the scene to the merged year, after a session that stored its layers: 9 MiB in IndexedDB for the profile's plant at 1 Worker (the bench's later counts find the earlier counts' slots still stored). The renderer peaked at 902 MiB over the whole bench, every count in one browser.

  A Worker keeps the years of its last twelve runs, so soiling's second change back to an earlier value is a merge of kept samples: the row's median reads it, so the soiling row is the worst of three, the first change.
- *Where it stands at 12 Workers.* Met: every row but one, a year with nothing kept (1.66 s against 10 s), every minimal edit (0.36–1.18 s against 5 s), a changed cable (0.08 s against 0.5 s), a changed soiling (0.41 s), a map (0.10 s against 2 s). Missed by a hair: a changed MPPT limit (0.52 s against 0.5 s), which reruns every unit (#998). A year with nothing kept is slower at 12 Workers than at 8 (0.87 s): with the solver some ten times faster, what each Worker does alone, its own trace of the shading table and its load, no longer divides; why, and whether the pool should be smaller, is measured with #1008, not here. On fewer cores every row scales back towards the 1-Worker column, which now meets every ceiling but soiling's and the MPPT limit's.
- *Memory.* Each Worker holds a whole engine and its own copy of the shading table, plus its months' kept years. On the profile's plant 12 Workers hold 192 MiB of WASM memory, and the renderer peaks at 560 MiB (#999, 12 Workers alone). With #991's cap of 512 racked modules added, a year with nothing kept takes 91 s at 12 Workers: each Worker traces the whole table itself, so the trace is not divided. They hold 1,493 MiB, and the renderer peaks at 1,467 MiB.

**(amended 2026-12-02, #1001)** The irradiance map on the roof.

- *Where it shows.* A host's filter that sets `map` (ADR 31's `Filter`) draws the maps on the roof faces and a legend over the canvas; Home sets it on its Module and Ertrag filters. The maps are the editor's own results' (`editor.results`), read through `MapFeed`, which `Results` satisfies; a host that runs no results, as for a viewer, asks for no map and has no legend.
- *Drawing.* Each map is a texture on its face's own triangles, 1 cm over the roof, one texel a sample, read honestly (nearest). The face's outline clips it, so the last partly empty row and column of a face whose length is no whole number of samples show no hole: an empty sample next to a drawn one takes the mean of what it touches, two passes at most. The maps are overlays, drawn after the model against its depth: a module laid on a face stands over the map and the rest of the map shows round it, in the roof view as in 3D.
- *Colour.* The results' one ramp (`editor/ramp.ts`: inferno from its dark end on) at each sample's share of the scene's best, from 0. Its lightness only rises; steps of an equal share are within half of the mean step in the eye's distance (OKLab); under protanopia, deuteranopia and tritanopia (Machado, severity 1) it still rises and a quarter of it is told apart by more than 6 (OKLab × 100, dataviz's floor, legal with a second encoding: the legend reads each sample's number). Both are held by test (`ramp.test.ts`). The legend's bar is ringed in the foreground, so its ends need no contrast of their own against either theme's surface.
- *Legend.* "Einstrahlung, kWh/m² im Jahr", the ramp from 0 to the scene's best sample, and under the pointer the sample's value and its share of the best spot, with a tick on the bar; no tooltip (ADR 21). The pointer's ray meets each face's plane in the maps' own frame (`maps/reading.ts`), the nearest from the front, so the pointer asks the engine for nothing and a face's back is never read. "veraltet" marks maps whose answer an edit has made stale; they are drawn fainter.
- *A changed face.* An engine answer that names a face's mesh, or deletes it, drops that face's map from the scene's maps at once (`Sight.changed`), and the legend's scale stays as it was. The face has a map again only with the service's next answer, not with the same answer's stale flag, which flips with every edit. During a drag of a face no texture is built.
- *Without a map.* No location: a note that links to the location settings; a typical year not yet made: "wird berechnet"; the typical year lacking archive years: a note to say so. The host says which (`mapNote`); with results and no maps yet the place reads "wird berechnet".
- *Drag frame.* `VITE_BENCH_DRAG=garage VITE_BENCH_MAPS=1 bun run bench:editor` drags the garage over 60 previews with the house's roof faces carrying their maps, at Hoch on this host's GPU, median of five runs (`VITE_BENCH_MAPS` unset: the same drag with none). The maps make the frame 212 draw calls, 32 more than the 180 without them.

  | | 1× throttle | 4× throttle |
  | --- | --- | --- |
  | Without maps, median / longest | 6.7 / 10.5 ms | 29.1 / 39.7 ms |
  | With maps, median / longest | 7.3 / 11.1 ms | 30.9 / 40.9 ms |
  | Redraw alone, with and without | 1.6 / 1.2 ms | 8.1 / 6.1 ms |

  The maps add 0.6 ms at 1× and 1.8 ms at 4× to a drag's frame, about 6 %. The frame misses ADR 31's 16 ms at 4× without them already (29.1 ms: the engine's preview is 19.7 ms of it), so the 16 ms is not met; the maps are not what breaks it. A drag of the house itself drops its maps at its first preview and pays nothing.

**(amended 2026-12-02, #1002)** *The sun path as built.*

- *The engine's answer.* `Engine::silhouette(id)` (`silhouette(id)` through the handle, `pv::silhouette`): for a module's id or a roof face's, the shading table's sky grid (2°, 46 elevations from the horizon by 180 azimuths from north round through east) with, at each node, what the scene closes of the sky there. A module's node is the share of it in shade in per cent, read as the table reads its cells (`Casters::cover` at the node's sun, the module's substrings weighed alike); a face's is 0 or 100 at its centre, lifted 2 cm off the plane as a module is. 255 marks a sun behind the place's plane, where nothing shades and no beam arrives. The shade bytes follow a header of the id and the grid's size. An id that is no element is refused `unknown_id`, one of another kind `wrong_kind`; it answers during a drag too and edits nothing.
- *Without the table.* The editor's own engine merges the results and holds no table, so the call traces the one place at every node rather than reading a column: the same cells, by test (a module's silhouette equals its table column node for node, `crates/pv/src/tests/silhouette.rs`).
- *Where it shows.* Ertrag's inspector: a picked module's page, and a picked roof face's, under its numbers. The editor computes the paths once from the plant's place and zone (`Opening.place`, `Opening.zone`) with the engine's `sun` for each quarter hour of the 21st of each month, hour lines joining the same local hour across the months (DST by the zone). A viewer, with no place, has none. The silhouette is asked again with each answer of the results.
- *The chart.* Azimuth across, south at the middle, fitted to the year's paths in steps of 30°, elevation up in steps of 10°. The month paths are thin lines, the highest and lowest dated and drawn heavier; the hour lines are dashed, every even hour lettered above the summer path. The horizon profile, where the run has one, is a solid grey ground; the scene's silhouette is hatched in the violet of the chart colours, so a hill reads apart from the own roof by fill and by texture. The share of a module in shade is the hatching's opacity.
- *The legend.* Under the pointer the nearest sample of any path, within a fingertip: its month, its local time and whether the sun is free, behind the scene (with the share where a module is partly shaded), under the horizon (which takes the sun before the scene does), or from behind the place's plane. No tooltip (ADR 21).
- *Cost.* `bun run bench:silhouette`, median of five in WASM on this host's i5-14500: the profile's plant a module 16.6 ms, a face 9.2 ms; the large house a module 38.5 ms, a face 29.3 ms. It is asked once as a module is picked and again with each answer.
- *Left open.* The legend reads a pointer or a touch only; a keyboard path along a path is not built. The cap's cost (512 racked modules, whose casters are many) is not measured. The silhouette reads the node nearest the sun, not the table's trace at the sun between nodes (#890).

**(amended 2026-12-02, #1000)** *The Ertrag level.* ADR 31's Ertrag filter, chosen by the builder level "Ertrag", shows the year's results the editor's own service last gave (`editor.results`, `view.results`).

- *Loss per module.* In the modules' one instanced draw each module takes the ramp's colour (`editor/ramp.ts`) by its whole loss as a share of the light on its plane (`energy` plus its losses, clamped to 0..1): the bright end at the scene's least share, the dark end at its most, so the scene's spread fills the ramp. A module that makes nothing, as an unwired one, is grey, as in Wire. The legend reads "Verlust je Modul" with the least and most share and the grey's "erzeugt nichts". Wire's tints and the loss tint take turns: whichever level shows draws its own.
- *A picked module's page* reads its year's energy and each of its losses by its German name (ADR 17's ids), in the chain's order, beam shading, diffuse shading and the horizon apart, each in kWh and as a share of its light. A picked face has no page here: its numbers are the map's (#1001).
- *Loss chain.* From the light on the planes through each step the run computed, by its German name, to AC: each a row of what it took (a negative one drawn as a gain, "+"), its share of the planes and a bar of what remains. A step the run did not compute is left out. A chain with no `inverter`, `clipping` or `ac_cable` step ends at DC. The plant's chain is offered first, each inverter's and each micro-inverter's beside it, by chips that wrap at phone width.
- *States.* Before the first answer the level reads "wird berechnet", or the host's note where it has no run (no location, the typical year not yet made or lacking archive years; Home asks the core again each minute while it is made); a stale answer stays, fainter and marked "veraltet"; a refused scene and a failed run say so. A refused scene names its reason by its code, in the editor's words, and while Ertrag is in force its ids are drawn red, a string by its modules, for as long as the last answer is that refusal (amended 2026-12-02, #911 review, story 99). A viewer runs no results (Home asks none for one) and reads that only the admin computes the yield, never "wird berechnet".
- *Home's run.* Home's editor asks the core's typical year (`GET /api/v1/typical-year`) and hands the editor the run; the results' Workers are spawned from `@sunreye/builder/results` in the app's build as a module Worker chunk addressed relative to its importer, so it loads under any ingress prefix (proved on the built SPA under a prefix in Chromium).

**(amended 2026-12-02, #1007)** *Exact speed-ups to the year's solver.* Each is its own commit, timed on the profile's plant (`bun run bench:year "table kept"`, a year with the table kept, clear) against the commit before it, natively and in WASM, in seconds:

| Saving | Native | WASM |
| --- | --- | --- |
| A substring's voltage in closed form by Wright's omega (`omega.rs`), not Newton's iteration | 17.3 → 6.23 | 27.3 → 8.29 |
| A peak refined by Brent's method, not golden section | 6.23 → 5.03 | 8.29 → 6.79 |
| An input values only the candidates its strings' samples let reach the peak: each span between candidates is bounded above by the samples, and the peak is the same to the bit | 5.03 → 2.44 | 6.79 → 3.23 |
| A plain curve inverted by Newton's method on omega's slope (Illinois stays where a bounded optimizer makes it jump) | 2.44 → 2.33 | 3.23 → 3.01 |
| A plane's light, its split, beam through the glass and cell temperature, once a step for its modules alike, the same to the bit | 2.32 → 2.19 | 3.01 → 2.79 |
| `pv` built at `opt-level = 3` (ADR 38), the same to the bit | 2.19 → 2.01 | 2.79 → 2.61 |

- *Results* change only by rounding, everywhere at once. By test (`crates/scene/src/tests/profile_year.rs`), every string, input, module and loss of the profile's plant over a clear year sampled every seven hours, the same with its inputs limited to 9 A, and an overcast one, keeps its record from before them within 1e-9: of itself, or of the energy or the year it is part of. A flat peak's voltage is fixed only to some 1e-8 by any search (its power is flat to the double), so where two searches each find it exactly, a module's mismatch and MPPT-limit losses move by some 3e-9 of themselves and a month of one of two strings in parallel by some 1e-9: 1e-13 of the module's energy, 1e-11 of the string's year. The pvlib proofs keep their bounds, `pv-wasm`'s fixture moved by at most 4e-8 Wh (a 1.55 Wh cable loss; an energy by 1.1e-10 of itself) and was regenerated, and #998's kept answers equal fresh ones to the byte. A string alone on its input now carries its watts to the bit: its share of the input's current is taken first.
- *Not taken.*
  - The three-dot triangle test: the trace took 231.8 ms against 232.4 ms; its time is not in the hit test, and its rounding differs at a triangle's edges.
  - A one-group string's peak found without its sampled curve: 51 % of a clear year's curves are one plain group, none of an overcast one's (the sky views set substrings apart past the 2 % merge), and every reader of a curve's samples would need them made lazily. #1008 replaces the search.
  - Short-circuiting `exact_row`: its rows are read only as shaded or not, so stopping at a substring's first shaded sample would be exact, but tracing only the substrings whose corners disagree would not (a thin caster can shade one at the sun between lit corners). Its share of a step is small, and `shading.rs` is #999's.
  - Each input's free peaks kept per step, so a changed MPPT limit reruns only the steps where it binds: it needs the kept layers' byte format, which #999 reworks. It follows #999.
- *The profile* after #1007, on one thread (`bun run bench:year`, this host's i5-14500, median of 3; measured before #999 merged, whose Workers divide every row), in seconds:

  | Run | Native, #998 | Native | WASM, #998 | WASM | Ceiling |
  | --- | --- | --- | --- | --- | --- |
  | Trace the shading table | 0.24 | 0.16 | | | |
  | A year, nothing kept | 17.5 | 2.17 | 27.5 | 2.82 | 10 |
  | A year, the table kept | 17.3 | 2.02 | 27.3 | 2.60 | |
  | The same, overcast | 20.3 | 2.36 | 31.8 | 3.14 | |
  | The same, no MPPT limits | 16.3 | 1.60 | 26.0 | 2.05 | |
  | After nothing changed | 0.05 | 0.02 | 0.07 | 0.04 | |
  | After a module moved, input 2 | 3.1 | 0.67 | 4.8 | 0.87 | 5 |
  | After a module unwired, input 2 | 2.9 | 0.60 | 4.4 | 0.81 | 5 |
  | After a module unwired, input 1 | 13.3 | 1.39 | 21.1 | 1.80 | 5 |
  | After the shed moved, input 1 | 21.5 | 2.09 | 33.9 | 2.84 | 5 |
  | After the pole moved, both inputs | 17.3 | 2.04 | 27.4 | 2.73 | 5 |
  | After a DC cable changed | 0.05 | 0.02 | 0.07 | 0.05 | 0.5 |
  | After soiling changed | 17.3 | 2.00 | 27.2 | 2.59 | 0.5 |
  | After the inputs' current limit changed | 18.8 | 2.47 | 29.8 | 3.25 | 0.5 |
  | The roof faces' maps | 0.09 | 0.07 | 0.10 | 0.08 | 2 |

  Every minimal edit and a year with nothing kept now meet their ceilings in WASM on one thread, without Workers. Soiling and the MPPT limits still miss 0.5 s: both rerun the units they reach. Within a step the curves' sampling is now about half of the diode solves, the operating point a quarter.

**(amended 2026-12-02, #1008)** *The fastest solver within 1 % of the exact model* (owner, 2026-12-02): near-real-time planning beats the last fraction of a percent. The operating point is piecewise linear, everywhere at once, and the typical year is half-hourly (ADR 17, amended): one model and one number in the core and the browser. This supersedes the exact solve as the only one *Savings* allowed and the quarter-hour profile above. The profile is measured again before and after, natively and in WASM, and recorded here with each proof plant's error and each loss's error on the profile's plant, so the per-module loss display's error is known.

  Measured 2026-12-02 (`bun run bench:year`, median of 3, in seconds; before is 780d47a57, after is #1008 before #1009's shared table merged). The profile now runs its clear year at half hours, the typical year's step; the same quarter-hour year shows the solver alone:

  | A year's run | Before, native | After, native, 900 s | After, native, 1800 s | Before, WASM | After, WASM, 900 s | After, WASM, 1800 s | Ceiling |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | Nothing kept | 2.16 | 1.05 | 0.61 | 2.83 | 1.30 | 0.74 | 10 |
  | Nothing kept, overcast | 2.52 | 1.22 | 0.70 | 3.34 | 1.52 | 0.86 | 10 |
  | Nothing kept, no limits | 1.74 | 1.03 | 0.60 | 2.25 | 1.26 | 0.72 | 10 |
  | After a module moved, input 2 | 0.66 | 0.36 | 0.20 | 0.87 | 0.44 | 0.25 | 5 |
  | After a module unwired, input 1 | 1.39 | 0.62 | 0.32 | 1.82 | 0.81 | 0.40 | 5 |
  | After the pole moved, both | 2.03 | 0.93 | 0.49 | 2.72 | 1.22 | 0.64 | 5 |
  | After the shed moved, input 1 | 2.03 | 1.13 | 0.75 | 2.89 | 1.62 | 1.07 | 5 |
  | After soiling changed (worst) | 2.00 | 0.88 | 0.44 | 2.61 | 1.14 | 0.56 | 0.5 |
  | After the input limit changed | 2.47 | 0.97 | 0.48 | 3.27 | 1.17 | 0.60 | 0.5 |

  The climb against none and against one Newton step, nothing kept at half hours: natively 0.568, 0.582 and 0.609 s clear (0.645, 0.658, 0.705 overcast; 0.557, 0.567, 0.602 without limits); in WASM 0.698, 0.704 and 0.741 s (0.804, 0.813, 0.858; 0.677, 0.692, 0.722). Measured again once parallel strings' window ends were weighed exactly and #1002 and #1010 merged: every row within 0.03 s of the table, and the climb 5 to 7 % over none (natively 0.580 against 0.609 s clear, 0.664 against 0.702 overcast; in WASM 0.698 against 0.742, 0.828 against 0.883). Soiling and the input limit now miss 0.5 s by a tenth or so in WASM on one thread, and meet it natively; #999's Workers divide them further.

  Each loss's error on the profile's plant, against the exact model's record (`crates/scene/src/tests/profile_year.rs`), relative to the energy of what holds it: every string, input, inverter and loss of the clear and the limited year within 6e-10; overcast, every string and input within 7e-7, the AC within 2.2e-7, the plant's mismatch loss within 4.6e-5, and a module's energy and losses within 8.0e-4, where its string's two peaks all but tie and the point takes the other one, parting the watts otherwise among its modules.

**(amended 2026-12-02, #1009)** *One shading table for all results Workers.*

- *What #999's Workers cost.* Not the table's copy: its trace. One WASM engine at #991's cap held 117.6 MiB after its trace for a table of 13.9 MB, and 10.4 MiB for 1.14 MB on the profile's plant; the rest is what the trace allocated on its way, its lists of what to trace (every module at every sky node) among it, and WASM memory never shrinks. Every engine traced the whole table, the thirteenth being the instant's.
- *Held packed.* Nine cells in ten are lit (92 % at the cap, 97 % on the profile's plant), and a shadow covers neighbours alike. A row is its runs, a cover and how many substrings in a row have it, up to its last shaded one; a row that would pack no shorter is held as it is, so none takes more than its cells; a lit row takes no bytes. The cap's table is 271 kB and the profile's 88 kB, a fiftieth and a thirteenth. Readers take a row, or its cells over some substrings, into a buffer of their own, and nothing unpacks the table whole. A year reads it as fast as before: a June at the cap took 6.59 s in WASM dense and 6.58 s packed, before the saving below.
- *Traced row by row,* with no list of what to trace: an engine's WASM memory after its trace at the cap is 3.7 MiB, what its scene alone takes.
- *Shares by sky node.* A share is every nth node of the grid from its own first, so the shares of one count weigh alike. Each is traced by an engine of its own, off whatever table that engine held: a kept cell is copied only where a trace would find it again, so the shares are the same bytes whoever traced them. The shares of one, two, four and twelve are the table one engine traces alone, and an engine handed them traces nothing and answers the same year, to the byte, natively and through the handle, by test (`crates/scene/src/tests/trace_parts.rs`, `packages/scene/table-shares.test.ts`). The table as bytes is its shares one after the other in any order, each under the hash of what shading reads of the scene, so the page joins them without an engine.
- *Once per edit.* After every step the page has the table traced once and hands it to every Worker (`results/table.ts`). The instant's Worker tries first, and stops once it has traced 33,120 cells, a module at a node: four modules' worth, 21 ms on the profile's plant and 0.25 s at the cap, of whole traces of 330,540 and 4,324,140 cells. Within that it has traced the whole table and keeps it, which is every small edit: a module moved retraces itself. Past it, each of the year's Workers traces its share and the page joins them. An instant after a small edit so waits for no month under way, which a cancel lets run to its end (#999). An edit with more to trace does wait for it: its shares queue behind the months the year's Workers are in, a June of 0.3 s on the profile's plant and 1.6 s at the cap, where under #999 the instant's Worker began its own trace at once and took 32 s over it. By test at one, two, four and twelve Workers (`apps/home/web/src/lib/results/table.test.ts`): the cells the Workers trace together are those one engine traces, at first and after an edit; no Worker's year traces; and the year, the instant and the maps are the page's own engine's.
- *A year's `traced`* now tells whether the table was traced again since the year before it: no Worker's own year traces. A Worker that was not handed its scene's table still traces it within its year, exact and slower; the bench counts such parts, and there are none.
- *Kept across sessions* as before: the table once and each Worker's years in IndexedDB. An unchanged plant opens with no cell traced, by test.
- *SharedArrayBuffer: not used, no COOP or COEP.*
  - It cannot hold under Home Assistant's ingress. There Home is a frame of HA's frontend, and a frame is cross-origin isolated only where its top document is: HA's, whose headers are not Home's to set. Measured in Chromium 158: a page sent with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` is isolated and posts a `SharedArrayBuffer` to a Worker; the same page framed by a parent without them is not, and `SharedArrayBuffer` is not defined in it; framed by a parent that sends them too, it is again. So under ingress the unshared path would be the only one, and has to be good by itself.
  - What sharing could still save is each further Worker's packed copy: 12 × 271 kB = 3.3 MB at the cap with twelve Workers, 1.1 MB on the profile's plant.
  - One WASM memory shared by the Workers' instances would also need `std` built with atomics, which the pinned toolchain's `wasm32-unknown-unknown` is not (`rustc --print cfg`): a nightly `build-std`.
- *An exact saving the cap showed.* A unit's kept year hangs on the occluders a step may trace it against (#998). Finding them read the module's face and the occluder's ball anew at every one of the module's edge nodes; they are read once a pair now, and each node's ray once a module. At the cap a June with everything kept took 5.26 s of a fresh one's 6.62 s in WASM; it now takes 0.23 s, and a fresh one 1.60 s. Natively a kept June goes from 1.33 s to 0.20 s and a fresh one from 2.37 s to 1.23 s. The same occluders, so the same keys.
- *Measured* (`bun run bench:workers <count> cold` and `<count> 512`: one session through the page's service from nothing kept, in headless Chromium on this host, 18 cores, other work running beside it; the profile's rows the median of 3, the cap's one sample; before → after). The first instant is the table's first trace. WASM memory is every Worker's, the instant's too, and the page's engine's.

  | Plant, Workers | First instant, s | Cold year, s | WASM memory, MiB | Renderer peak, MiB |
  | --- | --- | --- | --- | --- |
  | Profile, 2 | 0.23 → 0.19 | 1.72 → 1.70 | 45 → 32 | 239 → 228 |
  | Profile, 4 | 0.25 → 0.16 | 1.06 → 1.09 | 76 → 45 | 275 → 249 |
  | Profile, 12 | 0.34 → 0.14 | 0.79 → 0.53 | 199 → 101 | 411 → 336 |
  | Cap, 2 | 34.0 → 17.7 | 74.2 → 29.3 | 383 → 140 | 513 → 356 |
  | Cap, 4 | 35.2 → 9.0 | 57.3 → 16.7 | 628 → 157 | 731 → 406 |
  | Cap, 12 | 55.2 → 4.6 | 70.2 → 8.6 | 1,609 → 226 | 1,569 → 510 |

  Before the unit's casters were found faster, the cap's cold year was 57.1, 31.4 and 14.9 s.
- *What still grows with the Workers.* At the cap each further Worker adds 8.6 MiB of WASM memory, against 123 MiB before, and the renderer's peak 15 MiB, against 106. One engine read stage by stage at the cap: 1.1 MiB fresh, 3.7 MiB with the scene loaded, the same with the table handed, 9.1 MiB once the run is parsed and no month run (7.4 MiB on the profile's plant, from 1.7), 19.1 MiB after June. So a Worker's own 8 MiB are its engine's scene, 2.6 MiB, and the run, 5.4 MiB, whose year of weather each parses whole to run its months; the table is 0.27 MB of it. The units' kept years, some 100 MiB at the cap, are shared out by month and do not grow with the count. Page memory at the cap therefore still grows with the Worker count, by a fourteenth of what it did.
- *Not built here.* The run's weather handed to each Worker by its months alone (#1010, below: it takes 4.9 MiB a Worker on the profile's plant and 2.0 MiB at the cap, where part of these 5.4 MiB turned out to be a part's own, weather or none). The trace at the cap is still 32 s on one thread in WASM, divided by the Workers: 4.6 s at twelve.

**(amended 2026-12-02, #1010)** *Each results Worker holds only its months' weather.*

- *The cut.* The page cuts the run by UTC month into twelve texts (`results/months.ts`, `cut`): the run with that month's weather alone, each sample stamped as the whole run stamps it. A Worker is sent the texts of its own months, each again only where it changed, and its engine parses one month at a time. No engine call changed: a year's part already ran its month's samples alone and kept them under their own hash, so the parts, the merged year and what IndexedDB keeps are the same bytes. By test over 1, 2, 4 and 12 Workers on a year of many samples a month at a step no month is a whole number of (`apps/home/web/src/lib/results/cut.test.ts`), beside #1009's.
- *Weather that is not cut.* Columns of unequal length, a step or start that is no whole second, or a field the cut does not know: every month is handed the run whole, so the engine reads or refuses it as before. A month whose samples other months part, in weather of more than a year, is handed all from its first to its last; the engine runs the month's alone. A month without a sample is a run of no weather.
- *The instant's Worker* is sent no run: an instant is its own weather. The maps still take the year whole there: they bin it sample by sample in its order, so months binned apart would not add to the same bits, and it is one Worker whatever the count.
- *Measured* as #1009's rows, on the tip with #1003, before → after:

  | Plant, Workers | Cold year, s | WASM memory, MiB | Renderer peak, MiB |
  | --- | --- | --- | --- |
  | Profile, 2 | 1.82 → 1.63 | 32 → 23 | 227 → 208 |
  | Profile, 4 | 1.32 → 0.89 | 45 → 27 | 248 → 216 |
  | Profile, 12 | 0.87 → 0.48 | 101 → 43 | 333 → 252 |
  | Cap, 2 | 30.3 → 28.1 | 140 → 135 | 340 → 350 |
  | Cap, 4 | 17.3 → 16.0 | 157 → 146 | 405 → 378 |
  | Cap, 12 | 10.6 → 8.0 | 217 → 192 | 507 → 446 |

  Memory is the result: a further Worker, from 2 to 12, adds 2.0 MiB of WASM memory on the profile's plant, from 6.9, and 5.7 MiB at the cap, from 7.7; of the renderer's peak 4.4 MiB, from 10.6, and 9.6 MiB, from 16.7. The years are within this host's noise, other work running beside both runs: the before column itself ran slower than #1009's after rows of an hour earlier (0.87 s against 0.53 s for the profile's plant at 12). A changed DC cable over 2 Workers takes 0.11 s, from 0.26 s, though each month's text is now parsed for itself: every month's part used to build the whole year's samples to keep its own.
- *Kept across sessions* as before: a month's samples hash as they did, so its kept years are found again. A session opened on what IndexedDB kept reaches its year in 0.10 s over 12 Workers on the profile's plant, against 0.48 s with nothing kept, and traces no cell, by test.
- *What a Worker still holds,* one engine read stage by stage, handed the table and June's weather: on the profile's plant 3.0 MiB after its June, 0.9 MiB of it June's kept years (7.9 MiB before the cut); at the cap 16.7 MiB, 10.8 MiB of it June's kept years (19.1 MiB before). The cap's 5.9 MiB beside the years are the engine's own: 1.1 MiB fresh, 2.6 MiB its scene, and 2.1 MiB that a part takes even with no weather to run (the table handed adds nothing before it). So page memory at the cap still grows with the Worker count, by each Worker's engine and what a part takes of it; the run's weather no longer adds to it.

**(amended 2026-12-02, #911 review)** *A clear year under the scene's sky against the open sky's* (story 105), measured again on the plant path after #995 retired `pv`'s test: `bun run bench:year "plan: clear year"`, natively, the profile's plant on a fresh plan, nothing kept, median of 3.

| Clear year | ms | Against the open sky |
| --- | --- | --- |
| The scene's sky, its table traced in the year | 610 | 2.2× |
| The scene's sky, its table traced before it | 451 | 1.65× |
| The open sky, no occluder | 274 | 1× |

The year itself keeps within twice the open sky's. The trace a fresh plan needs takes it past that, which only the first year after opening pays: every later year runs on the kept table (#998), and an opened plant on the stored one (#999).

**(amended 2026-12-02, spec #1038)** *The Ertrag level read against the optimal plane* (owner). A north module read small losses and a low yield, and nothing said why: the chain starts at the light on its own plane (ADR 17). It supersedes #1000's *Loss per module* tint and legend, and #1001's scale and legend, above.

- *The optimal plane* is `pv`'s: the tilt and azimuth with the most open-sky Perez irradiation over the typical year at the location, at the model's albedo, with no horizon and no scene. Found once per location and typical year and kept. Not the plant's best module: that moves with every edit, and a north-only plant's would read 100 %.
- *Plane loss.* A module's is what the start of its chain is less than the optimal plane's irradiation on its datasheet watts, as a share; a plant's, an inverter's or a micro-inverter's is the same over its modules, each by its nameplate watts. It stands before the chain and is none of its losses: no loss id is added and no share in any chain moves. One less the plane loss, times the chain's factors, is the yield over the optimal plane's.
- *Where it reads.* A line above the losses of a picked module's page and above each chain of the diagram, "Ausrichtung", in per cent "gegenüber optimal".
- *The year's answer* gains the optimal plane (tilt, azimuth, kWh/m² a year) and nothing else: each plane loss follows from a chain's start, which the answer carries. A field added to the published contract; none moves.
- *An instant's answer* gains `modules` `{id, power}`: each module's DC watts at the operating point, the figure a year's run tallies per module at every step, under its scene id. A module that carries no power is absent. None of the fields above moves.
- *One scale.* From 0 to the optimal plane's irradiation, for faces and modules, on the results' one ramp, unchanged. A sample is its irradiation over the optimal plane's. A module is its year's energy at the end of its chain (AC where the inverter is typed, else DC), the page's "Ertrag im Jahr", over its nameplate watts times the optimal plane's irradiation. Both are held to 0..1. So a colour is a share of the best the site offers and compares between plants. A module reads a few per cent darker than the face under it, by its glass, temperature and mismatch, and darker still under a clipping inverter. The spread of the scene no longer fills the ramp; the figures on the modules (ADR 35) tell near modules apart. The Module filter's map takes the same scale.
- *One legend.* "Ertrag gegenüber optimal", the ramp from 0 to 100 %; under the pointer a face's sample reads kWh/m² a year and its share, a module kWh/kWp a year and its share. "Verlust je Modul" goes; the grey and its "erzeugt nichts" stay.
- *The map blended.* A map is drawn blended between the samples of one face, never across a face's edge nor into an empty sample, and the pointer reads the same blend. The grid stays at 0.5 m.
- *A picked module's page.* A loss of nothing reads "0 kWh" with no sign, one under 0.5 kWh "< 1 kWh"; a loss the plant computes keeps its row on every module, so two modules' pages compare row by row.

## Open

- **Run time** (spec #911). Measured (2026-12-02, #996, #998, #999, #1007, #1008 and #1009, above). On one thread every ceiling holds but soiling's and the MPPT limits' 0.5 s in WASM: 0.56 s and 0.60 s since #1008 (2.6 s and 3.3 s before it), natively 0.44 s and 0.48 s. Over #999's Workers, measured over #1007's solver with #1000, 12 Workers bring soiling to 0.41 s and leave the MPPT limit at 0.52 s, and a year with nothing kept is faster at 8 Workers than at 12; their profile is to be measured again over #1008's solver. A session with nothing kept reaches its year in 0.53 s on the profile's plant and in 8.6 s at #991's cap over 12 Workers (#1009), where it took 70 s; the cap's trace is 4.6 s of it (#1006).
- A map grid finer than 0.5 m (spec #1038): blended first; a finer grid only by a benchmark against the sample cap.

## Considered options

- **A second, faster model for the views.** Rejected: its numbers would differ from the yield's.
- **An hourly preview before the quarter-hour year** (2026-12-01). Rejected: two numbers for one plant, the second model again.
- **The year's run in the core, served to the browser** (2026-12-01). Rejected: it could not read an unsaved scene, and the smallest boards have no time for it.
- **A scale per face** (2026-12-01). Rejected: a north face would read as bright as a south one.
- **`rayon` in the browser** (2026-12-01). Rejected: it needs shared memory and cross-origin isolation headers; months over Workers need neither.
- **The shading table in a `SharedArrayBuffer`** (2026-12-02, #1009). Rejected: a frame under Home Assistant's ingress is never cross-origin isolated, and packed, a copy per Worker is 271 kB at #991's cap.
- **One Worker that owns the table and answers each month's reads of it** (2026-12-02, #1009). Not built: a month reads some 150 to 850 of the grid's 8,280 nodes, but a unit's key and its sky views read every row, so the owner would have to make those too; packed, the whole table is no larger than a month's rows were.

## Consequences

A year's run keeps numbers per module and per face, so what it stores grows with the plant. The browser keeps each input's DC power per step, in memory and in IndexedDB.
