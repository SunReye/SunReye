# PV model

How `Plan::at(location, weather, horizon)` turns one weather instant into watts per string, MPPT input and inverter. Decisions: ADR 17 (model), ADR 20 (scene and shade), ADR 34 (the plan and the plant of primitives). Code: `crates/pv/src`.

The model is pure: no I/O, no clock, no state between calls. One call is one instant.

## Inputs

| Input | Holds | From |
| --- | --- | --- |
| `Location` | Latitude, longitude, given to each call: no part of a plant | The plant's location |
| `PlantInverter` | Its device and its MPPT inputs' windows (`limits`, optional), its AC side if typed; a string names its inverter and input | The inverter type or profile (ADR 5, 27) |
| `PlantString` | Placed modules in series, or a count of like modules on a plane, and a loss in % | The saved document, else the string by form |
| `PlantModule` | A module type, a plane (tilt, azimuth) and a place (centre, orientation) when a scene places it | The scene's modules |
| `ModuleType` | Vmp, Imp, Voc, Isc, voltage and current coefficients, width, height, bypass diodes | The module type |
| `Plant::occluders` | Triangles, spheres, upright cylinders, upright cones, in the frame of the modules' places | The scene's shading, and the neighbours (ADR 33) |
| `Weather` | Unix time, GHI, DNI, DHI in W/m², air temperature, wind if known | A weather forecast, archive weather, or `clear_weather` |

Azimuths: 0 = south, −90 = east, 90 = west. Points: metres east, north, up.

A string entered by form has one plane and no places, so nothing shades it. A scene gives each module its roof face's plane and its place, whatever the form says.

**Scene to occluders.** Every face of a block, roof, chimney, box and hedge becomes a fan of triangles. A broadleaf is a trunk cylinder under a sphere, a conifer a trunk under a cone, a pole and a carport post a cylinder. Ground surfaces, fences, openings and roof windows cast nothing.

## Stages

```mermaid
flowchart LR
  w[Weather] --> sun[Sun position]
  sun --> poa[Per module: irradiance on its plane]
  sun --> shade[Per module: shaded substrings]
  occ[Occluders] --> shade
  poa --> sub[Per substring: circuit]
  shade --> sub
  fit[Per module type: datasheet fit] --> sub
  sub --> curve[Per string: curve]
  curve --> mppt[Per MPPT input: operating point]
  mppt --> inv[Per inverter: sum]
```

1. **Sun position** (`sun.rs`). Meeus's low-precision coordinates give zenith and azimuth from the time and the location: geometric, unrefracted. Everything below needs the sun's direction.
2. **Transposition: irradiance on the plane** (`perez.rs`), per module. Perez 1990 splits GHI, DNI and DHI into beam, sky diffuse and ground diffuse (albedo 0.25) on the module's plane, and the sky diffuse into its circumsolar part and the rest, which a sky view scales (below). Weather sources deliver plain irradiance, so any source fits (ADR 17).
3. **Incidence loss** (`module.rs`). Martin and Ruiz on the beam; a constant 0.95 on diffuse. Glass reflects more at flat angles.
4. **Cell temperature** (`temperature.rs`). Faiman with wind, the NOCT rise without, from the irradiance on the plane, its beam unshaded and its sky diffuse by its plane's view above the horizon alone: shade sets no modules apart by temperature. Heat lowers voltage.
5. **Shade** (`shade.rs`), per placed module with beam or circumsolar light on its front. See below.
6. **Datasheet fit** (`diode.rs`), per module type, once when the plan is compiled. De Soto's five parameters at standard test conditions, by Newton's method on the datasheet, as pvlib's `fit_desoto`. A datasheet that fits no circuit yields a string of 0 W.
7. **Substring circuit** (`diode.rs`). The fitted circuit moved to the substring's effective irradiance and the cell temperature, split into equal substrings, as pvlib's `calcparams_desoto`. A lit substring sees beam and diffuse, a shaded one diffuse without its circumsolar part, one without light none. Each takes the sky diffuse by its own sky view. A string's substrings at one cell temperature within 2 % above the dimmest of them in effective irradiance share one circuit at their mean irradiance, which keeps their summed photocurrent and shunt conductance.
8. **String curve** (`string.rs`). Equal substrings are grouped. The string's voltage at a current is the sum of its substrings' voltages, each from its single-diode equation by Newton's method and held at −0.5 V once its bypass diode conducts. The curve is solved at a few currents (#1008): five spread from zero to its highest photocurrent, each circuit's knees at 0.86 to 1.0 of its photocurrent and where its bypass diode takes over, and each bounded optimizer's knees. Between them its plain substrings' volts are linear. The string's loss scales its current.
9. **Optimizers** (`optimizer.rs`, `string.rs`). An optimizer's one, two or four modules are taken out of the series: their peak, found on their own curve, times its type's efficiency, is delivered at any string current, so it adds power ÷ current volts. Modules in series share one curve and one peak; tracked, each has its own and their peaks add. The volts it adds stop at its maximum output voltage, and for one that only bucks at its modules' voltage at their peak; past its maximum output current it is bypassed and adds none. `pv` holds no optimizer of its own: ADR 17's, 99 % with no limits, is a type the core hands a string without placed modules that has an optimized count and no type.
10. **Operating point** (`mppt.rs`), per MPPT input. Parallel strings share one voltage and their currents add. The peak is read off the solved points (#1008): a lone string's watts peak in closed form on one segment in the current; plain parallel strings' summed current is linear between their merged points, and their watts peak in closed form on one segment in the voltage. The winner is climbed on the exact curve, Newton's method on the power's slope with a secant where a step strays, and the best point landed on is kept. Parallel strings' window ends are weighed on their exact currents beside it. Strings in parallel with an optimizer among them are searched on their exact curves instead: the power is tried at every string's 128 sample voltages and the window's ends, and each local peak refined. Shade makes several peaks, which is why every segment is read; two peaks within a few parts in a thousand may still go the other way.
11. **MPPT window** (`mppt.rs`). Without limits nothing is capped. With them: an open-circuit voltage under the window's bottom or the start voltage yields nothing; the search stays inside the window; the current is capped at the input's maximum.
12. **Shares and sum** (`string.rs`, `inverter.rs`). An input's power is split among its strings by their modelled current at the operating point. An inverter is the sum of its inputs. The AC rating is not applied here: the solar forecast caps, so the learner sees what a clipped hour would have produced (ADR 17).
13. **Micro-inverters and AC circuits** (`micro_inverter.rs`, `ac_circuit.rs`), plant only. A micro-inverter's modules, each tracked on its own input or all in series on its first, form a string of no loss that its input tracks as stages 10 and 11 do, within the input's window, start voltage and current limit. Its inputs' watts add, and its AC side is the inverter's PVWatts curve (`AcSide::output`) at its efficiency, capped at its AC rating. An AC circuit sums its micro-inverters' AC watts; one on no circuit carries none.

## The plan

The stages run over a flat plan (ADR 34, `plan.rs`): the plant compiled once into nodes of seven kinds, module, optimizer, string, MPPT input, inverter, micro-inverter and AC circuit, each after those it reads. A step walks them once. A module hands up its substrings' light, an optimizer its modules' light and their peak behind it, a string its curve, an input finds its operating point and hands it back down to its strings, and an inverter sums its inputs; a micro-inverter tracks its modules' light and hands its AC watts to its AC circuit, which sums them. A plant of primitives (`plant.rs`) is the one entry onto it: placed modules, optimizers that name them with their type, strings that name them or count like modules on a plane, inverters by device, micro-inverters that name their modules with their type, and AC circuits that name their micro-inverters. `Plan::compile(plant)` holds each kind's checks as warnings and answers the plant's power at any location and weather. It also reads what the scene takes of each string's light (#991): `Plan::beam_shade` each substring's share in beam shade under a sun, `Plan::sky_views` each substring's sky view, and `Plan::trace` the shading table they are laid over. The plan keeps that table and the views laid over it under the last horizon (#994): `Plan::recompile(plant)` compiles an edited plant and keeps both, so only a change to what shading reads traces again, and only a new horizon lays the views again. `Plan::at(location, weather, horizon)` looks the beam's shade up in the kept table and lays the views, as a year's step does; `Plan::traced_at` traces it at the sun. Every module is read where it is drawn, 2 cm over its sheet. The engine (ADR 30) compiles its scene, and the neighbours the host hands it (`Engine::surround`, never saved), into that plant (`Engine::plant`), keeps its plan between calls, and answers its power at an instant through `Engine::results` and a year's through `Engine::year`.

## A year's run

`Plan::year` runs the model at each weather sample, its shade looked up in the plan's shading table, and holds its watts for `step` seconds: energy in Wh for every string, MPPT input and inverter, by UTC month and over the run. Months are UTC because the crate knows no time zone; at a half-hour step the plant-local boundary moves only night hours. A sample with no irradiance is skipped. Strings sum to their input and inputs to their inverter, as each instant's results do.

An inverter with an AC side, its inverter type's AC rating and European weighted efficiency, also gets its AC energy and the energy its rating clipped. Each sample's DC watts pass pvlib's `inverter.pvwatts`: the type's efficiency is the nominal one and its rating over that efficiency the DC rating, so efficiency falls at part load; AC watts above the rating are clipped. AC and clipped energy sum to the curve's output. Without an AC side an inverter reports neither, and nothing on the DC side changes with one (ADR 17).

`Plan::year(location, &PlantRun, weather, step) -> PlantYear` runs the same steps over the plan's kept table and views: energy per string, MPPT input and inverter, each typed inverter's AC and clipped energy, each micro-inverter's DC and AC energy, each AC circuit's, and the loss chain per inverter, per micro-inverter and for the plant, in the plant's order. `PlantRun` carries the horizon, soiling and the cables, by the plant's strings and inverters. A micro-inverter's chain ends at its AC rating; the plant's chain is the sum of every inverter's and micro-inverter's over the losses they all have. A year's totals are its months summed in calendar order, so runs over its months add up to the same total. `traced` says whether the run traced the table.

`Engine::year(&YearRun)` (`crates/scene/src/results.rs`) is that run under scene ids: the location, the weather as columns at a fixed step from a start instant, an optional horizon, soiling, DC cables by string id and AC cables by device, and an optional module warranty for each year's yield. It answers `YearResults`, strings by id, inputs and inverters by device, micro-inverters and AC circuits by id, and the plant's chain with each loss's English and German name, or a refusal naming its code and ids (`unknown_id`, `invalid_number`).

### Each module's year

A year's run also keeps a loss chain per module (ADR 37, #996, `module_year.rs`), with the steps of its inverter's or micro-inverter's chain, in `PlantYear.modules` by the plant's placed modules.

- **Its own losses**, horizon to temperature, are read off its substrings: its light at each optical stage, and each substring at its circuit's own maximum power point at 25 °C and at its cells' temperature. Substrings merged into one circuit (stage 9) each take that circuit's figure, so the modules add up to the string's tally.
- **String loss** is its own: what its string's loss leaves of its own peak.
- **Mismatch** is exact: its own peak less what it delivers at its input's peak free of limits. That is its string's watts there, split by each module's share of the string's voltage at the string's current. A module behind an optimizer takes its optimizer's voltage by its own peak's share. A bypassed module's share is negative: it dissipates at its diodes.
- **The losses after mismatch** are each split by what a module carries into them, in the string, input or inverter they arise in. MPPT limits: its share of its string's voltage at the operating point. DC cable: its string's cable's factor. Inverter, clipping and AC cable: its inverter's factor at each stage.

So a module's losses sum to its whole loss, and the modules' sum to their chains', loss by loss (`crates/scene/src/tests/module_results.rs`). `Engine::year` answers them per module under its scene id, without months: its energy, and its loss by each id its chain has. An unwired module, or one on what carries no power, delivers 0 and has no loss. A typed string's counted modules have no id and are not listed.

### Kept between runs

A plan keeps each unit's year from its last run (ADR 37, #998, `kept.rs`), so a run after an edit computes afresh only what the edit changed, and answers to the bit what a run with nothing kept answers.

- **A unit** is an MPPT input, its strings and their modules and optimizers, or a micro-inverter. Its year (`unit_year.rs`) is each lit sample's voltage, watts and free watts before the cables, its strings' watts and each module's share, and its strings' and modules' tallies by month.
- **Its key** hashes what it reads: its nodes by value, each module's datasheet in place of its index; its substrings' rows of the shading table and their sky views and warming; and the occluders a step may trace it against at the sun, those near a module under a sun in a cell of the grid whose corners disagree. Every unit's key also takes the location, the weather and its step, the horizon and the soiling.
- **After DC** a run is arithmetic over the units' kept samples: the cables, the inverter's curve, clipping, the AC cable and each module's share. A changed cable or warranty, or an inverter's AC rating or efficiency, reruns no unit.
- **Not kept:** soiling is on the light before the circuits, so it reruns every unit; an inverter type's MPPT limits rerun its inputs; a string's own loss reruns its input.
- `PlantYear.ran` names what the run computed afresh: inputs, micro-inverters, and modules it traced again. `Engine::year` holds it under scene ids, not in the answer across WASM.

### The shading table held and traced

The table (`shading.rs`, `shading/rows.rs`; ADR 37, #1009) holds each sky node's row packed: runs of a cover and how many substrings in a row have it, up to the row's last shaded one; a row that would pack no shorter is held as it is, and a wholly lit row takes no bytes. Every reader takes a row, or its cells over some substrings, into a buffer of its own, so the table is never unpacked whole. A step under a sun whose node and the four around it are wholly lit reads nothing.

- **Traced row by row.** A row is what the kept table holds of each module alike, then each module traced that the kept table lacks, or that a caster added or taken away may shade under that node's sun. A module without a place, or behind whose plane the sun stands, is lit and asks no caster. Nothing lists what to trace beforehand, so a trace holds one row beside the packed table.
- **A share** (`Plan::trace_part`, `Engine::trace_part`) is every nth node of the grid from its own first: its rows of the plant's table, read off the kept table where that is the plant's, traced otherwise, and the plan's own table left as it was. It stops with nothing once it has traced more cells, a module at a node, than it was let.
- **The table as bytes** is its shares, one after the other in any order, each under the hash of what shading reads of the plant. `Plan::keep` takes them where they are every share of one count for this plant, each row sound, and `Plan::kept_table` writes the table as its one share. Shares traced by engines that held different tables are the same bytes: a kept cell is copied only where a trace would find it again.

### What `pv-wasm` exports

Only the engine handle (ADR 30, `crates/pv-wasm`): `reserve` and `release` for the host's buffers, the editing and reading calls (`engine_open`, `engine_load`, `engine_save`, `engine_apply`, `engine_begin`, `engine_preview`, `engine_commit`, `engine_cancel`, `engine_undo`, `engine_redo`, `engine_read`, `engine_elements`, `engine_lines`, `engine_rectangle`, `engine_pick`, `engine_nearby`, `engine_kept_free`, `engine_landing`, `engine_unplaced`, `engine_hand`, `engine_inputs`, `engine_check`), and the results:

- `engine_results`: an instant (`latitude`, `longitude`, `unix`, `ghi`, `dni`, `dhi`, `temperature`, `wind`, optional `horizon`), answered by `Engine::results` under scene ids, in watts (#998).
- `engine_year`: a `YearRun`, answered by `Engine::year`.
- `engine_trace_part`: `{share, shares, atMost?}`, answered by `Engine::trace_part`: `{ok: {traced, cells}}` with the share's bytes after the header, `{ok: null}` past `atMost` cells, `invalid_number` for a share that is none of `shares` (#1009).
- `engine_surround`: the neighbours, each an id, its faces and whether it is shown, hidden or deleted; a deleted one shades nothing.
- `engine_maps`: a `MapRun` (`latitude`, `longitude`, `weather` as a year's run's, optional `horizon`), answered by `Engine::maps`: `{ok: {faces: [{id, origin, across, up, spacing, columns, rows, values: [byteOffset, count]}]}}`, each face's values `f32` after the header, NaN off the face.

`@sunreye/scene` types them as `Engine.results`, `Engine.year`, `Engine.maps` (each face's values a `Float32Array`), `Engine.tracePart` and `Engine.surround`. The WASM build answers within a relative 1e-8 of the native one: wasm32's `sin`, `exp` and `powf` are not glibc's to the last bit (`packages/pv-wasm/year.test.ts` against the native build's `fixtures/year.json`).

### Shading table

Which substrings a scene shades depends on the sun's direction, not on the date (ADR 17, `shading.rs`).

- The grid has a node every 2° of elevation, from the horizon to the zenith, and of azimuth, all round. It is the same at every location, so a sky view or a horizon can be laid over it.
- At each node, every placed module facing the sun is traced as below, and each of its substrings is stored with how much of it lies in shade, its shaded samples' weight out of 64, in layout order. Any shaded sample takes its beam. With no occluders or no placed module nothing is traced.
- A step reads the node nearest the sun; azimuths wrap at north. The sun below the horizon reads nothing.
- Where the four nodes around the sun disagree on a substring's beam, a shadow's edge crosses between them: each module with such a substring is traced at the sun itself, and the rest are looked up (#890).
- `refresh` compares what shading reads (the occluders; each module's size, bypass diodes, plane and place) with what the table was traced from, and retraces only what changed (#998). A module matched by all it holds keeps its column wherever it moved in the plant's order; a new or moved module is traced at every node. A changed occluder, an old or a new one, retraces only the cells, a module at a node, it may shade (`shade::may_shade`, the tracer's own bound). The table is the same to the bit as one traced afresh.
- The tests bound a string's energy at 0.1 % in a clear day and over a run against tracing every instant under the same sky views; the test scene reads under 0.0001 %. On the profile's plant a clear year reads at most 0.004 % off in a month and 0.000 % in the year. A shadow smaller than a cell, such as a ball far off, can fall between the nodes unseen, which a test pins. The nearest node alone moved a shade's edge by up to a node's half-width, about 4 minutes of sun: 3.1 % in a clear day, 0.34 % in a month on the profile's plant and up to 4.4 % in a winter month of the proof ([pv-proof.md](pv-proof.md)). Tracing where the nodes disagree costs a clear year about 4 % more. On the profile's plant a clear year on a fresh plan, its table traced first, costs 1.65× the open sky's, 2.2× with the trace in the year (2026-12-02, `bun run bench:year "plan: clear year"`).

`bun run bench:year plan` prints the plan's compile, the table's trace and the sky views, and the clear years under the scene's sky and the open one.

### Sky views

How much of the isotropic sky and its horizon band each substring sees (ADR 17, `sky_view.rs`).

- Over the shading table's grid, each node's band of elevation is weighted by its cosine onto the plane, and by the part of it above the horizon profile, if any. The view is the sum over the same sum under an open sky.
- A node is closed by the share of the substring the table holds in shade there: what hides the sun from part of it hides that patch of sky from that part. The view is so the substring's mean over its samples, as pvlib's along its strip. With no occluders nothing is closed.
- `Plan::sky_views(horizon)` refreshes the table and lays the views once; every instant of a run reads them.
- Each substring takes its exact view. Exact views give almost every substring a circuit of its own, and each costs a diode solve wherever the curve is read: a clear March instant of the profile's plant took 12 ms, against 0.46 ms under the open sky . Merging substrings alike at their mean irradiance (Substring circuit) keeps a clear year within twice the open sky's cost and each string's energy within 0.01 % of a circuit per substring, as measured on the layout path before it went (#995). Rounding views to 0.02 instead, as first built, moved it 0.06 %.
- An instant lays them: `Plan::at` looks the beam up in the table, `Plan::traced_at` traces it at the sun.

## A typical year and the cautious yield

`sunreye_pv::typical_year(years, step)` takes twenty or more whole UTC years of weather and keeps each calendar month whole from the past year whose daily global and direct normal irradiation and mean temperature are closest to all years' (weighted Finkelstein–Schafer statistic, ½, ¼, ¼, its distributions compared by value at every day of all years), restamped into 2001; 29 February is dropped. A sample that averages the step before its time is stamped at the step's middle, where the sun's mean position lies.

The archive is hourly, so the typical year is picked at the hour and then split: `split_hours(hourly, location, parts)` turns each hourly mean into `parts` equal steps stamped at their middles; the typical year takes two, half hours (ADR 17, amended for #1008).

- Global, direct normal and diffuse irradiance each take the shape of their Ineichen clear sky (`clear_sky.rs`) at the parts' middles, scaled so the parts' mean is the hour's: the hour's energy is kept, and a clear day's hourly means split back into its parts.
- In a sunrise or sunset hour the parts with the sun below the horizon get nothing.
- An hour whose clear sky is dark throughout, twilight in the archive, is spread evenly.
- Temperature and wind are held for the hour.

The split stays inside each hour, so the months picked are the same.

`irradiation(layout, weather, step)` is Perez on the layout's planes in Wh/m², weighted by each module's Vmp × Imp, without shade or electrics. `cautious(simulated, typical, years)` takes each past year's irradiation over the typical year's: P50 is the simulated typical year's energy itself, P90 = P50 × (1 − 1.2816 σ), σ the ratios' sample deviation. Its `basis` says how the figure was made: each past year's irradiation, the typical year's, and the ratios' mean and deviation; the mean moves neither figure.

`pv-wasm` no longer exposes them (ADR 17, amended 2026-12-01): the core makes the typical year for the rounded location (`Location::rounded`).

## How shade reaches the electrics

- A module has one substring per bypass diode: strips along its long side, side by side across its short side.
- Each substring has 27 sample points, 3 across its strip and 9 along it, edge to edge: the outer ones stand 0.1 mm inside its edges, so a shadow that ends on the line between two substrings takes only the one it covers. They weigh as the trapezoid rule: each edge row and column at half weight. From each a ray runs toward the sun.
- A ray that meets an occluder further than 1 µm away is blocked. The clearance keeps a module's own roof from shading it.
- A substring with any blocked sample loses its whole beam, as soon as the shadow reaches its edge: its most shaded cell limits its current. It loses the circumsolar part of its diffuse light too, from the same patch of sky, and keeps the rest by its sky view.
- The shaded substring's circuit has a lower photocurrent. In series with lit substrings it either drags the string's current down or is bypassed at −0.5 V. Both show on the string's curve as a step, and on the input's power as a second peak. The operating point takes whichever peak is higher inside the MPPT window.
- An optimized module keeps its shade to itself: only its own peak drops.

Per sun, `Casters` prepares each occluder once: a triangle's ray-dependent terms, and a bounding ball. Per module, it keeps only casters that could shade it: not behind it along the ray, not beside its rays, not on or behind its own plane. The bounds are conservative, so every sample meets the same casters as an exhaustive test.

## Irradiance maps

Each roof face's year of light in kWh/m² on a grid of samples (ADR 37, `map.rs`, `shade/sheet.rs`, `crates/scene/src/maps.rs`).

- The grid lies in the face's plane, its columns along the eave and its rows up the slope, 0.5 m square, over the overhang; a fixed face is a face too. A sample whose middle lies off the face, seen from above, is empty. Each sample is read 2 cm off the face, as a module is.
- The year is binned once per plane: each step's beam and circumsolar light by the node of the shading table's grid nearest its sun, where the horizon leaves the sun; the isotropic sky and the ground's light summed whole. A sample's irradiation is the beam of the nodes whose sun reaches it, the isotropic sky by its sky view, and the ground's light: what the year's run's light is on a substring there before the glass (the `diffuse_shading` stage). Where a step's horizon band takes more than the sky gives, the run floors its sky diffuse at nothing; the floor's share is added to every sample, so an unshaded sample reads the run's light exactly, horizon included (`irradiance_maps::an_unshaded_faces_map_reads_the_years_run_irradiation_on_its_plane`).
- A sample's sky view is its plane's over the grid, each node it is shaded at closed whole. A node behind the plane closes nothing, as the shading table shades no module there.
- Each node's shaded samples are found by the test a module's sample takes. Which samples are tested is found from the casters' shadows: a caster's part in front of the plane is cast along the ray onto it, and only the samples in the cells its shadow covers are tested; where the sun grazes the plane (cosine under 0.1) the samples are laid out square to the ray and the caster's outline finds them. Both are exact: the maps equal testing every sample against every caster, to the bit (`map::a_maps_points_found_by_shadow_read_as_tested_against_every_caster`).
- These bounds, as all of `pv`, use unfused arithmetic: wasm32 has no fused multiply-add, and `f64::mul_add` there is a call into software (below, *Cost*).
- A scene whose faces would take over 10,000 samples is coarsened alike: every face takes one wider spacing, the narrowest that keeps the scene within the cap.

## Validation

`crates/pv/fixtures/generate.py` writes golden values from pvlib 0.16.1. Each stage has its own fixture, so a failure names the stage.

| Fixture | Checks | Tolerance |
| --- | --- | --- |
| `sun.csv` | Sun position against NREL SPA | 0.02° |
| `perez.csv` | Beam, sky diffuse, ground diffuse on eight planes, every clearness bin | 1e-9 |
| `clearsky.csv` | `clear_sky` against Ineichen and Perez | 1e-9 |
| `desoto.csv` | The datasheet fit against `fit_desoto` | 1e-7 |
| `string.csv` | One string's power, voltage, current at its peak | 1e-6 |
| `input.csv` | Shade, optimizers, parallel strings and MPPT limits on one input | 1e-6 |
| `skyview.csv` | Sky views beside a long wall, between two, and at the foot of a row in a field of rows: closed forms and pvlib's 2D view factor | 0.002 |
| `estimate.csv` | The whole chain for the owner's wiring through a day | 0.1 % or 0.5 W |
| `proof.csv` | A year's run of the proof's four plants, two shaded in two dimensions ([pv-proof.md](pv-proof.md)) | 0.1 % a year and a month, shaded or not, and with the beam traced at every hour; sky views 0.001 |

pvlib knows no scene. Geometry is checked by hand-worked cases (`tests/shade.rs`, `roofing.rs`, `surroundings.rs`, `grid.rs`), and `tests/profile.rs` pins a whole scene's shaded substrings and input powers at nine instants, three more with optimizers and a binding current limit, and checks the bounds that rule casters out against testing every caster.

## Callers

`solar::estimates` in the core compiles each layout version's saved document into a plant through `crates/scene` (a form string the document lacks as a typed string, its stored optimized count as optimizers over unplaced modules), keeps one `Plan` for all versions (`Layouts::plan`, recompiled on a new version, so the shading table is traced again only for a scene other than the last one run) and reads each weather target by `Plan::traced_at`, on tokio's blocking pool (ADR 2). It serves the solar forecast, the corrections and their report, the per-string estimates (through the forecast) and the clear-sky index. The browser runs the same crate as WASM for the builder's results (ADR 37).

## Cost

Measured on the layout path, before it went (#995), by a profile that went with it; #996 profiles the plant path afresh. A plant like the owner's: 46 modules in three strings on two MPPT inputs, a saved scene with 39 occluders, a clear day at 15 minute instants, release profile (`opt-level = "s"`, fat LTO). Milliseconds per instant on the June day, 66 of 96 instants lit, by the names the profile prints; a dark instant costs nothing.

| Stage | Stages above | glibc | musl |
| --- | --- | --- | --- |
| sun position | 1 | 0.0003 | 0.0006 |
| transposition | 2 | 0.004 | 0.008 |
| shade | 5 | 0.05 | 0.19 |
| datasheet fit | 6 | 0.010 | 0.025 |
| rest of the curves | 3, 4, 7, 8, 9 | 0.05 | 0.06 |
| operating point | 10, 11, 12 | 0.35 | 0.40 |
| estimate | all | 0.46 | 0.68 |

What the cost is made of:

- **The operating point is diode solves.** Each power tried at a voltage inverts every string's curve, each inversion solves every group's diode a few times, and each solve is a few Newton steps with one exponential.
- **Allocation is negligible:** under 100 per instant, on either libc.
- **`mul_add` is a libm call where the target's baseline has no FMA:** x86-64 and WASM. glibc dispatches to the instruction at run time; musl computes it in software. arm64 has FMA in its baseline. So `pv` uses none (#998): plain arithmetic everywhere, the same bits in the core and the browser. That took a clear quarter-hour year on the profile's plant in WASM from 38.2 s to 32.5 s, its maps from 0.32 s to 0.10 s, and its trace natively from 0.65 s to 0.22 s; the pvlib proofs keep their bounds.
- **Shade is cheap only because of the bounds** above: without them it is 46 modules × 81 samples × 39 occluders.

- **An input's peak voltage is sought to 1e-8** (#998), not 1e-13: the flat peak fixes its power to about 1e-16 there. A clear year on the profile's plant natively went from 20.8 s to 17.5 s. A module's own peak current stays at 1e-13.

- **Fewer solved points per curve** (#1008): a few diode solves a string per step where 128 samples were, the peak read off them and climbed on the exact curve. ADR 37 has the times.

## The core's forecast issue

A solar forecast issue over today and two more days at quarter hours, 288 targets, on a saved document of 33 placed modules in three strings on two inputs under a tower (`cargo test -p sunreye-core --release solar::tests::bench -- --ignored --nocapture`), one thread of the development host: 2.1 s with the shading table traced, 0.46 s with it kept; the test process peaked at 15 MiB. Not under ADR 24's 0.5 CPU and 64 MB, which the host here cannot set for a test binary: at 0.5 CPU the first is about twice that, within ADR 38's 5 s, with little to spare.
