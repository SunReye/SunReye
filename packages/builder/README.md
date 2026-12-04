# @sunreye/builder

SunReye's 3D house builder: the editor on the geometry engine, a read-only view of a stored scene, and the parts its consumer's other screens share with it (ADRs 25, 31, 35). Home is its first consumer.

This file is the package's public interface. A consumer imports the entries below and nothing else; a breaking change to one is a major version.

## Using it

- Svelte and TypeScript sources: compile them with Svelte's Vite plugin, and point Tailwind's `@source` at the package beside `@sunreye/ui`'s sheet.
- Peers: Svelte, three.js, `@lucide/svelte`, Bits UI, `@internationalized/date`, `@sunreye/scene`, `@sunreye/pv-wasm`, `@sunreye/ui`.
- Its words are its own Paraglide project, in German and English, compiled by the package's `i18n` script ("Installing it by path").
- The locale is Paraglide's local-storage key, where Home keeps it, unless the consumer sets it with `speak`.

## Installing it by path

Until the packages are published, a consumer beside this repository's checkout, at `../home`, installs them by path (ADR 25). `fixtures/consumer` is such a consumer, and the gate builds and runs it (`scripts/consumer.ts`); copy from it.

1. In `../home`: `bun install`, then the builder's `i18n` and `@sunreye/pv-wasm`'s `wasm` scripts. Then install the consumer: Bun links each file it finds in a package folder at install, so a file generated later is missing. The fixture's `shared` script runs both.
2. `package.json`: each package by path, and the same path as an override for each package another one names as a peer, since Bun fills a peer from the registry, never from a folder. Svelte, three.js, Bits UI, `@lucide/svelte`, `@internationalized/date` and Tailwind at versions the peers' ranges take.

   ```json
   "dependencies": {
     "@sunreye/builder": "file:../home/packages/builder",
     "@sunreye/catalogue": "file:../home/packages/catalogue",
     "@sunreye/pv-wasm": "file:../home/packages/pv-wasm",
     "@sunreye/scene": "file:../home/packages/scene",
     "@sunreye/tokens": "file:../home/packages/tokens",
     "@sunreye/ui": "file:../home/packages/ui"
   },
   "overrides": {
     "@sunreye/catalogue": "file:../home/packages/catalogue",
     "@sunreye/pv-wasm": "file:../home/packages/pv-wasm",
     "@sunreye/scene": "file:../home/packages/scene",
     "@sunreye/ui": "file:../home/packages/ui"
   }
   ```

3. `tsconfig.json`: `"preserveSymlinks": true`, so the packages' imports resolve from the consumer's install, not this repository's.
4. `vite.config.ts`: the same for the bundle, and one copy of each `@sunreye` package, as the builder's own folder links its siblings too. Without `preserveSymlinks` the builder reads three.js, Bits UI and the rest from this repository's install; without `dedupe` a second `@sunreye/scene` loads.

   ```ts
   optimizeDeps: { exclude: ["@sunreye/builder", "@sunreye/ui"] },
   resolve: {
     preserveSymlinks: true,
     dedupe: ["@sunreye/catalogue", "@sunreye/pv-wasm", "@sunreye/scene", "@sunreye/ui"],
   },
   ```

   The `exclude` keeps the dev server from pre-bundling the packages' Svelte and TypeScript sources.
5. The sheet:

   ```css
   @import "tailwindcss";
   @import "@sunreye/ui/theme.css";
   @import "@sunreye/tokens/tokens.css";

   @source "../node_modules/@sunreye/ui/src";
   @source "../node_modules/@sunreye/builder/src";
   ```

Publishing to npm drops the overrides, `preserveSymlinks`, the `dedupe` and the first step.

## `@sunreye/builder`

A stored scene, shown and never edited. Loads three.js: import it where a scene is drawn, or lazily.

- `SceneView`: the engine's document drawn by the editor's renderer in the studio, under the camera effects the editor leaves off.
  - `wasm`: the engine's WASM artifact instantiated, from `./canvas`'s `fetchWasm`; the view opens an engine of its own in it.
  - `document`: the stored document, read once as the canvas is made.
  - `kept`: the local-storage key the browser keeps the view under.
  - `locked?`: the camera stays put and a finger on the canvas scrolls the page; otherwise a drag turns it and the wheel zooms, as in the editor's Select.
  - `label?`: the canvas's accessible name; the package's own words without one.
  - `bake?`: the scene's occlusion bake, read by its bake key: drawn in place of live ambient occlusion where its atlas fingerprint matches (ADR 35).
  - `bodyBake?`: a car body's occlusion bake, read by the body's id: its own darkening and ground patch, shown only beside a scene bake.
  - `connected?`: the loadpoint devices reporting a connected vehicle: once the house is on screen a car parks on each car place naming one, fading in, its upload read by `body?(id)` where it names one.
  - `flows?`: given the scene's flow lines, each live tick's `LiveLines`: every line's `Flowing` state (colour, way, share, seconds to cross) by what it runs from, and whether nothing travels; none leaves the lines resting.
  - `onready`, `onerror`: the first frame is drawn, or why none will be, a `SceneFailure`: `"webgl2"` where the browser has none, `"failed"` where the engine does not read the document.
  - `shares?`: each string's share of its peak, 0 to 1, lighting its modules (easing over 400 ms unless `halted` or on the still tier); a string left out stays dark.
  - `halted?`: the live stream is stalled or lost; tints step instead of easing.
  - `place?`, `now?`, `weather?`: the plant's coordinates (`Place`), current time in ms and current instant's weather (`Weather`), lighting the scene for real time and weather (ADR 23) and easing smoothly across updates.
  - `onobjects?`: once the scene is made, its `SceneObjects`: each `SceneObject` (a string, an equipment object or a car place, with its device) at the `Vec3` its label hangs from, and the corners of the plant's own buildings.
  - `onproject?`: where a `Vec3` of the scene lands on the canvas, a `Pixel` in CSS pixels from the top left, or none off screen; told once the scene is made and again each time the camera moves.
- `Reader`: how a host hands the view stored bytes by id (a car body, a scene's or a body's bake); none where it holds none.
- `speak`, `Locale`: the language the package's words are in; `null` gives back the one Paraglide's local-storage key holds.

## `@sunreye/builder/editor`

The editor on the geometry engine (`@sunreye/scene`'s `openEngine`), 3D with its own camera. Loads three.js.

- `Editor`: one canvas of the editor's controller, its modes over it, and the inspector beside it: the level's list (no root list: the level in force lists its objects), the selection's numbers, an empty scene's templates, the ready roofs and "Restore unsaved changes". On the canvas: the level switcher at the top left (one select button where narrow), undo, redo and Save at the top right (Save is filled only while a step is unsaved, its popover holds the day the layout applies from and what the last Save kept), and the grouped mode rail down the left. Every edit is one of the engine's operations; nothing is sent until Save. The draft is mirrored in the browser's local storage after each committed step once the page is idle. Props:
  - `wasm`: the engine's WASM artifact instantiated, from `fetchWasm`; the editor opens an engine of its own in it.
  - `store: Store`: where Save writes a `LayoutVersion`, the engine's document and the instant it applies from. It answers a `Kept`, the instant the layout applies from and its warnings in the consumer's words, else an `Unkept`: the core's code, or none where the core was not reached, and the modules that need a new place where it names them.
  - `filters: Filter[]`: the host's stages of work (ADR 31 *Filters*), the first in force at the start: each a `name`, the kinds it lets pick (`pickable`) and the modes it offers (`modes`, Select among them), `map: true` where it draws the irradiance map on the roof (ADR 37), and `time: true` where it shows the time slider (ADR 35). A filter with `edits: false` shows and edits nothing: no Delete, no typed value, no add, no module lifted (Ertrag). A click, a Shift-drag box and a right click select only what the filter lets pick; the right click's in-scene menu offers the verbs of the modes built and offered, and says why one cannot be done.
  - `levels?: Levels`: the filter each of the inspector's levels (`Level`: buildings, surroundings, equipment, modules, strings, ertrag) puts in force; none for an inspector without levels. With levels a click picks the frontmost object on any level and the level follows it (ADR 31): the host's filters must pick every kind their level owns, and a filter then gates only the modes whose click does not select, and a host without levels.
  - `document?`: the stored document the scene opens on; none for an empty scene.
  - `refusal(code)`: a refusal's code in the consumer's words.
  - `devices?: Inverter[]`: the plant's inverters the Strings level wires strings to, pending ones included: each its device `id`, `name` and, where it has a profile, its `limits` (`ProfileLimits`), handed to the engine at load and never stored.
  - `plant?: PlantDevice[]`: the plant's devices, pending ones included: each its device `id`, `name` and the `kinds` of equipment object it may stand in the scene as (`inverter`, `battery`, `meter`, `wallbox`). The Equipment level's "+" hangs one for each kind without an object, and lists each object by its device's name; never stored.
  - `results?`: how the page runs its results (ADR 37, `@sunreye/builder/results`'s `Options` without `merge`: the compiled `module`, the `workers`, `spawn`, the `clock`, the `pause` and, where kept, the `layers`); none runs none. The editor merges the years on its own engine and sends each step's scene once the page is idle.
  - `run?: YearRun`: the year's run the results take, the host's typical year at the plant's location; `note?`: why there is none yet, in the consumer's words, which the Ertrag level shows.
  - `place?: Place`: where the plant stands, `{ latitude, longitude }`, the admin's: the time slider moves the sun over it, and Ertrag's sun path is drawn over it. None for a viewer, who has no slider, no play, no clear sky and no sun path.
  - `zone?`: the plant's IANA zone; the slider's day and time and the sun path's hour lines are its wall clock, UTC where none.
  - `production?: Production`: `(day, kind)`, each string's stored production on plant-local `day` (`YYYY-MM-DD`), `kind` `"measured"` for a past day and `"forecast"` for today and two more: `StringDay`s, each a scene string's `id`, whether it is `estimated` ("≈") and its `points` `{ from, to, watts }` in ms; none or none at all runs the clear sky in the page's results.
  - `corrections?: StoredCorrection[]`: each MPPT input's learned correction as `GET /api/v1/corrections` serves it, `{ device, input, factors, recent }`; the Strings level shows the factor at the plant's present month and hour and the last 30 days beside the input's strings.
  - `weather?: StoredWeather`: `(from, to)` in ms, the host's stored weather over that span, answered as the weather at an instant in it (ADR 23); the builder reads it once per plant day and shows it unless a trial from the weather button stands in. None, or no place: clear and dry.
  - `Timed`: `place`, `zone`, `weather`, `production` and `corrections` together, as the time slider and the Strings group read them.
  - `mapNote?: MapNote`: why a filter with `map` has no irradiance map yet, where the host knows it: `{ kind: "location", href }` (no location, the legend links to where it is set), `{ kind: "pending" }` (the typical year is being made) or `{ kind: "archive" }` (the archive has too few years). The legend's place reads it. With results and no map yet it reads "wird berechnet"; a host that runs no results and gives no note, as for a viewer, asks for no map and has no legend. The maps come from the editor's own results; `MapFeed` is the seam, which `Results` satisfies.
  - `garage?: Garage`: what a car place's inspector offers: the plant's EVCC loadpoints (`Loadpoint`: the core's device id and its name), and `upload(glb)`, which stores a car body through the host and answers `{ body }`, its SHA-256, or `{ why }` in the consumer's words. Without one no loadpoint is offered and no body uploaded.
  - `surroundings?`: a snippet the Surroundings level's page shows first, the host's site action (ADR 33).
  - `aerial?`: the aerial image under the scene for tracing (ADR 33): its picture, `corners` (`Corners`, the true places of its four corners in scene metres, north-west first) and the credit line shown while it is. Shown while the scene has no building, put away once it has one, and toggled from the view controls.
  - `onhere?(at)`: "My house is here", the place clicked on the image as `{ x, z }` in scene metres, while no building stands; left out, it is not offered.
- `fetchWasm`: fetches the artifact `@sunreye/pv-wasm` ships and instantiates it.
- `fetchModule`: the same artifact compiled once, with its `exports`, `module` (the results' Workers take it) and `bytes` (`buildOf` keys the kept layers by them).
- `BUILDER_SIZE`: the editor's height classes, for a placeholder while it loads.
- `keyed`: `(document?)`, the document with a key: a new empty one of a random key where none is given, the given one keyed where it has none (ADR 34). The host keys a document it first makes.
- The host's shapes: `Store`, `LayoutVersion`, `Kept`, `Unkept`, `Filter`, `Level`, `Levels`, `Garage`, `Loadpoint`, `Inverter`, `PlantDevice`, `MapNote`, `MapFeed`, `Place`, `Production`, `StringDay`, `StoredCorrection`, `StoredWeather`, `Corners`.
- `EQUIPMENT_KINDS`: the kinds of equipment object a device may stand as, in the order the editor offers them; a host names a `PlantDevice`'s `kinds` from it.

## `@sunreye/builder/canvas`

What screens read of the canvas before it loads, or without it. Loads neither three.js nor Svelte.

- `Weather`, `snowLies`, `codeKind`: an instant's weather in the scene's shape, whether snow lies, and a weather code's kind.
- `fetchWasm`: fetches the artifact `@sunreye/pv-wasm` ships and instantiates it.
- `warm`, `idle`, `rememberWebgl2`, `rememberedWebgl2`, `SceneFailure`: warming the studio up ahead of a scene, and remembering whether the browser draws one.

## `@sunreye/builder/motion`

The motion tier and motion every screen shares; one store measures the whole page. Loads no three.js.

- `motion`, `MotionTier`, `MOTION_SETTINGS`, `MotionSetting`.
- `ease`, `fade`, `MOTION_EASE`, `MOTION_MS`, `motionMs`.
- `spring`, `tween`, `VelocityTracker`.

## `@sunreye/builder/settings`

The scene's settings a settings screen offers. Loads no three.js.

- `quality`, `QUALITIES`, `Quality`.
- `frameLimit`, `FRAME_LIMITS`, `FrameLimit`.
- `focusEffects`, `weatherEffects`.

## `@sunreye/builder/reading`

The one pointer reading of a chart (ADR 21 *Chart reading*), shared by Home's charts and the builder's own. Loads no three.js.

- `ChartReader`, `Readable`, `Move`: the reader a chart runs on: the point under a finger, the pointer or the arrow keys, held after a press inside a sheet.
- `markSheet`, `sheetContext`: a sheet marks itself so the charts inside it read a held finger; `sheetContext` gives a part rendered without one that context.

## `@sunreye/builder/controls`

The parts with words of their own that screens share with the builder. Loads no three.js.

- `ValueRow`, `DateField`, `DrawerSheet`, `ResponsiveSheet`, `ProblemAlert`.
- `DrillHeader`, `DrillPush`, `DrillRow`, `DrillGroup`, `Push`.
- `ValueEditor`, `ChoicePicker`.
- `input`, `ShellLayout`: the input a page is used with.
- `answered`, `refusedInline`: the haptic a refusal plays as it lands.

## `@sunreye/builder/values`

Plain values and helpers. Loads neither three.js nor Svelte, so a unit test reaches them.

- `editable`, `valueText`, `clock`, `Editable`, `EditableSetting`, `Outcome`, `Refused`: a setting as the value editor edits it.
- `compact`, `found`, `queryWords`, `tokens`: the catalogue's search.
- `COUNT_UP_MS`, `EXIT_MS`, `FIGURE_GLIDE_MS`, `SPRINGS`: motion durations.

## `@sunreye/builder/results`

The page's results over Web Workers (ADR 37). Loads neither three.js nor Svelte.

- `Results`, `Options`, `Timers`, `State`, `Answered`: the service a view asks for an instant's results, a year's and the maps, each marked stale while edits run. After each step it has the scene's shading table traced once and handed to every Worker (#1009): `Options.alone` is the most cells the instant's Worker traces by itself, and more are shared out over the year's Workers. A year's `traced` tells whether the table was traced again since the year before.
- `browserTimers`: the browser's own `Timers` for `Options.clock`; a test hands fake ones.
- `spawn`, `workersFor`: the browser's module Workers, and how many to take of its cores.
- `Layers`, `buildOf`, `Store`, `indexedStore`: what the Workers keep between sessions, in IndexedDB under the WASM build.
