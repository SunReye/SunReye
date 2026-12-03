# 33. Site context

Status: accepted (2026-11-26), amended (2026-12-03)

## Context

ADR 20 fetched no map data in Home: a tile service would learn the home's address. An aerial image and neighbours came only from the builder's consumer, as flat prisms on a level studio floor. Tracing a roof without a picture of it is guesswork, and a house on a slope among real roofs shades differently from one on a level floor. The owner wants Home to have its site without giving up privacy by default.

## Decision

**Opt-in.** Home offers one action, "Load site from public data". Nothing is fetched until the admin chooses it. Without it, the scene stands on the studio floor as before.

**Location.** The exact position is stored in the core only once the admin opts in; otherwise the location stays rounded to 0.01° (ADRs 17, 26). Weather requests stay rounded after opting in. Opting out rounds the stored location again.

**Aerial image and terrain first.** Home's site starts with the aerial image and the terrain. Neighbours from the state's building model come later.

**Aerial image.** Home may fetch aerial tiles from a state's WMS, north up. The core fetches them, never the browser, and stores them locally. The image is for tracing (ADR 30, *Tracing*). A toggle shows or hides it; it is hidden by default once a building exists.

**Sources.** One list of regions and their public services (aerial image, terrain, building models). Hessen first.

**Terrain.** The 1 m terrain model (DGM1) as a mesh to about 250 m around the plant, the aerial image draped on it. A building stands at the lowest ground point of its wall line, and its walls reach the ground. The horizon beyond 250 m comes from elevation data.

**Neighbours.** The buildings around the plant, from the state's LoD2 building model, with their real roofs, each on its own ground.
- Read-only, and reloaded from the source rather than saved.
- The admin may hide one, which is not drawn and still shades, or delete one, which neither draws nor shades. The plant keeps both lists, by each building's id in the source.
- Editing one saves the plant's own copy, which replaces the official one. A simple neighbour may be added by hand.
- The forecast shades with the neighbours, as the editor does, so the scene and the forecast never disagree.

They replace ADR 20's prisms supplied by the consumer.

**(amended 2026-12-02, #994)** *The engine's seam for neighbours.* The host hands the engine its neighbours with `Engine::surround` (`engine_surround` in WASM): each a source id, its faces as flat polygons in the scene's frame, and whether it is shown, hidden or deleted. The engine shades with every one not deleted, at an instant and over a year, and never saves them, so where the list and its edits are stored stays open. A hand-built neighbour is one more entry.

**(amended 2026-12-02, spec #912's grilling)** What the grilling settled. Only *Building models* is open again, and only the aerial image is ticketed (#1012 to #1014).

*Opting in and out.*
- *The action* sits in the builder's Surroundings level, first while no site is loaded, and in the location settings. Both open one dialog: what is fetched and from whom, latitude and longitude, then the load's progress. Only an admin sees it, opt-out and "Reload site"; every role sees a loaded site.
- *The exact position* is typed as latitude and longitude. There is no geocoding and no browser geolocation, which may ask a third party. While the plant has no building, a click on the aerial image, "my house is here", makes that place the plant's location and loads the site again.
- *The origin* is the plant's location, and the scene is never translated: a building at the origin lands on the exact position, and the admin moves it to the image. Opting out moves nothing.
- *No region.* A position no region covers is refused with `no_region`, naming the regions there are, and is not stored. The region's outline is told offline, from the region list.
- *Opting out* cancels a running load and deletes all that was fetched: aerial image, terrain, far horizon and the official neighbours. It keeps the plant's own: its hidden and deleted lists and its neighbour buildings. Buildings stand on the studio floor again.

- *As built (#1012).* `PUT /api/v1/site` with a latitude and longitude opts in, `DELETE` opts out, `GET` says whether the admin opted in and which regions there are; all admin only. The `location` table holds the position and whether it is exact, so a backup carries both. What the weather, the forecasts and the typical year follow is always the rounded location, whatever is stored. While opted in, the position is the site context's: `PUT /api/v1/location` with the same position (as typed or rounded) changes nothing and answers the exact one, so a save of the plant's settings keeps it, and any other position is refused `site.opted-in`. The exact position changes only by opting in, "my house is here" or opting out. An opt-in or re-centre outside every region is refused `site.no-region` with the regions' names. Every site request asks the site context for the position it may carry, which is none before the opt-in; one load runs at a time and opting out cancels it. The change log keeps each exact position while the admin is opted in; opting out keeps its entries and drops their coordinates (rounded ones stay).

- *As built (#1013).* `PUT /api/v1/site` also starts the load: one background task of the core, which outlives the request and the browser. It fetches the aerial image through the core's own HTTPS client, asks `crates/site` to read it, and stores a JPEG and a small `aerial.json` under the data directory's `site` folder, a new file per load and the JSON renamed last. `GET /api/v1/site` carries the load's state (`idle`, `running`, `failed` with a reason) and when the stored image was fetched; `PUT` again while one runs is `site.busy`. A load that fails and was not cancelled puts the site back as it was: a first opt-in does not take, a move to another place returns to the last position and keeps the last image. `GET /api/v1/site/aerial` and `/aerial/frame` serve the image and its four corners in scene metres, with the credit line, to every role. `POST /api/v1/site/recentre` takes a place in scene metres, makes it the exact position and loads again. Opting out deletes the folder, and drops the exact positions from the change log. The request asks the state's service for 2500 px at its own 0.2 m, in EPSG:25832; the reader turns its four corners out of UTM into scene metres, so the image lies turned by the grid convergence and is never resampled.

- *As built (#1013, builder and Home).* The editor takes the image from its host as `aerial` (an object URL, the four corners as scene metres, the credit line) and draws it on each canvas's studio floor, a hair over it, unlit, out of the model's bounds and picks. A toggle beside the views shows or puts it away; it starts shown while the scene has no building (`view.built`), is put away once when the plant's first building appears in the session and at mount over a building, and a later toggle of the person's wins; the credit line shows while it does. While no building stands and the host lends `onhere`, "My house is here" waits for a click on the image and tells its place in scene metres; Home's core takes it as the new exact position (`POST /api/v1/site/recentre`) and loads again. Home follows the core's status while a load runs, so the dialog shows its progress and, on failure, why; the picture is asked for again whenever the last fetch changes.

- *As built (#1014).* `POST /api/v1/site/reload` (admin) fetches the stored square again as the same job, writes no position and replaces the image only if the fetch succeeds; a failed reload says why and leaves image and date as they were. Each region-list entry's aerial service carries its credit line, licence name and licence URL, which are stored beside the image and served in `GET /api/v1/site/aerial/frame` to every role. The About page lists those of the image loaded, none while none is loaded or after opting out, and always credits each region's outline (BKG VG250, dl-de/by-2-0) as the region list gives it, served to every role by `GET /api/v1/site/outlines`. The dialog shows the date of the last load and "Reload site", or "Load site" for a Home restored from a backup, whose `site` folder a restore removes. Nothing in the core waits on time to fetch: a test over a restart with fake time shows none.

- *As built (the image's look).* While the image shows, the studio floor draws nothing: the two lay a hair apart and fought in the depth buffer. The image's geometry carries up normals, as the occlusion pass reads them and draws an image without any black. The model's shadow falls on a second mesh over the image's own geometry, a shadow-only material drawn right after it, so their depths never differ. The view controls offer "Deckkraft" beside the toggle while the image shows: the model drawn at 20 % to 100 % of its opacity, see-through and writing no depth, its shadows as at 100 %; it is not stored and is 100 % again whenever the image is put away. Picking and editing are unchanged.

*Loading.*
- *One job* in the core, in stages with progress: aerial image and terrain, then the far horizon, then the neighbours. It outlives a closed browser; a second load while one runs is refused.
- *Aerial image and terrain load together or not at all:* where either fails, the opt-in does not take and the scene stays as it was. A failed horizon or neighbours stage leaves the site loaded, with a warning and a retry.
- *Fetched again* only by the admin's "Reload site", never by Home itself. The dialog shows the last load's date. A reload replaces what was fetched under the same rule.
- *Stored* as files in one `site` folder of the core's data, written by the site context alone, outside the database. A backup leaves them out and carries the opt-in and the exact position: a restored Home shows its site as not loaded and fetches nothing by itself.
- *The same site in both places.* The core hands neighbours, ground and horizon to its own engine before a forecast and serves the same to the browser for its engine; one scene shades alike both ways, by test.

*Sources.*
- *`crates/site`* holds the region list as data and the readers, which turn a service's bytes into neutral data in scene coordinates and do no I/O. Home's core fetches, stores and keeps the opt-in.
- *An entry* names a region's aerial image, terrain, building models and far horizon, each with its credit line and licence, and the region's towns with simplified outlines.
- *North.* The scene's −z is true north. The readers turn every terrain point and building corner out of the service's projection into scene coordinates at the plant. The aerial image is kept as fetched and laid out by the true places of its four corners, so it lies slightly turned and is never resampled.
- *Aerial image:* the whole site square, 500 m a side, at the service's own resolution (Hessen: 0.2 m, one JPEG of about 1 MB).
- *Terrain:* the site square at 1 m from the region's coverage service (Hessen: about 1 MB). The engine takes the whole grid; for drawing, the core thins the mesh to within 0.1 m of it.
- *Building models.* Open again (fact found 2026-12-02, after the grilling): Hessen also serves LoD2 per box by WFS, about 24 MB of GML for the site square, with the same source ids but no roof labels, so roofs would be told by face normal. The grilling chose the town's zip, up to 272 MB read as a stream, believing it the only way. Either way the core reads a stream, writes no download to disk, and no service but the state's learns the position. Tiles cut and hosted by SunReye were rejected: a SunReye server would learn where the home is. Not ticketed.
- *Far horizon:* the region's own terrain service, scaled down, to 20 km around the plant (Hessen: about 0.4 MB). Ground outside the region's data counts as open sky.
- *Credits.* The About page lists the credit lines of what is loaded (ADR 26), and none without a site. The editor shows the aerial image's credit line while the image is shown.
- *Sample files* are small cut-outs at one public place, Wiesbaden Schlossplatz, each beside its licence and credit line, with one malformed response per reader.

*Ground.*
- *Height 0* is the terrain's height at the origin.
- *The ground grid* reaches the engine as the neighbours do: the host hands it over, and the engine never saves it. Without one the ground is level at 0. A part stands at the lowest ground under its wall line, its heights count from there (ADR 30), and its walls are drawn down to the ground at every corner. Stored values are the same with and without a site.
- *The terrain's edge* fades into the studio floor's colour over its last 30 m (ADR 35, *Look*).

*Neighbours.*
- *Official neighbours* are every building with a corner in the site square, drawn at their surveyed heights with their walls down to the terrain. A benchmark with 700 guards ADR 37's ceilings; none is thinned out unless it fails.
- *The source id* is the building's id in the source (Hessen: its ALKIS object id). Lists and copies are matched by it alone. An id the source no longer has does nothing; Home compares no copy with its source.
- *The plant's own neighbours* are ordinary buildings in the saved scene with a neighbour's mark (ADR 30): an edited copy, which also carries the source id it replaces, and any building the admin marks. A hand-made one needs no opt-in.
- *The lists* of hidden and deleted source ids are in the saved scene, so backup, undo and the scene's versions carry them.
- *Deleting* an edited copy removes it and puts its source id on the deleted list; restoring that id brings the official neighbour back. Hiding works on every neighbour alike.
- *"This is my house"* on a neighbour makes it a building of the plant by the building-model import (ADR 30) and puts its source id on the deleted list.
- *The aerial image* is hidden by default once the plant has a building of its own; a neighbour does not count.

*Shading.*
- *The terrain shades through the horizon profile* (ADR 17): one profile from the near terrain and the far elevation data together. The terrain mesh is no occluder, which would break ADR 37's ceilings; a steep bank a few metres from a module therefore shades every module alike.
- *Seen from* the centre of all modules at their mean height, or 5 m above the origin without modules, and worked out again when that point moves more than 5 m. One profile per plant.
- *What shading reads* includes neighbours, the ground grid and the horizon profile: a change of any retraces the table and drops kept results (ADR 37), in the browser and in the core. Hiding and showing change nothing.

**(amended 2026-12-03, spec #1043)** *The bake and the site.* A read-only view's occlusion bake (ADR 35) darkens the aerial image as the live pass did, though the image is drawn unlit. The bake covers the official neighbours shown when it was baked and lives with the car bodies, never in `site`, so a backup carries it and opting out leaves it. **(amended 2026-12-03, spec #1053)** Under per-building occlusion bakes, official neighbours are occluders only: when `Shown` they darken any sheet within 3 m and carry no sheet of their own, while the plant's own neighbour buildings stay ordinary buildings with sheets.

## Considered options

- **No map data in Home** (ADR 20, ADR 25 *Imagery stays out of Home*). Reversed: the aerial image is for tracing, and fetching is the admin's opt-in.
- **Surroundings from OpenStreetMap and Terrain Tiles** (ADR 20, removed 2026-11-16). Stays removed: neither looked good nor helped.
- **Neighbours as prisms** (ADR 20). Replaced by LoD2 buildings with real roofs.
- **Only the editor shades with neighbours** (ADR 20). Rejected: the forecast would disagree with the scene.
- **The terrain mesh as an occluder** (2026-12-02). Rejected for speed; the horizon profile carries the near terrain.
- **Translating the scene when the location becomes exact** (2026-12-02). Rejected: the origin is the plant's location either way.

## Consequences

Home makes outbound requests to state services, on the admin's action only. Once a site is loaded, the ground is no longer level.
