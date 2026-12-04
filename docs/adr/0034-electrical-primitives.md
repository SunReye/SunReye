# 34. Electrical primitives

Status: accepted (2026-11-26), amended (2026-11-29, 2026-11-30)

## Context

The layout (ADR 17) knows modules, strings, MPPT inputs and inverters, with an optimizer as a flag on a module. Micro-inverters, optimizers shared by two or four modules, meters and wallboxes have no place in it, and equipment markers (ADR 20) hang only inverters and batteries on a block's wall. Each new kind of device would bend the model. The owner wants modules, inverters, optimizers and micro-inverters as primitives with seams.

## Decision

**A plant is primitives joined at seams.**

```
Module ─┬─ (optimizer) ── String ─────── MPPT input ── Inverter ─┐
        └─ micro-inverter ── AC circuit ─────────────────────────┴─ AC side: meter, battery, grid
```

- Each kind has a type (its datasheet, as ADR 27's types) and instances with permanent ids (ADR 30).
- Two primitives connect only where their ports match. A port carries a DC curve (`IvCurve`) or an AC power (`AcPower`).

**One physics seam.** From the module to an inverter's AC output, every kind implements one seam in the Rust engine (`crates/pv`, ADR 30): its inputs in, a DC curve or an AC power out. A new kind plugs in by implementing the seam.
- The graph is compiled once into a flat plan. Curves pass up from the modules; the operating point passes back down.
- The battery, the meter and the grid are a separate dispatch, with state of its own.

**Optimizers and micro-inverters.** Each attaches to one, two or four modules, as its type says, and has its own id. It is checked against its datasheet's limits. It is shown as a marker on its modules, never placed on its own. Its type's data also says whether an optimizer bucks or bucks and boosts, and, for one serving several modules, whether their inputs run in series or each has its own MPP tracking.

**AC circuit.** Micro-inverters join an AC circuit, the AC side's counterpart of a string; the micro-inverter's type gives how many may share one. Strings and AC circuits sit side by side under Verdrahtung.

**Module and module field.** The module is the primitive: an id, on a roof face or in a rack field on the ground (ADR 35, *Racks*).
- Filling a face creates a module field (German UI: Modulfeld): a group edited with the same modes as any object (ADR 31), with overrides per module. It replaces the module grid.
- A module laid by Lay row, by a tap or a drag (ADR 31), joins the field on its face, which it creates where the face has none.
- Resizing a field lays its modules again within its new size.

**Equipment in the scene.** Inverters, batteries, meters and wallboxes are scene objects on a wall (a wall item, ADR 30) or on the ground. They are edited with the same modes and linked to their electrical instance. They replace ADR 20's equipment markers.

**(amended 2026-11-29, spec #910)** What the grilling settled; it closes every item this ADR left open.

**Built in four milestones.** A: modules, module fields on roof faces, strings, wiring, auto-stringing, the warnings and saving. B: optimizers, micro-inverters, AC circuits and the physics seam. C: equipment objects. D: rack fields and the railing carrier. The deploy held since #931 goes out after A. What the format needs for B to D is decided here, and built in A where a later arrival would migrate a stored document.

**Module field.** A plain group, no generator: one module type, the orientation a new module takes, and its modules, each with its own place and orientation. It stores no rectangle, no gap and no fill rule; its extent is read from its modules.
- *Its own kind.* A field is stored with its carrier and no centre: its modules' places say where it is, so it is no roof item in the format (ADR 30). On a roof face it follows the roof items' rules through edits.
- *Carrier.* A field names its carrier, a tagged member of the format from A on: a roof face, or a balcony's side (ADR 35). Only the roof face is built in A.
- *One per face.* The format allows several fields on a carrier; the editor keeps one per face, and so one module type per face.
- *Only while it holds modules.* The last module deleted takes its field in the same step. A module never leaves its field otherwise: Move keeps it in its face's plane (ADR 31).
- *Resize* fills what a handle pulled out gains and deletes the modules no longer wholly inside; every module that stays keeps its id, place, orientation and string. This replaces "lays its modules again" above, which would drop hand-placed modules.
- *Its module type* is set for all its modules at once, and refused (`mixed_module_type`) where one of its strings also runs through a field of another type.

**Strings.** The engine's document holds the strings: name, the inverter's device id, the MPPT input's number, loss, module type and the wiring order as module ids. The engine checks neither the device nor the input. The core's string rows are derived from the document on save; a count or plane a browser sends is never read.
- *Two ids.* A string has its scene id, for editing and undo, and the core's string id, which `pv.string.power` hangs on (ADR 17). The document carries no core id: it has a random key, and the core keeps the map from that key and a scene string id to its own string id. **(amended 2026-11-30, spec #910 review)** The host gives the key when it makes the document; the core gives a new one, the map copied, whenever it writes strings into a served document (*Written in*, below). Neither id is reused. For strings stored before the editor, the core records the map as it writes them into the document.
  - **(amended 2026-12-01, #985)** A layout answer carries the map of its document's key as `sceneStrings`, scene string id to the core's string id, so a live view reads a scene string's `pv.string.power` without the document holding a core id. It is left out where no scene string is mapped.
- *Without placed modules* a string takes a typed module count, tilt and azimuth: this is the layout form (ADR 17), on the Strings level. Strings stored before the editor are written into the document in that shape by the core when it serves a layout whose document lacks them; a layout without a document, as the live plant's since #931, is served an otherwise empty one that holds them. The first placed module wired into one makes it scene-wired from that layout version on: it keeps both ids, its input and its history, and its count and plane are then derived. A string is one or the other, never both; emptied of placed modules it has a count of 0, which may be typed again.
- *A new string* from a wire gesture is on no input, listed apart and warned of, until `set` assigns one. Only auto-stringing picks inputs.
- *Deleted,* a string unwires its modules.

**Types in the document.** The document carries its module types and its devices' inverter and battery types by value (ADR 27), so a builder without a core edits a whole plant. The core's module types stay the admin's library to pick from. **(amended 2026-11-30, spec #910 review)** A save adds nothing to the library: a document's types live in the document, and the core's row of a string carries its module type by value, the datasheet its forecast, corrections and warnings read (*Rows*, below). A library type a stored row still names is not deleted. For an inverter without a type the host hands its profile's limits (ADR 5) to the engine at load; they are not stored.

**New types.** An optimizer type and a micro-inverter type are types as ADR 27's, copied by value into the document. The catalogue's sheet format gains `optimizers` and `microInverters`; this repository bundles no entry.
- *Optimizer type:* maker, model, modules served (1, 2 or 4), maximum input voltage, input current and input power, maximum output voltage and current, buck or buck and boost, inputs in series or each tracked, efficiency.
- *Micro-inverter type:* maker, model, modules served, per input its MPPT window, start voltage, maximum voltage and maximum current, AC rating, efficiency, the most on one AC circuit.

**(amended 2026-12-04)** Home bundles optimizer and micro-inverter datasheets through the existing catalogue. The Modules level can also enter a module datasheet by hand using the shared type form. The existing `addType` operation validates all three kinds and copies them into the document.

**Ports.** Only structure refuses: the wrong signal, a second module type in a string, more modules on an optimizer or micro-inverter than its type serves. Every datasheet limit warns and never refuses, as the cold voltage does (ADR 35): the plant may already exist.

**Attaching.** `attach` (module ids, a type) groups the modules in the order given into devices of as many as the type serves, each with its own id. It is refused whole where the count leaves a remainder or a module already has a device. `delete` with a device's id removes it and leaves its modules.
- A string's wiring order stays a list of modules; an optimizer rides on its modules. Its modules all sit in one string, and wiring one wires them all.
- A module under a micro-inverter is in no string, and `wire` into one refuses it. `wire` into an AC circuit takes micro-inverter ids.
- *An AC circuit* is a name and its micro-inverters in order, joined to the plant's AC side with no device to name. Micro-inverters of different types may share one; the smallest "most on one circuit" among them is the limit that warns.

**Crates.** `crates/scene` depends on `crates/pv`; `pv` never imports the scene.
- Fit, fill and laying are geometry and live in `crates/scene`. `pv` keeps the electrics over plain data: types, sizing, warnings, the string cut and the physics. Its block scene, grids and equipment are deleted.
- The engine compiles its scene into `pv`'s plant input, as it hands over what shades (ADR 35).

**The physics seam.** A closed set of node kinds, compiled into the flat plan: module, optimizer, string, MPPT input, inverter, micro-inverter, AC circuit. Each gives its curve or power upward, its operating point downward, and its own checks. A new kind is one more variant.
- ADR 17's string model and `estimate` become the module, string, input and inverter kinds; the proof against pvlib keeps its bounds.
- *An optimizer* conserves power at its type's efficiency, bounded by its output voltage and current; one that only bucks lowers voltage and never raises it. This replaces ADR 17's fixed 1 %.
- *A micro-inverter* tracks each input, or its inputs in series, as its type says, within its window; its AC side is the inverter type's (ADR 17): the PVWatts curve at its efficiency, capped at its AC rating.
- *A string without placed modules* compiles to its count of like modules on its plane.
- *Checks,* all returned by one call over the plant. String: cold open-circuit voltage against the inverter's maximum. MPPT input: start voltage, the window hot and cold, summed current, unequal parallel counts, an input the inverter lacks, a string on no input. Optimizer and micro-inverter: their input limits. AC circuit: its count. The layout's answer keeps carrying the cold-voltage warning only (ADR 35).
  - **(amended 2026-11-29, #961)** *As built.* `Engine::check` returns the eight string and input checks (cold −10 °C, hot 70 °C cell), none refusing and each only where a type or a profile gives its limit; the optimizer, micro-inverter and AC-circuit checks wait for milestone B. A string on no inverter or no input is `on_no_input`. The Strings level shows each as one line beside its string or input, in German and English, and a string's reading carries its cold open-circuit voltage.
- **(amended 2026-11-30, #968)** *As built, under the plant as it is.* Four kinds: module, string, MPPT input and inverter.
  - *The input* is a plant as plain data: placed modules, strings that name them in wiring order or count like modules on a plane, and inverters by device with what is known of their limits and their AC side. Where it stands is given with the weather, since a scene does not know it.
  - *One call.* `Plan::compile` takes the plant once. The plan holds the warnings and answers each string's, MPPT input's and inverter's power under any weather; an inverter with an AC side answers its AC power too.
  - *Nothing is refused.* A string without its type, its plane or its modules, on no input, on an inverter the plant lacks or on an input its inverter lacks carries no power. An inverter that lists no inputs takes a string on any, uncapped (ADR 5).
  - *What a module hands up* is its substrings' light, not a curve: a string merges its modules' substrings before it solves them (ADR 17), so a curve per module would change the numbers. A module with ADR 17's optimizer hands up its own peak instead, until the optimizer is a kind.
  - *The operating point* comes down from the MPPT input, which tracks, to its strings as their share of its power.
  - *A layout* (ADR 17) compiles onto the same plan: `estimate`, the year's run, the shading table and the sky views are entries onto it, and answer the same to the bit. A year's run compiles once and adds its energy up flat. Its cables and its AC side stay the run's.
  - *The engine* compiles its scene whole for `Engine::plant`, with what shades, and without the occluders for `Engine::check`.

**DC-coupled battery.** Not in the graph. A battery belongs to the separate dispatch, and nothing is stored for one on an inverter's DC side until the EMS stage (ADR 27); a later member naming its inverter is additive.

**Equipment objects.** A kind (inverter, battery, meter, wallbox) and a device id the engine does not check; at most one object per device (`device_placed`). Each has its kind's usual size and is never resized. On a wall it hangs by ADR 35's rule and moves only along its wall; on the ground it moves and turns. The host hands the editor the plant's devices to offer. A string may name an inverter that has no object.
- *Wallbox and car place.* Independent objects that may name the same EVCC loadpoint (ADR 10). Neither needs the other, and nothing else is stored between them.

**Racks.** A rack field stands on a flat roof face or on level ground (ADR 35); "in a rack field on the ground" above is too narrow.

**(amended 2026-11-29, #959)** What strings in the document settled:
- *The format.* A string stores its name, its loss, and where set its device, input and module type; a scene-wired one its modules in wiring order, a typed one its count, tilt and azimuth. Loading refuses a string holding both, a module wired twice or not in the scene, and a type the document lacks. A module's place answers the string it is in; the wiring order is the string's alone. The devices' types are `inverterTypes` and `batteryTypes` by device id in the scene. The key is optional in the format, version 1: a document made before keys has none.
- *Ranges.* An input from 1, a loss from 0 to under 100 %, a count up to 65 535, a tilt from 0 to 90° and an azimuth from −180 to 180°, refused `invalid_number`. A scene-wired string's count, plane and type are its modules', refused `scene_wired` where `set` names them. Its plane is its first wired module's face's.
- *The key.* Home gives a new document one, and a draft restored from before keys gets one. The core gives one to a stored document without as it serves it, and refuses a document that holds strings but no key: no save after could name its key again.
- *Rows.* The core stores a row only for a string with a device, an input, a module type, a count over 0 and a plane; the others carry no row until they have them, keeping their core id. A row keeps the optimized count of the row in force with its id, else 0, until optimizers are primitives (milestone B). **(amended 2026-11-30, spec #910 review)** A row carries the string's module type by value, as the document holds it; the library is left as it is. It names a library type only where the row in force with its id named one and the datasheet is unchanged: a string stored before by-value types keeps naming the type it was stored with (ADR 17).
- *Written in.* A string stored before the editor is one in force under no map entry of the document's key. On serve the core writes it in as a typed string, mapped to its id, and stores the document so served in place, without a new version, so a second read serves the same. A keyed document written into takes a new key, its old key's map entries copied: an editor still open on the old key keeps its own counter, and the core issues no scene id under a key it holds. On save the document is stored as sent, since the editor keeps its own after Save, and such a string's row carries on beside the derived ones. One with an entry under the key that the document lacks was deleted.
- *The Strings level* colours each string by its place in id order; the colour is the editor's, not stored. An inverter's inputs come from its type in the document, else from its profile's limits as the host handed them, else 1 to 16.

**(amended 2026-11-30, spec #910 milestone B)** What ticketing milestone B settled.
- *A type's way in.* `addType` takes an optimizer or a micro-inverter type by value. The editor offers the catalogue's entries and a form to enter one by hand, since no entry is bundled.
- *Attaching and A's operations.* A micro-inverter attached to a wired module is refused (`module_wired`); unwire first. A module deleted, by Resize too, takes its optimizer or micro-inverter in the same step and leaves the device's other modules without one. Unwiring a module under an optimizer unwires all its modules. Auto-stringing and the count of modules in no string pass over modules under a micro-inverter.
- *The core's row* carries its string's optimizer type by value beside its optimized count, as it carries the module type. One type per row: the type of the string's first optimized module.
- *A string without placed modules* keeps the optimized count it was stored with, reckoned with a default optimizer type at 99 % efficiency and no limits, ADR 17's 1 %. `set` takes no optimizer for it. Scene-wired, its optimizers are its modules'.
- *Micro-inverters and the core.* An AC circuit names no device, so the core stores no row for it and its solar forecast leaves micro-inverters out. The engine's results and checks hold them; a core reading waits for a decision of its own. (2026-12-02, #995: the core's forecast model now reckons them, ADR 17's amendment; what series a micro-inverter's forecast is stored under is still to decide.)

**(amended 2026-11-30, #969)** *Optimizers as built.*
- *Refusals.* `attach` refuses a remainder `modules_left_over` naming the modules left over, a module with a device `module_has_device`, and a group whose modules sit in different strings, or some in none, `across_strings` naming the group. The codes name no device kind, so micro-inverters reuse them.
- *Changing a type.* `set` `optimizerType` on an optimizer takes another optimizer type serving as many modules; one serving another count is refused `modules_left_over`.
- *Auto-stringing* keeps an optimizer's modules together: a string ends short rather than split one.
- *Picking.* `pick` names a struck module's optimizer beside it; where the filter picks optimizers (Verdrahtung) the module's optimizer is picked. `elements` lists each optimizer and optimizer type, each its own building.
- *Load* refuses an optimizer whose type the document lacks or names a module it lacks (`unknown_id`), a module under two (`duplicate_id`), and one whose module count is not its type's or whose modules sit in different strings (`malformed_document`).
- *The form by hand* is a list of fields, each text, a number in its unit or one of its choices, and what makes the type of their values; the editor draws any such form, so a micro-inverter type is another form.

**(amended 2026-11-30, #971)** *Micro-inverters as built.*
- *The type:* `MicroInverterType { maker, model, makerCountry?, madeIn?, modulesServed (1|2|4), inputs, acRating, efficiency, maxOnCircuit }`, one `MicroInverterInput { mpptMinVoltage, mpptMaxVoltage, startVoltage, maxVoltage, maxCurrent }` per module served in `inputs`, whose count must equal `modulesServed`. Its series-or-tracked choice, `tracking`, came with the physics (#973). The sheet's `microInverters` entries are checked as the optimizers are.
- *Attach* reuses the optimizer's refusals and adds `module_wired` for a micro-inverter's wired module; a module has one device, so `module_has_device` holds across both kinds. `across_strings` is the optimizer's alone.
- *Wire* refuses a module under a micro-inverter `module_has_micro_inverter`, naming it. Auto-stringing and the editor's count of modules in no string pass over such modules.
- *`set` `microInverterType`* takes another micro-inverter type serving as many modules (`modules_left_over` otherwise), `wrong_kind` for an optimizer type.
- *Load* refuses what `attach` could not make, and a module under two devices of either kind (`duplicate_id`).
- *`pick`'s* hit carries `microInverter` beside `optimizer`; Verdrahtung picks it. `elements` lists `microInverterType` and `microInverter`.
- *The editor* draws a micro-inverter as a teal cube high on its panel, an optimizer an amber sphere low on it. The form by hand types the input block once, for each input.

**(amended 2026-11-30, #970)** *Optimizers in the physics, as built.*
- *The node.* An optimizer takes its modules' light and hands up their peak: in series one curve over all their substrings, tracked each module's own, the peaks added. Its string adds the peak times the type's efficiency at any current, as volts of power ÷ current, capped at the maximum output voltage, and for a type that only bucks at its modules' voltage at their peak; past its maximum output current it adds none, bypassed. Under bypass diodes a shaded substring is bypassed either way; series and tracked inputs part where a whole module is shaded, which in series is bypassed at its neighbour's current and tracked still gives its diffuse yield.
- *ADR 17's optimizer* is the type with 99 % and no limits, buck and boost, each module tracked. Its watts add up with the others' before the one division, so every layout without optimizer types answers as before to the bit.
- *The plant* names its optimizers with their types and their modules; its strings take an optimizer's modules together where the first stands. A layout's string carries one optimizer type for its optimized modules, grouped in order by as many as it serves.
- *Checks.* Per optimizer, by its first module's type: the cold open-circuit voltage on one input (all its modules in series, one tracked) over its maximum input voltage, the short-circuit current over its maximum input current, the modules' peak power over its maximum input power. They come after the inputs', in the plant's order. The engine names the optimizer's string first, then the optimizer; one on modules in no string names only itself and stands beside no string.
- *The core's row* carries the optimizer type as the datasheet's JSON, null where it has none (migration 45): a scene-wired string's count and type are derived from its document on every save, a typed string keeps its count and names none.
- *Not built.* A plant's typed string carries no optimized count: the document holds none for it, so the engine's results reckon it without optimizers while the core's forecast keeps its stored count.

**(amended 2026-11-30, #972)** *AC circuits as built.*
- *The format.* `acCircuits`, each `{ id, name, microInverters }`, skipped when empty: the document stays version 1. Loading refuses a blank name (`invalid_name`), a micro-inverter the document lacks (`unknown_id`), and one on two circuits or twice on one (`duplicate_id`).
- *Operations.* `addAcCircuit { name }` adds one, `set` `name` renames it, `delete` takes it out and unwires its micro-inverters, each one step. `wire` and `unwire` take module ids or micro-inverter ids, the first id saying which; an id of the other kind, or `into` naming the other wiring, is `wrong_kind`. `"new"` makes a circuit named "AC" and one past their number. A micro-inverter removed, by its module too, leaves its circuit, whose rest close up. The most on one circuit warns with the physics (#973) and never refuses.
- *Reading.* A circuit reads its name and micro-inverters; a micro-inverter its circuit; a module its micro-inverter beside its string, and an answer that attaches or detaches one names the module. `pick` names a struck module's micro-inverter's circuit; `elements` lists each circuit, its own building.
- *The editor.* In Wire a module under a micro-inverter stands for it: a tap or a drag selects the micro-inverter, and a selection holds modules or micro-inverters, never both (a tap on the other kind starts it over, a drag keeps to the kind it began on). The menu and the toolbar offer circuits for micro-inverters as they offer strings for modules. Circuits are tinted and their order drawn through their micro-inverters' modules, by their place in id order as strings are. The Strings level lists them after the strings, only where the plant has micro-inverters or circuits, with a row selecting those on none. A module under a micro-inverter is labelled with its circuit and place, or "Ohne AC-Kreis", and its page offers no string.

**(amended 2026-11-30, #973)** *Micro-inverters and AC circuits in the physics, as built.*
- *The type* gains `tracking`, `series` or `tracked`, required as the optimizer's `inputs` is: no document with a micro-inverter type had shipped. In series the inputs are one, whose limits the datasheet prints as the first input's; the form by hand types the block once either way.
- *The nodes.* A micro-inverter takes its modules' light; tracked, each module is a string of its own on its input, in series all are one string on the first input, each tracked as an MPPT input tracks, within its window, start voltage and current limit. Its inputs' watts add, and its AC side is the inverter's: the PVWatts curve at its efficiency, capped at its AC rating. An AC circuit sums its micro-inverters' AC watts. Both come after the inverters in the plan, so a plant of strings answers as before to the bit.
- *The plant* names its micro-inverters with their types and modules, and its AC circuits with their micro-inverters, by their places among its own. A micro-inverter on no circuit carries no power, as a string on no input. The results answer each micro-inverter's DC and AC watts and each circuit's AC watts, in the plant's order.
- *Checks*, after the optimizers', in the plant's order, by a micro-inverter's first module's type: one module's cold open-circuit voltage over the input's maximum voltage, its short-circuit current over the input's maximum current, its cold open-circuit voltage under the start voltage, its peak voltage at a 70 °C cell under the window and at −10 °C over it. Tracked, the tightest of its inputs' limits judges; in series all its modules on the first input. Then whether it is on a circuit, then each circuit's count against the smallest "most on one circuit" among its micro-inverters' types.
- *The engine* names a micro-inverter's check by its circuit, then itself, or itself alone on none; a circuit's count by the circuit. The Strings level shows each as one line beside its circuit, or beside the row of micro-inverters on none; micro-inverters alike over one limit by one figure make one line.
- *The layout's answer* in the core still carries the cold-voltage warning of its rows alone: micro-inverters have no row.

**(amended 2026-11-30, #974)** *Closing milestone B, as built.*
- *The flag is gone.* `pv::Module` has no `optimized`, and `pv` holds no fixed 99 %: a layout's string names its optimizers (`ModuleOptimizer`, a type and the modules of the string it serves), and the core groups a stored optimized count's first modules of a form string by what the type serves (`solar.rs`). The core hands ADR 17's optimizer, 99 % with no limits, as a type for a stored optimized count that names none. Every output is as before to the bit; the pvlib fixtures and the proof keep their bounds.
- *The results over WASM.* `engine_results` on the engine handle takes an instant (`latitude`, `longitude`, `unix`, `ghi`, `dni`, `dhi`, `temperature`, `wind`) and answers `Plan::compile(Engine::plant()).at(…)`: `strings`, `inputs` (inverter place, input, current, voltage, power), `inverters` (`dc`, `ac` or null), `microInverters` (`dc`, `ac`) and `acCircuits`, each in the plant's order. `@sunreye/scene` types it as `Engine.results(instant)`, and the warnings stay in `check`. It edits nothing and answers during a drag.
- *The benchmark house* (ADR 31) carries optimizers on its first string and micro-inverters on its west face, on one AC circuit; the benchmark reports `attach`, `wire: a circuit`, `check`, `plant` and `plan: compile`.
- *Labels.* A selected optimizer or micro-inverter says its type and how many modules it serves, an AC circuit picked on the Strings level, hung at its first micro-inverter's first module, how many micro-inverters it holds and their AC ratings' sum.
- *Before saving.* The browser's `check` and the core's save run one engine: a document with every kind passes the core as the browser saved it, and the string over its inverter's maximum voltage is told with the same figure by both. The core's answer still carries that warning alone.
- *What `#911` reads.* `Engine::plant()` (`crates/scene/src/plant.rs::of`) is the plant input, compiled by `Plan::compile` per call, and `Plan::at(location, &weather) -> Results` and `Plan::warnings()` are the answer. Not yet there: a year's run over a plant, the sky views and the horizon in `Plan::at` (it traces shade at the sun), the few centimetres a drawn module lies above its roof, and an optimized count for a typed string in the engine's plant. #994 built the first three (ADR 17, amended 2026-12-02): `Plan::year`, the kept table and views under a horizon in `Plan::at`, and every module read where it is drawn.

**(amended 2026-11-30, #910 milestone B review)** *What the review of milestone B changed.*
- *A type typed by hand* is held to what the catalogue holds an entry to, but its maker's seat: `addType` refuses an optimizer or micro-inverter type no datasheet prints, impossible or implausible (a fraction for %, kilowatts for watts), `invalid_number`. Loading a document still refuses only the impossible, so a saved document keeps opening.
- *The forecast compiles once.* (Replaced by ADR 17's amendment of 2026-12-02, #995: the core holds one plan for all versions, recompiled on a new one, and `LayoutPlan` is gone.)
- *An unreadable stored optimizer type*, another build's, is reckoned with ADR 17's optimizer as before, and the core warns of it once per stored string while it runs.
- *Optimizers on modules in no string* have a row of their own on the Strings level, after the modules in no string, counting them with the limits they are over beneath.
- *Micro-inverters alike* over one limit by one figure still make one line, which counts them and, beside a circuit, numbers them as the circuit orders them, as their labels do.

**(amended 2026-11-30, spec #910 milestone C)** What ticketing milestone C settled.
- *One object per device and kind.* "At most one object per device" above is too narrow: a hybrid inverter is one device with a battery, and each may stand in the scene. `device_placed` refuses a second object of the same kind for a device.
- *Every kind hangs alike.* A meter and a wallbox on a wall hang by ADR 35's rule as an inverter and a battery do, outside the wall. Nothing is stored for an object behind its wall, as ADR 20's markers had.
- *On the ground.* The ground's menu in the Equipment filter adds one where the pointer was. "+" takes the first free place on a wall, and the free ground nearest the view only where no wall has room.
- *Another device.* `set` takes no device for an equipment object: it is deleted and added again.
- *Save.* An equipment object that needs a new place does not refuse Save, as an opening does not; only a flagged module does.
- *The format.* Equipment objects are a new member of the document, version 1 still; a build before them refuses a document that holds one.
- *Not here.* Pending devices (#963): an object names any device the host hands over. Live labels and leader lines (ADR 35): the engine gives only the label's anchor.

**(amended 2026-11-30, #977)** *An inverter on a wall, as built.*
- *The format.* "A new member of the document" is a new kind of a wall item's object: `{ "kind": "equipment", "equipment": "inverter", "device": 7 }` beside its part, edge, offset and width. Its width is its kind's whatever is stored, so a usual size changed later opens every document. Loading refuses a second object of one kind for one device (`device_placed`, naming the later); a build before refuses the unknown kind (`malformed_document`).
- *Operations.* `add` takes it as `{ kind: "equipment", equipment, device }` at any wall place; one past its wall's end is refused `past_wall_end`, never moved to fit. Resize and Rotate refuse it `wrong_kind` and Move slides it along its wall (#980); Duplicate refuses it `wrong_kind` and leaves it out of a copied building or part.
- *Reading.* Its values are `equipment`, its kind and device, its place, its size, `at`, `along`, `out` and `label`, the anchor. `pick` strikes it as its kind (`inverter`), `elements` lists it as its kind with its `device`.
- *The host.* The editor's opening takes `plant`, each device with the `kinds` it is; Home makes each device with a DC side or PV series an inverter. The kinds are listed once in each language: `EquipmentKind` in the engine and `EQUIPMENT_KINDS` in the editor, the grid object's included; what else names them derives from it or is a `Record` keyed by it (amended by the milestone's review below).

**(amended 2026-11-30, #978)** *Batteries, meters and wallboxes, as built.*
- *Kinds.* `battery`, `meter` and `wallbox` join `inverter`, each named by itself in `pick`, `elements`, the list and the inspector, hung by the inverter's rule at its own usual size (ADR 35). A hybrid inverter's device takes an inverter and a battery object; `device_placed` holds per kind.
- *The host's kinds.* Home makes a device a battery where it reports a `battery.*` series, a meter where it reports a `grid.*` series and is no inverter (an inverter's own meter is part of it), and a wallbox where it is an EVCC loadpoint (the `evcc` profile), as the car place's loadpoints are. A wallbox and a car place on one loadpoint know nothing of each other.

**(amended 2026-11-30, #980)** *An equipment object's life on its wall, as built.*
- *Move.* `move` slides it along its wall and not up it (`up` is ignored: it hangs by ADR 35's rule); a drag stops at its wall's ends, a typed move past one is refused `past_wall_end` naming it and its edge. `resize` and `rotate` refuse it `wrong_kind`. The editor stands one `slide` handle on its front in Move, none in other modes, and Rotate and Resize are not offered on a wall.
- *Needs a new place.* Derived on read as for any wall item (a split, a deleted point, a deleted edge or part); Save is not refused for it. The list row says so and the canvas draws it red.
- *Device gone.* The host's `plant` is the editor's only knowledge of devices. An object whose device it no longer hands over stays in the document, is not drawn and picks nothing; its list row says so and offers removal. Its inspector page shows its kind, its device's name (or that it is gone) and removal, and no other device.

**(amended 2026-11-30, #979)** *At a wall spot, as built.* The wall's menu offers one item, "Gerät hinzufügen" (`add.equipment`), for every device and kind without an object, whatever the filter picks: Dach offers it after the openings only while one is left, and the Equipment filter says `no_device` ("Kein Gerät ohne Platz") when none is. With one left it is taken; with several a second menu names each by its device and kind. The added object is picked, from Dach by switching to the Equipment level (amended by the milestone's review below).

**(amended 2026-11-30, #981)** *Equipment on the ground, as built.*
- *The format.* One on the ground is a ground item beside the others: `{ "kind": "equipment", "id": 9, "equipment": "inverter", "device": 7, "middle": [x, z], "rotation": 0 }`, its kind's usual size, its width along its turned x side. `device_placed` looks at wall and ground alike, on add and on load.
- *Operations.* `add` stands one on the ground at a `ground` or `near` place, unturned; `near` takes the free ground as what stands on the ground does. Move and Rotate carry and turn it as a ground item. It may not share ground with a part's wall line, an open part's too (`inside_building`): at a ground spot naming the buildings it stands in, on a move or a turn naming it. **(amended 2026-12-01, milestone D review)** An add names the buildings, as ADR 31 asks of a refusal; it named none before. A rack field's add, resize and set name the rack, then the buildings (ADR 35). One against a wall stands; a building moved onto one is not refused, and Save is not either: it needs a new place, derived on read (amended by the milestone's review below). Resize and Duplicate refuse it `wrong_kind`; delete removes it; it shades nothing.
- *Reading.* `groundEquipment`: its kind and device, middle, rotation, size, the direction its width runs, and its label's anchor 1 m above its top over its middle. `pick` strikes it and `elements` lists it with its device, as on a wall.
- *The editor.* "+" takes the free ground nearest the screen's middle when every building's walls answer `no_room`, or none stands. In a filter that picks equipment the ground's menu offers "Gerät hinzufügen" at the ground spot as the wall's does (#979), its second menu and `no_device` alike; Dach's ground menu offers none. Move, Rotate and Delete take the equipment kinds by their picked kind.

**(amended 2026-11-30, owner, spec #910 milestone C)** *The grid object and flow lines.*
- *The grid object.* A fifth kind of equipment object: the grid connection, on the ground, naming no device. A scene with a building has exactly one. Until it is moved the engine stands it on the free ground nearest its first building and stores nothing, so no stored document changes; moved or turned, its place is stored. `delete` refuses it (`grid_stays`). The Equipment filter picks it; a meter stays an object of its own.
  - **(amended 2026-12-01, #983)** Its id is always 0, so nothing is stored to name it. The engine settles it after every step and on load: none without a building that has a part (a drawing has none), else the stored one, else one stood at the free ground nearest the middle of the first part's bounding box, found again only when the buildings or the other ground items change. A drag's preview settles it too. Deleting the last part takes it in the same step. `add` of a grid object is refused (`wrong_kind`), as are duplicating, resizing and hanging it on a wall.
- *Flow lines.* The engine derives a line between two objects power runs between, from the document alone:
  - a string to its inverter's object, from its first module in the wiring order;
  - a battery to the inverter object of its own device, a hybrid's;
  - every inverter, every other battery, every wallbox and every meter to the grid object.
  - A line whose end has no object is not drawn. An AC circuit names no device and has none.
- *A line's path* runs as a cable would: down its wall to the ground, along the ground and up to the other object; from a module down its roof face to the eave, then the wall. It is derived on read, never stored and never edited. An answer carries the lines that changed, each its two ends and its points.
  - **(amended 2026-12-01, #984)** A line is keyed by what it runs from, a string or an equipment object, each with one line at most: `{ from, to, current: "dc" | "ac", points }`. DC runs from a string or a hybrid's battery to its inverter, AC from everything else to the grid object. Every answer's `lines` holds the lines new or changed since the scene last shown, previews and cancel included, and each gone one with no points; `lines()` reads them all, during a drag too. A wall object's line leaves its underside's middle and drops to 2 cm above the ground; one on the ground leaves its middle there. A module's leaves its panel's middle down the face's fall line, or a level face's laying frame, to the face's edge, 10 cm on, then down. Along the ground it takes the shortest way round the wall lines of every part standing on the ground, turning 30 cm outside their corners; an end whose ground lies inside an outline, as on a dormer's wall or where a fall line stops short at a dormer or valley, first runs level to 30 cm outside the nearest wall line, then down; it never runs through one (amended by the milestone's review below). `load` answers every line, over a scene already loaded too. An equipment object whose wall is gone has no line.
- *Drawn* in the editor as they stand, and on the dashboard moving with the live power and its direction, as the 2D power flow's rails do (ADR 21). ADR 35's "energy flow shows as tint and label arrows" ends with them.
  - **(amended 2026-12-01, #985)** A line also names its `kind`, what it runs from (`string`, `inverter`, `battery`, `meter`, `wallbox`), and the `device` of an equipment object; the host maps these to live values, the engine knows none. Its power is a string's `pv.string.power`, an inverter's `inverter.power`, a battery's `battery.power`, a wallbox's `ev.charge.power`, a meter's `grid.power`, signed as ADR 4 signs them. The editor draws each solid, 3 px, DC and AC told apart as the 2D flow tells them (amended by the milestone's review below). The dashboard draws a line at rest, or of unknown power, as the 2D idle rail (`--foreground`, faint, 2 px); a flowing one as the lit rail in its power's token (a meter's `--e-import` or `--e-export` by sign), its width and opacity from the 2D pulse's share, with solid charges 1 px wider travelling it in the pulse's crossing time and direction; they stop when motion is off or the plant stalls. A device the plant no longer has draws no line.

**(amended 2026-12-01, #982)** *Milestone C as built.*
- *The phone.* Its "+" sheet offers the plant's devices without an object as the Equipment level's own list does, and on that level says "Kein Gerät ohne Platz" once none is left.
- *The dashboard.* It draws the saved document's equipment objects read-only, through the editor's renderer, and waits for the plant's devices as the editor does: an object of a device the plant lacks is not drawn, nor is its flow line. Where the devices cannot be read, every device is known and nothing is hidden; an editor opened without a `plant` knows every device too. No live label or leader line is drawn.
- *Before saving.* Only a module that needs a new place refuses a Save, in the browser and in the core alike; an equipment object that needs one, or whose device the core does not have, refuses neither.
- *What the live labels read* (ADR 35). For each object: its device (`device` in `elements`, none for the grid object), its kind (`inverter`, `battery`, `meter`, `wallbox`, `grid`) and its `label` anchor in the reading: on a wall, over its middle 1 m above its building's highest point, none while its wall is gone; on the ground, over its middle 1 m above its top. The host maps each device to its live values, as for the flow lines.

**(amended 2026-12-01, milestone C's review)** *As built after the review.*
- *At a wall spot.* An object added from Dach's wall menu switches the editor to the Equipment level with it picked, as the spec asked; an Equipment level already in force stays.
- *Kinds.* `EquipmentKind` in the engine and `EQUIPMENT_KINDS` in the editor list the five kinds; the editor's `DEVICE_KINDS`, the four naming a device, is derived from it, and the words, filters and flow-line sources are keyed by it. A new kind is one entry in each list.
- *A line's path.* Where the shortest way round sees no way through, the run follows the convex hull of the corners 30 cm outside every outline its straight run crosses, the shorter way round; it never runs straight through. An end shut in by outlines joins the hull straight. A line from an object on a dormer's wall, or another part standing on a roof face, runs up to that roof, down its fall line past the eave, then down the wall, never through the roof below.
- *Needs a new place, on the ground.* Equipment on the ground, the grid object included, needs a new place where it lies within a part's outline, derived on read (`needsNewPlace` in `groundEquipment`); its list row says so and the canvas draws it red. Save is not refused for it.
- *Duplicate.* A copied building or part leaves out the equipment on the ground that stands with it, as it leaves out wall objects; it is no longer refused.
- *Drawn in the editor.* DC lines in `--e-solar`, as the 2D flow's inverter takes sunlight in, AC lines in `--e-house`, as it gives power to the house.
- *Drawn on the dashboard.* A lit line keeps its power's token. Its width and opacity ease to each tick over 1.2 s, a little longer than the stream's second, as ADR 21 asks of the flow lines' thickness; the 2D flow itself keeps its stepped look. An inverter that reports `grid.power`, a hybrid without a meter, carries it on its line to the grid object, in `--e-import` or `--e-export` by its sign, in place of `inverter.power`.
- *The dashboard's devices.* It waits for the plant's devices at most 2 s; a read that fails or takes longer knows every device. The lines of a device the plant lacks are hidden by the dashboard's own view, not by the host's map of live values.

## Considered options

- **A module field that lays its modules again when sized** (this ADR, 2026-11-26). Replaced: a plain group keeps hand-placed modules.
- **`pv` reading the scene** (spec #910's draft). Rejected: auto-stringing is an engine operation that needs `pv`'s cut, so the dependency would be a cycle.
- **Kinds as plug-ins behind a trait object.** Rejected: the plan is compiled flat, and a closed set lets the compiler find every place a new kind must be handled.
- **Strings kept in the core's tables beside the document.** Rejected: a new string needs its id at once, and one undo history covers wiring (ADR 31).
- **A DC-coupled battery as a node on an MPPT input.** Waits for the EMS stage.
- **The core's string id stamped into the document at the first save** (the grilling's first answer). Rejected: the editor does not reload after Save, an undo could take the stamp away, and a draft restored after a closed tab would have the core number a string twice.

- **An optimizer as a flag on a module** (ADR 17). Replaced by optimizers as primitives.
- **Flow lines from the plant's measurement points, handed over by the host.** Rejected: a builder without a core would draw none, and the AC side of a home meets at its grid connection anyway.
- **The meter as the grid's end.** Rejected: a plant without a meter device would have no end for its lines.
- **Equipment markers for inverters and batteries only** (ADR 20). Replaced by equipment objects.
- **A module grid per face** (ADR 20). Replaced by modules and module fields.

**(amended 2026-12-01, #993)** *Milestone D as built* (ADR 35 has the shapes).
- *Carriers.* Every reader of a module, the plant handed to `pv`, wiring, auto-stringing, the flow lines and drawing, reads it through one seam (`modules::held`): a module is held by a module field on a roof face or a balcony's railing side, or by a rack field on a roof face or on level ground. A string's plane is its first module's; `pv` reckons each module at its own plane, a rack's, a back-to-back rack's second row's or a railing's, so a string may span planes and an auto-made one never does.
- *Before saving.* `Engine::unplaced` is a call of the engine's WASM artifact and of `@sunreye/scene`; the editor's Save refuses what it names and the core's save refuses the same, a flagged module, a rack field that needs a new place or a railing field's flagged modules. An equipment object that needs a new place still refuses neither.
- *Benchmark and smoke tests.* The benchmark house's annex and the tests that run through the WASM engine are ADR 31's and ADR 35's (*Milestone D as built*).

