# @sunreye/scene

SunReye's layout types, generated from the crates, and the typed wrapper over the geometry engine both products edit a scene with (ADRs 25, 30). Plain JavaScript with its types beside it: no build step, no browser, no 3D library.

## Types

`Layout`, `LayoutChange`, `ModuleType` and every type they name, as the core's API reads and writes them. `schema.d.ts` is generated; `bun run --cwd apps/home/web api` rewrites it. A layout's scene is the engine's document, a string as the engine saves it.

## The geometry engine

`openEngine(exports)` gives a new engine with an empty scene, in an instance of the `pv` WASM artifact (`@sunreye/pv-wasm/pv.wasm`): `WebAssembly.instantiate` the bytes and pass `instance.exports`. The engine holds the scene (ADRs 30, 31); its ids are permanent.

- `load(document)`, `save()`: the whole scene as one versioned JSON document.
- `apply(operation)`: one named edit as one undo step: `{ op: "drawRectangle", corners, eaveHeight }`, `{ op: "move", ids, offset }`, `{ op: "rotate", ids, centre, angle }`.
  - `{ op: "placeTemplate", template, corner, turn? }`: a template's building at its own size, which keeps its generator's recipe. `Template` names them: `detachedHouse`, `bungalow`, `hipRoofHouse`, `lHouse`, `terraceEnd`. To centre one, place it and ask `rectangle` for its size, or take the sizes from `Template`'s declaration.
  - `{ op: "duplicate", ids }`: copies of buildings and parts 1 m east past the originals, or past what stands in the way; the answer's `created` names the copies' ids. Never refused for its place.
  - `{ op: "resize", id, handle: "eaveHeight", part, value }`: a part's new eave height; its faces keep their pitch.
  - `{ op: "add", object, place }`: a new object of a kind at its place. An opening is `{ kind: "opening", opening: "window" | "frenchWindow" | "frontDoor" | "garageDoor", width?, height?, sill? }`, a size left out its kind's usual one. Its place is `{ on }` (a building or a part: the first free place on a wall), `{ part, edge, offset }` (exactly there) or `{ spot }` (a wall spot from `pick`: its middle there, never moved elsewhere to fit). Refused with `past_wall_end`, `above_wall_top`, `door_off_ground`, `overlapping_opening` or `no_room`. An obstacle is `{ kind: "obstacle", obstacle: { kind: "box" | "cylinder" | "tree" | "hedge", ...sizes } }` (a tree's `crown` is `"broadleaf"` or `"conifer"`), its place `{ ground: [x, z] }`, its middle there; refused with `invalid_number` or `crown_on_ground`, never for what it overlaps.
  - `{ op: "move", ids, offset, up? }` on openings moves each along its own wall and `up` it; `{ op: "resize", id, handle: "width" | "height" | "sill", value }` sizes one. Applied, a value that breaks a rule is refused, naming the opening first; in a drag the opening is kept on its wall and under its top edge.
  - Obstacles join `move`, `rotate` (a box's and a hedge's rotation goes with it), `delete` and `duplicate` beside buildings, in one step; `{ op: "resize", id, handle: "width" | "depth" | "height" | "radius" | "length", value }` sizes one, its corner or centre kept.
  - `move`, `rotate` and `resize` are refused with `touching_building` where they make a building touch another, and `move` with `overlapping_part` where it lays a dormer onto another.
- `begin(operation)`, `preview(operation)`, `commit()`, `cancel()`: a drag. Each preview runs the operation with new arguments on the scene from before the drag and answers what changed since the last one shown; a refused preview keeps the last valid one. Commit is one undo step, cancel the scene as before. During a drag every other call but `pick`, `nearby` and `elements` is refused with `drag_running`.
- `undo()`, `redo()`: the last 200 steps. An id is never given out twice, through undo too.
- `read(ids)`: the current meshes and derived values of those elements and of what they are made of.
- `pick({ origin, direction })`: the nearest roof face, wall, opening or obstacle the ray strikes (an obstacle is its own building and part), `{ id, kind, building, part, at }`, on a wall with its `wallSpot` (`{ part, wall, along, height }`: metres from the edge's start, and above the wall's foot); `null` where it strikes nothing. What lies in front blocks.
- `nearby({ place, level, radius })`: the points (`{ id, x, z }`, exact) and edges (`{ id, ends }`) within `radius` metres of `place` seen from above, each nearest first: a part's where it stands on `level` (a `Standing`, the ground without one), a drawing's on every level.
- `pick` and `nearby` edit nothing and answer during a drag too, against the scene as last previewed, leaving out what the drag moves, its ids and what they are made of.
- `elements()`: every element of the scene by id, `{ id, kind, building, part?, standing?, opening?, obstacle? }`: its kind (`building` or a kind of derived value), the building it is of (a building names itself), the part it is of where it has one (a wall-line edge's is the part whose wall is drawn under its id), each part's standing and which an opening or an obstacle is (an obstacle names itself as its building). It edits nothing and answers during a drag too, the scene as last previewed, leaving nothing out.

Every call but `save`, `read`, `rectangle`, `pick`, `nearby` and `elements` answers `{ created, deleted, changed, warnings }`: `changed.meshes` and `changed.derived` are maps by element id, a mesh being a `Float32Array` of positions and a `Uint32Array` of indices, and an item's also its `finishes`: what each run of its triangles is drawn as (`frame`, `glass`, `leaf`). A refused call answers `{ refused: { code, ids } }` and leaves the scene as it was; a call the engine cannot read throws.
