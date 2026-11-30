# 31. Editing

Status: accepted (2026-11-26), amended (2026-11-27 to 2026-11-29)

## Context

ADR 20's editor moved, turned and sized by what a press landed on: a picked object moved under a drag, a ring turned it in a turn mode, a context toolbar floated beside it, and a table of exceptions settled which drag orbited. Each fix to a mistaken drag added a rule. Every edit and drag also sent a request. The owner wants every action deliberate, as in Fusion 360: select an object, choose what to do, then do it.

## Decision

**Understood untaught** (amended 2026-11-27, spec #908, the owner's principle). Anyone who opens the editor understands it without being taught: select, choose what to do, do it. Every gesture is one step, no state hides between gestures, and Esc backs out one step at a time. A rule that fails this is rejected.

**Every action in the menu.** Every action on an object is reachable through the in-scene context menu, opened by a right click or a long press. It offers exactly what applies to what is under the pointer and to the selection, in the current filter. Toolbars and keyboard shortcuts are shortcuts to the same actions, never the only way. The floating context toolbar goes.

**Select first, then act.** A left click selects. A right click selects what it is on and opens the verbs for the selection: Move, Rotate, Resize, Delete, Properties. Choosing a mode shows its handles. One transform gizmo serves every kind of object.

**Modes.** One mode is active at a time and sticks until Esc or another mode.

| Mode | Key | Does |
| --- | --- | --- |
| Select | Esc | selects; the default |
| Move | M | moves the selection |
| Rotate | R | turns the selection |
| Resize | S | sizes edges, corners and pitch |
| Edit shape | E, or double click | moves, inserts and deletes points and edges |
| Line | L | draws lines |
| Rectangle | B | draws a rectangle |
| Roof from lines | F | makes roof faces from drawn lines, then pulls them up |
| Lay row | P | on the selected roof face, in its roof view: a tap lays one module, a drag a row |
| Wire | W | selects modules in a drag's order to wire them (ADR 35) |

Move, Rotate, Resize and Edit shape chosen with nothing selected ask the person to pick an object, and Lay row a roof face. Drawing tools and Wire need no selection.

**Select only selects.** No drag mutates in Select: a drag navigates (ADR 32), and a quick press on an object never moves it. Delete and the inspector's values edit in Select. ADR 20's press-on-object move, block knob and turn mode go. A tool mode (Wire, Lay row, a drawing tool) owns its drag.
- *Several objects.* Shift- or Ctrl-click adds an object to the selection or takes it out; a Shift-drag draws a selection box. Only what the filter lets pick is selected. Move and Rotate act on the selection as one group, in one undo step; modules stay in their face's plane and snap.
- *Holding a module,* the one exception. A press held 300 ms on a module lifts it, visibly, and the drag that follows moves it, or the selection it is in, in its face's plane with snapping, in one undo step. A press that moves sooner navigates. Move mode moves modules too.

**Handles per mode.** Each mode shows only its own handles:
- *Move:* arrows along the ground axes and the eave's direction, and a free drag.
- *Rotate:* one vertical ring. A roof item turns in its roof face.
- *Resize:* edge and corner handles, a pitch handle, and an eave-height handle (amended 2026-11-27, spec #908).

While dragging, a value box shows the live value. Typing sets an exact value; Tab moves between fields.

**Snapping.** Magnetic only: to points, edges, midpoints, the eave, perpendicular and parallel. Angles, a rotation's included, snap to 0°, 45°, 90° and the eave's within 3°, and are free between. There is no length grid. Alt turns snapping off. The snap that caught is named beside the pointer.

**Drawing.** Drawing tools are modes and end with Esc. They work in the Plan camera and 3D, on the ground or at the level of a picked part.

**Operations.** Every edit is one named operation of the geometry engine (ADR 30), reached through `@sunreye/scene`; the editor, its tools and the host use the same ones. The modes' operations:

| Operation | Takes |
| --- | --- |
| move | ids, an offset |
| rotate | ids, a centre, an angle |
| resize | an id, a handle (edge, corner, pitch or eave height), a value |
| move point | a point id, a plan position |
| insert point | an edge id, an offset |
| delete point | a point id |
| delete | ids |
| draw line | points |
| draw rectangle | two opposite corners, an eave height |
| roof from lines | edge ids, the eaves among them, an eave height, a top, a standing |
| set overhang | a roof-outline edge id, metres |
| set pitch | a face id, degrees |
| place roof | a ready roof, a corner, a width, a depth, an eave height, a top |
| place dormer | a ready dormer, a face id, a middle, a width, a depth, a front eave height |
| place template | a template, a corner, a turn |
| duplicate | ids |
| import building | a wall line, an eave height, its roof faces' corners |
| add | an object, its place |
| set | ids, a property, a value |
| fill face | a face id, fill rules (ADR 35) |
| lay row | a face id, a start, an end |
| wire | ids of modules, optimizers or micro-inverters; a string or AC circuit id |
| unwire | those ids |

- *An answer* names the changed meshes, the ids created and deleted, the values derived (pitches, heights, lengths, areas) and any warnings.
- *A refusal* names its reason, a code the host words, and the offending ids, drawn red.
- *A drag* is one transaction: begin (an operation and its arguments), preview (new arguments, answered as above; a refused preview keeps the last valid one shown), commit (one undo step) or cancel (the scene as before).
- *Load, save, undo and redo* are engine calls too.

**(amended 2026-11-27, spec #896 ticket 1)** What the first engine code settled:
- *Draw rectangle* makes a new building of one part with a flat roof face at the eave height it is given: a wall line alone has no walls to draw.
- *Meshes* are keyed by element id: a roof face's under the face's id, a wall's under its wall-line edge's.
- *Load* answers as an operation does: every id before it deleted, every id of the document created, with the whole scene's meshes and values. *Read* gives the meshes and values of the ids it is asked for and of what they are made of. **(amended 2026-11-27, spec #896 review)** A point reads its plan position, an edge the two points it runs between beside its length, and a face the base edge or the level line it rises from, in a read and in every answer, so a host draws a drawing, which has no mesh, and places its handles without parsing a saved document. A moved point is a changed value.
- *A refusal's code* is a stable lower-case name, such as `unknown_id` or `collapsing_face`; `crates/scene` lists them. A call the host got wrong, such as an operation the engine does not know, is an error and not a refusal.
- *An operation's answer* is worked out by the engine from the scene before and after it, so an operation only edits the scene.

**(amended 2026-11-27, spec #896 ticket 2)**
- *Set pitch* is a typed pitch (ADR 30, *Pitch*): above 0° and under 90°, on a face with a base edge. Resize's pitch handle makes the same edit.
- *Place roof* is ADR 35's ready roof as an operation.
- *New codes:* `negative_overhang`, naming the edge, and `no_base_edge`, naming the face.

**(amended 2026-11-27, spec #896 ticket 3)** What undo, drags, Move and Rotate settled:
- *Move and Rotate* take buildings, parts and points, each point once however often it is selected; any other element is refused (`wrong_kind`). A rotation's angle is in degrees, clockwise seen from above; a whole quarter turn is exact.
- *Begin* shows its operation and answers as the operation does; a refused begin begins no drag. *A preview* runs on the scene from before the drag, with the id counter from before it, so an element a drag draws keeps its id from preview to preview. Its answer is what changed since the scene last shown. A preview of another operation than the drag's is refused (`other_operation`).
- *Commit* changes nothing a host has not drawn: its answer is empty. *Cancel* answers with what goes back. **(amended 2026-11-27, spec #896 owner ruling:** cancel took the id counter back too, so the document was the one from before**)** The id counter stays where the drag's previews took it, past the highest id any of them answered (ADR 30): the document is the one from before but for `nextId`, which may be higher. A committed drag's counter is as high.
- *During a drag* every call but preview, commit and cancel (and the reads `pick`, `nearby` and **(amended 2026-11-28, #932)** `elements`, below) is refused (`drag_running`), read and save included **(amended 2026-11-27, spec #896 review:** save was the one call that answered, with the scene as last previewed; a document of a drag no step stands for is one undo could not reach, so it is refused like the rest**)**. Preview, commit and cancel without a drag are refused (`no_drag`).
- *Undo and redo* answer as an operation does and are refused with no step left (`nothing_to_undo`, `nothing_to_redo`). A step after an undo drops what could be redone. A refused call and a cancelled drag are no step. An operation or a committed drag that changed nothing is one. Load forgets the history.

**(amended 2026-11-27, spec #896 ticket 4)** What tracing settled:
- *Draw line* takes its clicks, each an x and z, as one chain. A click exactly on a point already drawn joins it: snapping is the editor's (ADR 32), so the engine joins only what is exactly there. A line of no length is refused (`invalid_number`).
- *Roof from lines* takes more than ADR 31's table gave it, edge ids: the lines, which of them are eaves, an eave height and, with eaves, a top. A rectangle's four lines alone are a Flachdach as much as a Pultdach, and the drawing has no heights (ADR 30). Its lines are those of one drawing; any other edge is refused (`wrong_kind`), as is an eave inside the outline.
- *New codes:* `no_outline`, naming the lines, where they close no loop or their loops make no single outline; `no_base_edge` also for a loop no eave bounds, naming its lines; the warning `overhang_shrunk`.
- *Warnings* are an operation's own: the engine adds them to the answer it works out.
- *A drawing* is a building without a part: its lines are stored as points and edges until Roof from lines consumes them, and it has no meshes. Lines that touch, cross or lie on top of each other are one building, the first of them; a line that touches none is a new one. A line never meets a building that has a part.

**(amended 2026-11-27, spec #896 ticket 8)**
- *Resize* takes a building's id, a handle and its value: `edge` with a wall-line edge's id and metres outward; `corner` with a point's id and how far it goes along x and z; `pitch` with a face's id and degrees. A value of another shape than its handle's is the host's mistake, not a refusal. What each does is ADR 30's.
- A handle that is not the building's is refused: `unknown_id` where the scene has no such element, `wrong_kind` where it has.

**(amended 2026-11-27, spec #896 ticket 10)**
- *Import building* makes a new building of one part from a building model's wall line and roof faces, fitted or kept fixed (ADR 30). Reading a model's file is not the engine's.
- *New code:* `fixed_face`, naming the fixed faces. It refuses a typed pitch for one, a Resize of a building holding one, a moved, inserted or deleted point on its part's wall line, and a Move or Rotate of only some points of that wall line, which would leave it behind, and a Roof from lines naming an edge of that wall line. Every edit of a shape runs this one check first. Draw line names no element and meets only drawings, so it runs none: lines left in a building that holds a part are not met (they are made a roof since ticket 6).
- *Delete* takes a fixed face out like any face, and with its part. A point named for deleting on the wall line under a fixed face is refused the same way, unless the face or its part is named with it.
**(amended 2026-11-27, spec #896 ticket 5)** What Edit shape settled (its geometry is ADR 30's):
- *Move point, insert point, delete point and delete* are `movePoint` (a point, a plan position), `insertPoint` (an edge, metres from its start, inside it), `deletePoint` (a point) and `delete` (ids of buildings, parts, faces, edges and points; one that goes with another named beside it goes once).
- *New code:* `crossing_face`. It and `collapsing_face` name the faces, and for an edge without length the edge, whose wall collapses.
- *A mesh that goes while its element stays,* as the wall over an edge whose part was deleted, is answered as an empty mesh.

**(amended 2026-11-27, spec #896 ticket 6)**
- *Set pitch* also takes a face on a level line (ADR 30): only a level face has no pitch to type (`no_base_edge`).
- *Roof from lines* also takes the steps among its lines, and makes one part: its lines are free lines of one building, with or without parts (ADR 30). A step or an eave inside the outline is refused (`wrong_kind`), as is an edge a wall stands on.
- *The smallest rectangle* around a wall line (ADR 35) is a call of its own, `rectangle`, beside read: it takes ids of buildings, parts or points, as Move does, and answers a corner, a width, a depth and a turn as Place roof takes them. It edits nothing, is no undo step and is refused during a drag. Ids that bound no area are refused (`no_outline`).

**(amended 2026-11-27, spec #896 review; accepted by the owner)**
- *New codes:* `touching_building`, naming the building in the way, where a building made would touch another, and `overlapping_part`, naming the parts, where a part placed or traced onto a face would share ground with another part on it (ADR 35).

**In memory.** The engine holds the scene and its undo history; no edit or drag sends a request.
- *Undo.* One history covers geometry and wiring alike: a snapshot per step, the last 200 kept.
- *Save* serialises the whole scene once and writes it as a new snapshot. A host shows unsaved changes with a dot, saves on Ctrl+S, and mirrors the draft in the browser's storage, offering "Restore unsaved changes" after a crash. **(amended 2026-11-27, spec #908)** The draft is mirrored after each committed step, a drag, a typed value or a menu action, once the page is idle, never during a drag's previews, and dropped on Save.

**Benchmark.** Each operation completes within one frame (16 ms) on a large house on a mid-range laptop. It is a benchmark, not a time a test asserts.

**(amended 2026-11-27, spec #896 ticket 11)** The benchmark is `bun run bench:scene`, a bench target of `crates/scene` that no test and no gate step runs. It runs natively, not in WASM, on the machine at hand. The large house, **(amended 2026-11-27, spec #908; made 2026-11-28, #930)** step 2's: an L-house under a hip roof, four dormers and a garage, **(amended 2026-11-29, #961)** its south face filled and wired into two strings, 84 elements, made through the engine, saved beside the benchmark (`crates/scene/benches/operations/house.json`) and read by the browser's drag measurement too; its chimneys are added once ADR 35's roof items reach the engine (#909). The garage is a building of its own beside the house. Until then the largest special construction by count of elements, the house with a terrace cut into its roof (ADR 35), 34 elements, was the large house. The browser's drag frame, one preview, one mesh update and one redraw, is measured in Chromium. **(amended 2026-11-28, #930)** The owner names the reference laptop: a 12th-gen Core i5 U with Iris Xe, 8 GB, 1080p60, and budgets are CPU-denominated. This host, an i5-14500 with a UHD 770, draws on its GPU under Chromium's GPU flags (`SUNREYE_GL=gpu`, `apps/home/web/gpu.ts`), and `bun run bench:editor` measures there: the benchmark house dragged over 60 previews at the Hoch quality Auto picks on the reference laptop, at 4× CPU throttle, the main thread's time for the frame divided by a calibration loop's under the same throttle, its median and longest, in five runs of one fresh browser at a time. The frame is timed alone: the GPU finishes each before the next begins, so no draw call waits on the last frames' queue. The GPU's frame time is reported apart, from the browser's timer, and "unavailable" where it has none. The target, one drag frame within 16 ms of main thread at 4×, is reported and no test asserts it. Each operation is measured alone on that house loaded afresh, what it needs first (the lines Roof from lines names) left outside the measurement; so are the smallest rectangle, **(amended 2026-11-28, #932)** a `pick` straight down onto the house's free north face, between its dormers, and **(amended 2026-11-29, #961)** four drags over 60 previews: the whole house, a lay row on the free face, a module moved and a field resized. It reports each one's median and longest time and judges none. The crate's tests run each of the benchmark's operations and its drag once, read no clock, and check that the document is that L-house, so the benchmark cannot fall behind the engine.

**One user.** No multiplayer for now: one person edits a plant at a time, without reservations or locks.

**Touch.** A long press stands for the right click, the wall spot's menu (ADR 35) included. **(amended 2026-11-28, #929)** A long press is a finger held 500 ms without moving off its place; the mode gives that press up, and what is left of the gesture is nobody's. On a module it lifts the module after 300 ms as a held click does: a finger that then moves drags it, and one lifted without moving opens the menu. The modes are buttons in a mode bar. A Snap toggle stands for Alt. **(amended 2026-11-27, spec #908)** A *Mehrfach* toggle stands for Shift: while on, a tap adds an object to the selection or takes it out and a one-finger drag draws a selection box; Esc or a mode change turns it off. Both toggles sit at the foot of the mode bar (ADR 35, *Zones*). **(amended 2026-11-28, #929)** Snap is on until it is turned off, and then stands for Alt held; Mehrfach stands for Shift held while it is on.

**Filters.** The host restricts what is pickable and which modes exist, by stage of work. Home's:

| Filter | Pickable | Modes |
| --- | --- | --- |
| Dach | buildings, parts, faces, edges, points, openings, obstacles, ground items: ground surfaces, fences, car places, ground rack fields | Select, Move, Rotate, Resize, Edit shape, drawing tools |
| Module | roof faces (opening the roof view, ADR 32), modules, module fields, roof items | Select, Move, Rotate, Resize, Lay row |
| Verdrahtung | modules, optimizers, micro-inverters, strings, AC circuits | Select, Wire |
| Equipment | inverters, batteries, meters, wallboxes | Select, Move, Rotate |

Everything else stays visible and is not pickable.

**(amended 2026-11-27, spec #908)** Home's builder levels (ADR 35, *Layout*) choose the filter: Buildings and Surroundings choose Dach, Modules Module, Strings Verdrahtung, Equipment Equipment; drilling into an object keeps its filter, and there is no other filter control. Neighbours (ADR 33) are pickable in Dach. At the inspector's root, and when an empty scene first opens, the filter is Dach.

**(amended 2026-11-27, spec #908)** What the editor's step settled:
- *Keys.* Rectangle B, Roof from lines F, Lay row P, Wire W, Duplicate Ctrl+D. A key works only in a filter that offers its mode.
- *Esc* takes back the innermost thing, one press each: a running drag is cancelled; then an open menu or value box closes; then an open drawing chain ends, its unclosed building taken out, the drawing tool kept; then the mode returns to Select; then the roof view is left (ADR 32).
- *Hover.* With a mouse or pen, the nearest pickable object under the pointer is outlined faintly before a click; touch has none.
- *Rotation's zero.* Rotate's value box shows and takes the angle turned since the drag began, in degrees, clockwise seen from above, as the engine's rotate. It carries no absolute heading; a face's azimuth stays in the inspector (ADR 17).
- *Shallow views.* An arrow or ring seen within 15° of end-on is hidden, and the free drag on the ground is hidden while the camera is under 15° above it: there a small pointer move throws the object far.
- *Roof from lines.* A tap on a line picks its drawing's lines. Every outer line starts as an eave, so the roof is hipped; a tap on an outer line makes it a gable end and a second tap an eave again, shown by the line's style and named beside the pointer. The menu marks a step. Enter or "Dach erzeugen" makes the roof at once, its eaves 3 m high and its pitch 35°, one undo step, and leaves it selected in Resize.
- *Pulling up* is no operation and no mode of its own: Resize's eave-height and pitch handles, each drag one finished undo step, or a height or pitch typed in the value box. No drag stays open between gestures.
- *Duplicate* (Dach only: buildings, parts, obstacles, ground items) places the copy at once, 1 m east past the original's far side, or 1 m past whatever building stands there, and so on: it is never refused. One undo step; the copy is selected in Move, so moving it is the usual drag. A copy that follows a pointer with no button down was rejected: a hidden state, and a finger has no hover. An equipment object names its own device and is not duplicated; modules are ADR 35's.
- *Engine reads and operations added:*
  - `pick`, a ray: the nearest element struck, its kind and the point struck, and on a wall the wall spot. What lies in front blocks: the editor drops a hit the filter does not let pick, and never picks through it. **(amended 2026-11-27, #920)** Only roof faces and walls have a surface, so only they are struck; the hit names its part and building. Points, edges and drawings are found by `nearby`; items have no extent in the engine and are not struck. The wall spot's place along is metres from its edge's start, as a wall item's offset, and its height is above the wall's foot there, what its part stands on.
  - `nearby`, a place, a level and a radius: the points and edges within reach, the snap candidates. The editor keeps no geometry and no index of its own. **(amended 2026-11-27, #920)** The level is what a part stands on (ADR 30): the ground, a height or a roof face. A part's points and edges lie where it stands; a drawing's, on no part yet, lie on every level. A level on no roof face is refused as `read` refuses an id. Reach is measured seen from above; each list comes nearest first, a point at its exact stored place.
  - `pick` and `nearby` answer during a drag too, the one exception to `drag_running`: they edit nothing and are no step. They answer against the scene as last previewed and leave out what the drag moves, its ids and what they are made of, so nothing snaps to its own old place. Read, save and the smallest rectangle stay refused. **(amended 2026-11-28, #932)** `elements`, below, answers during a drag too, leaving nothing out.
  - **(amended 2026-11-28, #932, owner rulings on #923 and #924)** `elements`, no argument: every element of the scene by id, its kind (a building, or a kind of derived value), the building it is of (a building names itself), the part it is of where it has one (a roof face's, a wall-line edge's (the last part over it, whose wall is drawn under the edge's id), a wall-line point's, an item's; none for a drawing's lines and points) and each part's standing. Ids and owners only, no geometry: the editor looks among them instead of keeping a list of what answers named. During a drag it lists the scene as last previewed and leaves out nothing, so a refusal naming the dragged building is drawn red.
  - **(amended 2026-11-28, #932)** *Kept meshes.* The engine keeps each building's meshes between calls, and its roof faces and walls as one triangle mesh with a bounding-volume hierarchy (`parry3d-f64`; its f64 build, so a hit lands where the engine's own ray test puts it). A step re-meshes only the buildings it changed; `pick`, `nearby` and `elements` build none, and what a drag leaves out of them is worked out once per preview. A cancelled drag gives back the meshes it began from. Of a ray's hits equally near, the first building's is answered, and in it the lowest id.
  - `placeTemplate`, a template, a corner and a turn: ADR 35's templates as generators, the L-house one building of two parts, each building keeping its recipe.
  - `duplicate`, ids: the engine finds the copy's place.
  - Resize's `eaveHeight` handle: a part's id and metres; its faces keep their pitch and its ridges rise or fall with it.
  - Move, Rotate and Resize refuse a building made to touch another (`touching_building`), and Move a dormer onto another (`overlapping_part`). **(amended 2026-11-29, spec #909 review:** Rotate too**)** The checks are the engine's, as the editor holds no geometry.

**(amended 2026-11-27, spec #908 ticket 2)** What templates, Duplicate, the eave height and the collision checks settled:
- *Place template* is `placeTemplate` (a template, its wall line's north-west corner before any turn, a turn about that corner; no turn is 0). Its building is made by a generator and keeps that generator's recipe (ADR 30); the sizes are ADR 35's. It is refused where a ready roof is: `touching_building`, naming the building in the way.
- *Duplicate* is `duplicate` (ids of buildings and parts), an operation like any other: one undo step, and its answer names the copies' ids as created. Obstacles and ground items join it when the engine has them (#909). An id the scene lacks is refused (`unknown_id`), as is one of any other element (`wrong_kind`); the copies' place never is. **(amended 2026-11-29, spec #909 review:** a dormer's copy that lands off its face is kept, with a warning (`off_face`) naming the copy and the face**)**
  - *What is copied.* A building as a building of its own, with its recipe and its items. A part as a part of the same building, with the parts standing on its faces and the items on it; its building's recipe goes, as a part more is no roof it makes. A part named beside its building is copied once, with it. The engine knows no kind of item yet (ADR 30): a kind that is not copied, as an equipment object, is left out by the ticket that brings it. A copy is numbered in its originals' order of ids.
  - *Where.* All copies go east by one offset, so a group keeps its arrangement: their west side 1 m past the originals' east side. While a copy's wall lines would touch another building's, or a copied dormer would share ground with a part on its face, they go on to 1 m past the nearest far side of what is in the way. Only what Move refuses is in the way: a part of the copy's own building is not, a drawing is in none and has none in its, and a dormer's copy may land off its face.
- *Resize's eave-height handle* is `eaveHeight` (a part of the building, and the part's new eave height above what it stands on, the number a read gives): a typed height and a drag send the same value.
  - Without a recipe the part's eave height is written, and its level faces' heights go as far. Pitches and base edges stay, so the ridges go as far too.
  - With a recipe every height of it goes as far as that part's eaves do, and the building is made again: a ready roof of several parts, and an L-house, rise as one.
  - Refused: a height under 0, or of 0 but for a part on a face (`invalid_number`); a part under a fixed face (`fixed_face`), whose corners would stay behind; a part that is not the building's (`unknown_id`, `wrong_kind`).
- *A building made to touch another.* Move, Rotate and Resize are refused (`touching_building`) where a building they moved, turned or sized has a wall line that touches, crosses, lies in or lies round a wall line of another building it stood clear of before, naming the buildings in the way. "Before" is the scene the operation runs on, in a drag the scene from before the drag.
  - Two buildings that touched before, as two building models imported wall to wall, are not this edit's doing: they are moved together, sized, and dragged clear of each other. Once clear, they are refused back.
  - Some points of a building moved or turned are checked as the whole is. Move point is not: no edit of a shape is refused between buildings (ADR 30).
- *A dormer moved onto another.* Move is refused (`overlapping_part`) where two parts standing on one face share ground that did not before, naming both. Cheek to cheek they share none. Rotate and Resize are not checked between parts. **(amended 2026-11-29, spec #909 review:** Rotate is, as Move is. Resize stretches the whole building, its parts with it, so it cannot lay one part over another and is not checked**)**

**(amended 2026-11-27, spec #908 ticket 3)** What the editor's first code settled:
- *The controller holds the camera.* A canvas tells the controller its size and each pointer as a ray made through the camera the controller last published; the controller judges screen distances by showing the ray on that canvas again. So a drag that navigates is the controller's, and tested without WebGL.
- *Answers reach the renderer past the controller.* A pass-through in front of the engine tells each call and its answer: the canvas draws from it, and the controller's tests record with it. The view state carries no mesh.
- *Rectangle* takes two releases on the ground, each a corner, and draws on the second with one `drawRectangle` at 3 m eaves. The first corner is the mode's, not an engine drag: nothing blocks Save or undo between the clicks. A second corner the engine refuses leaves the first; Esc drops it.
- *Save.* One Save runs at a time. The host's store answers that the version is kept, or why not: the core's code, or none where the core was not reached. A step made while a Save is under way keeps the dot. The layout applies from the midnight that began today where the person is, until the inspector's foot chooses the day.

**(amended 2026-11-27, spec #908 ticket 4)** What selecting, the filters and the menu settled:
- *A click picks* from `pick`'s hit the first kind the filter lets pick of its part, its building and, on a roof face, the face: in Dach the part, in Module the roof face. A wall offers no face, so in Module it picks nothing, and nothing behind it.
- *The box* takes, of the parts (Dach) or roof faces (Module) whose meshes show wholly inside it, those not yet selected, and adds them to the selection; it never takes a building. **(amended 2026-11-28, #932)** The editor looks among the parts and faces the engine's `elements` lists, with no geometry of its own; their meshes are read when the box is let go.
- *A right click* on an object already selected keeps the selection; on another it selects that one; on nothing it clears it, and a menu of what can be added there opens where the filter offers any. It keeps a wall's spot even where the filter picks nothing there.
- *The menu* offers Move, Rotate and Resize once their modes are built and the filter offers them, Delete and Properties in every filter. Delete takes roof faces only where the filter lets pick parts (Dach): in Module a stage never touches what it does not own, so on a face the menu shows Delete with the editor's own `roof_not_here` and the key does nothing; #910 makes it clear the face's modules. A verb whose operation does not take every selected kind says `wrong_kind`; Resize on several objects says the editor's own `one_object`. Every engine code and the editor's own are worded in German and English.
- *Forgetting.* An edit, undo or redo drops deleted ids from the selection, the hover outline and what Properties names. The wall spot goes with any step taken, a left click, a box and a filter change. A filter change also drops the hover outline and closes the menu.
- *Hover* is Select's: a mouse or pen moving with no press under way; it goes when the pointer leaves the canvas.

**(amended 2026-11-27, spec #908 ticket 5)** What Move, Rotate and undo settled:
- *The gizmo* stands over the middle of the selection's extent, on its top, read from the engine before each drag and after every step; during a drag it follows the drag's own values, as reads are refused then. The eave arrow follows the selection's first eave, the lowest face with a base edge, and is left out where it runs within 1° of a ground axis, so a flat roof shows the ground axes only. Rotate turns about that middle. An arrow starts 30 % of its length out from the middle, which is the free drag's.
- *A press anywhere but a handle* does what it does in Select: it selects, Shift adds, a Shift-drag boxes, a drag orbits. A handle takes a press within its 44 px target; where two are in reach, the nearer.
- *The value box's fields.* An arrow's drag has one, the distance along it in metres; the free drag two, the distance and the direction it went, degrees clockwise from north; Rotate one, the angle. Every value counts from the press.
- *Typed values* go together: Enter in any field sends every field, so a pair half typed is never applied, and leaving a field applies nothing. They are one undo step each way: during a drag it is previewed and committed, ending the drag; after a drag it takes that drag's step back and runs in its place, so the drag and the typing are one step and an angle typed is exact; with no step behind the box, as after a press on a handle that never moved, it is a step of its own. Values the engine refuses leave the step before them and show why. The box closes on Esc, a press off the handles, a right click, a filter change, another step (undo, redo, Delete) and a mode change.
- *A press on a handle that never moves* begins and cancels its drag: no step, and the value box opens at 0 to type into.
- *A refusal's ids red.* A refusal names buildings and parts, which have no mesh of their own. **(amended 2026-11-28, #932)** The controller draws them red with the faces and walls `elements` lists of them, during a drag too; nothing is read before a drag. A release after a refused preview commits the last valid shape and keeps the reason and the red until the next step.
- *During a drag* the controller refuses Save, undo, redo, Delete, a mode, a filter change and the right button without calling the engine, and takes their keys from the browser. A second pointer going down cancels the drag, as Esc and a cancelled pointer do. Two-finger navigation is the touch ticket's.
- *Shallow views* are judged on the line of sight to the gizmo, on the selection's top, rather than to the camera's target: what counts is how the handle is seen.
- *Not yet:* a roof item's ring in its face waits for roof items in the engine (#909); the engine's rotate takes buildings, parts and points.

**(amended 2026-11-27, spec #908 ticket 6)** What Resize, Edit shape and Duplicate settled:
- *One object.* Resize and Edit shape take one selected object; with several selected they show no handles and ask for one. Their handles stand on the model where the engine's reading puts its elements, whatever the camera: a part's on its eaves, its walls' foot plus its eave height.
- *The building of a part.* Resize names a building and a click in Dach selects a part. **(amended 2026-11-28, #932)** `elements` names a part's building; the controller searches no building.
- *Resize's handles.* Every wall-line edge of the selected part has one in its middle and every corner one on it; every roof face with a pitch one in the middle of its mesh; the part one for its eave height, in the middle of its wall line. An edge the engine does not size, as a step's of an L-house, is refused on the press (`wrong_kind`) and says so.
- *Resize's value box* shows sizes, not what the drag added. An edge's field is how far the building reaches behind that edge, square to it, over all its points: the number the engine's stretch holds still, and on a rectangle the length of the walls the edge ends. It is called the length where the edge goes out more east or west, the width where more north or south; a corner has both, the length first, or one where its edges lie on one line. A pitch handle's field is the face's pitch, the eave-height handle's the part's eave height as a read gives it. A typed size sends the same Resize a drag does.
- *The pitch handle's drag* keeps the face's low edge and takes its middle as far up or down as the pointer: the pitch whose rise over the same run is that much more. A height seen from straight above cannot be dragged; its handle still opens the value box.
- *Handles follow a drag.* The engine refuses reads during a drag, so the controller keeps the reading its handles were made from and folds each preview's answer into it, the elements it already holds only; after the drag it reads again.
- *Edit shape's handles* are the selected part's wall-line points and edges; a selected building's are all its points and edges, its drawn lines on the ground. A point's drag is `movePoint`, an edge's a `move` of its two points: one operation, so one drag. Both show how far and which way the pointer went. A press in reach of a point and an edge takes the point.
- *What is picked.* A press on a point or an edge picks it, apart from the selection, which stays the object edited: the mode shows it, and Esc drops it after the value box. A right click on one picks it and opens the mode's own menu in place of the selection's verbs: Insert point and Delete on an edge, Delete on a point. Insert point goes where the edge was pressed, metres from its start. Delete, from the menu or the key, takes out what is picked, a point by `deletePoint` and an edge by `delete`; with nothing picked it takes out the selection, as in Select.
- *A refusal's faces and walls red.* A face and a wall are drawn with the mesh under their own id, so a refusal naming them during a drag needs no read.
- *A double click* is two clicks without Shift, Ctrl or Cmd on one place within 400 ms of the editor's clock. In Select, Move, Rotate and Resize, whose click selects, it enters Edit shape where the filter offers it and the second click left an object selected; in a tool mode the two clicks are the tool's. A press that begins a handle's drag is no click: two presses on a handle keep the mode and its value box. The menu offers Edit shape too, for one object.
- *Duplicate* is offered where the filter builds Move and lets pick a kind it copies, which of Home's filters only Dach does. It copies what is selected, but a part is copied with its whole building (**amended 2026-11-27, #936**): someone who clicks a house and presses Ctrl+D means another house, so the editor sends the building's id when the selected part stands on the ground or at a height (an L-house's wing too), and the part's own id when it stands on a roof face, a dormer, which is copied as a part (its recipe goes, ADR 30). **(amended 2026-11-28, #932)** Both the building and the standing come from `elements`. The engine's `duplicate` still takes both kinds; the copied building is selected in Move, and a Move onto the original is refused (`touching_building`) like any other. The copies are selected in Move: a building's is the one created element without a value, a part's the created part whose wall line is its original's carried east, as the parts standing on its faces are copied with it and not selected.
- *Keys.* S, E and Ctrl+D; a key works only where its action is offered.

**(amended 2026-11-27, spec #908 ticket 9)** What the inspector, templates and the draft settled:
- *Drilling.* The selection is what the inspector shows: picking in the canvas drills to it, and clearing it drills back to the level it was picked in. Back goes out one step: from the selection to its level, from a level to the root. The level stays while a selection comes and goes, and its filter with it. A host without levels has no root list.
- *The inspector's numbers* are the engine's values for the selection, read with the read that outlines it, so they cost no call of their own. A part's eave height and a roof face's pitch take a typed value, one undo step each: the eave height as Resize's `eaveHeight` handle, the pitch as `setPitch`. A value the engine refuses changes nothing and says why. The others are shown.
- *Save's answer.* The host's store answers a kept Save with the instant the layout applies from and its warnings in the host's words; the foot shows them until the next Save. The day chosen in the foot is the layout's from its midnight where the person is.
- *The draft mirror* is written by the first idle moment after a committed step; one that comes during a drag writes nothing and waits for the next. It is dropped once a Save is kept with no step made since; a step made while a Save is under way keeps it. The offer to restore it is answered by Restore, which loads it as a step, so the dot shows, or by Discard, which drops it; a step taken instead of answering writes over it and so declines it.
- *Templates* are offered in the inspector, not over the canvas, while the scene opened empty and no step was taken; "Leer beginnen" calls no engine. A template's building is selected and Resize chosen.
- *Ready roofs* are 10 × 8 m, eaves 3 m, top 7 m, unturned. From the Buildings level's list one is centred on the origin in an empty scene, else its west wall stands 1 m east of every building's easternmost point, so none is in the way. From the menu of a right click on empty ground, where the filter offers a drawing tool (Line, Rectangle, Roof from lines), one is centred where the ground was struck; one that would touch a building is refused (`touching_building`) and says so. In other filters a right click on nothing opens no menu.
- *Ready dormers* are 2 × 1.5 m. From the menu of a right click on a sloped roof face where parts are picked, a dormer's middle is where the face was struck; from the inspector's list, offered while one sloped roof face is the selection, as in Module, it is the middle of that face's mesh. What either made is selected where the filter picks it; in Module, which picks no parts, the face stays selected and its roof view open, so a stage never selects what it does not own.
- *Where a ready shape goes* is decided by where it was chosen: a choice from the menu takes the menu's place, one from a list the list's, even while the menu is open; choosing either closes the menu. The host tells the controller which (`act(action, "menu")`).

**(amended 2026-11-28, spec #908, #941)** What the inspector's lists and numbers settled, in place of "the others are shown" above:
- *Lists.* Each level lists the scene's objects of the kinds it owns, from `elements`: Buildings each building with its parts under it (a part standing on a roof face is a dormer, a building with no part a drawing), Modules each roof face under its building; Surroundings, Equipment and Strings list nothing until their specs bring kinds (#909, #910). Objects are numbered in id order within their kind; a building with a name is called by it (#944). A row clicked selects its object as a click on it in the canvas would, a roof face opening its roof view; the list is read again after each answer, but not after a drag's previews: its end does.
- *Lengths.* A building's and a part's length and width are Resize's (#925): how far it reaches behind its most easterly and its most southerly wall-line edge, read as Resize's handles are, so they cost the reads of the building and its parts, made only while one building or part is selected. A typed one is that edge's Resize.
- *Position* is the middle of the extent of the building's or part's points, east and south of the scene's origin in metres: where Move's gizmo stands but for overhangs, and exact, as a mesh's corners are single floats. A typed one is a Move by the difference.
- *Rotation.* The engine stores no heading, and `rectangle`'s turn holds only modulo 180°, 90° for a square, so a typed 200° would read back 20°. The inspector shows no absolute rotation: its turn field takes an angle to turn by, clockwise seen from above, about the middle, as Rotate's ring does (*Rotation's zero*), and shows 0 again.
- Each typed value is one undo step. A refused one changes nothing, and the refusal shows under the numbers too: the status line is hidden while a sheet is pulled up.

**(amended 2026-11-27, spec #908 ticket 7)** What snapping and drawing settled:
- *Snapping* is the editor's, from `nearby`'s candidates within 16 px of the pointer. A point in reach wins, then an edge's middle, then the place on an edge or on the eave nearest the pointer; else, from a chain's last point, the direction within 3° of 0°, 45°, 90° or 135°, of the eave, or parallel or square to an edge within six times that reach, its length kept. A point snapped to is handed on at the place `nearby` gave, so the engine joins it. A turn of the ring snaps to a multiple of 45°, or to the turn that lays the selection's eave on a ground axis, named the eave. Alt held snaps nothing.
- *The eave* is the base edge of the roof face a chain is drawn on, read from the engine: a part's own outline is not offered on its face (owner's ruling on #920). On the ground there is none.
- *The level.* A chain whose first click strikes a roof face of the selected part is drawn on that face; any other on the ground. The level holds for the chain, and Roof from lines makes its part stand on it.
- *Line* draws each click after the first as one `drawLine` from the last click's place, one undo step. A chain is unclosed while its drawing's lines close no loop. Its end, by Esc or a click on its last point, takes its drawing out where it is unclosed; its first click takes out, each by one delete, every drawing the engine's answers named that is unclosed, but the one it starts on: the drawing of the point or line it snapped to. Undo, redo or a menu step ends a chain and takes nothing out.
- *Outer lines* are those of a drawing on the outer round of what its loops enclose, seen from above, found from the places the engine's answers give; a line between two loops is never an eave. A tap on a line of another drawing picks that drawing.
- *Enter* makes the roof in Roof from lines; on a focused button it presses the button, as Space does.
- *The menu* in Roof from lines offers Step on an outer line and "Dach erzeugen" wherever lines are picked; a step is no gable end.
- *Made at 35°.* The roof is first made at a top 1 m over its eaves; every face's slope grows with the rise by one factor, so its steepest face tells the top at which it rises at 35°, and the roof at that top takes the first one's place: one undo step. The ids the first one gave out are not given again. Without eaves the roof is level and made once.
- *A mode's own action* (Edit shape's Delete, Roof from lines' Step) leaves the mode to forget what it held: a step marked keeps the lines picked.

**(amended 2026-11-29, spec #909)** What the scene features' grilling settled:
- *`set`* (ids, a property, a value) sets what no handle sizes: a building's name, a part's colours and its open mark, a face's covering and its pitch's confirmation, an opening's night light, a finish, a car place's device, colour and body. No value clears it. It takes several ids in one undo step; a property an id's kind has not is refused (`wrong_kind`). *Set overhang* and *set pitch* stay their own: they change a shape.
  - **(amended 2026-11-29, #944)** On the wire it is `{op: "set", ids, property, value?}`; each property reads its own value: `name` and the colours a string, `open` and `pitchConfirmed` a boolean (false clears), `covering` one of the coverings. A refused name answers `invalid_name`, a colour not `#rrggbb` `invalid_colour`. It keeps a recipe, and a building made again from its recipe keeps all it set. A part's colour reaches the browser on its meshes: each face's and wall's mesh carries the tint, so a drag's previews, which answer meshes alone, draw it. An open part's walls answer empty meshes under their edges, as a dormer's back does, and each post is a mesh under the id of the point it stands at, its radius 6 cm. The editor offers a custom colour as `#rrggbb` typed: the kit has no colour picker. A building's name is offered on its page and on its parts', since a click in Dach picks a part.
- *A face spot and a ground spot* are as the wall spot (ADR 35): where a right click struck a roof face or the ground, held by the page and forgotten as the wall spot is. "Hinzufügen" on a face offers a roof chimney and a roof window, the new one's centre at the spot; on the ground an obstacle, a ground surface, a fence and a car place, its middle at the spot. One that does not fit there is not added, and the menu says why.
- *Added from a group or "+".* A roof item needs a selected face and takes the free place nearest the face's middle, in its kind's usual size; a face without room takes none. A ground item goes on the ground under the screen's middle, in its kind's usual size. **(amended 2026-11-29, #953:** on the free ground nearest it, ADR 35**)**
- *A fence* is drawn as a chain, in a mode as Draw line that ends with Esc, and shaped after with Edit shape's handles: its points are moved, inserted and deleted.
- *Duplicate* takes obstacles and ground items as it takes buildings. On an opening or a balcony it is ADR 35's: the free place to its right on its wall. On a roof chimney or a roof window: the first free place to its right on its face, else the first free place on that face, else none. Existing PV is not copied. **(amended 2026-11-29, #947)** Items of a kind are copied alone (anything else named with them is `wrong_kind`), and one whose wall has no free place is refused (`no_room`).
- *An opening* is never moved to another wall: a drag keeps it on its own.
- *Earlier* is the lower id. Nothing reorders ground surfaces.

**(amended 2026-11-29, #945)** What openings brought to the operations and the editor:
- *Add* is `add` (an object and a place), one undo step; its answer names the new id as created, and its building keeps its recipe. The object names its kind and that kind's values, each left out its kind's usual one (ADR 35). The place is one of: `on`, a building or a part, for the first free place on one of its walls (`no_room`, naming it, where none has room); a part, a wall-line edge and an offset; or a wall spot as `pick` answered it. Where it breaks its kind's rule it is refused, naming the wall's edge, the open part, or the openings in its way; a size that is no positive number names nothing (`invalid_number`).
- *Move* of an opening takes it along its wall as far as the offset goes that way, and a window up by `up`, metres, which only an opening takes. An opening moves alone: named beside anything else it is refused (`wrong_kind`, naming it).
- *Resize* has an opening's handles `width`, `height` and `sill`: the id is the opening's and the value the size. Its near end stays where it is.
- *A drag keeps an opening on its wall.* A preview of its Move or Resize is not refused at its wall's ends, under its top edge or on the ground: the engine stops it there and answers where it stands, never under 0.4 m wide or high. A preview onto another opening is refused, so the last valid place stays. An applied operation, as a typed value is, is refused instead. Both name the opening, then what is in its way.
- *New codes:* `past_wall_end`, `above_wall_top`, `door_off_ground`, `overlapping_opening`, `open_part` and `no_room`.
- *Reads.* An opening has an extent: `pick` strikes it (`opening`, with its part and building) and answers no wall spot on it; `elements` lists it with which opening it is. Its derived values are its kind, part, edge, offset, width, height and sill, its lower corner at the wall's start side and the level direction its wall runs, both none where no wall is built, and whether it needs a new place. Its mesh names runs of its triangles by finish, `frame`, `glass` or `leaf`: the host has the materials.
- *Handles.* In Move one handle in an opening's middle slides it along its wall, a window up and down too; the value box shows the distance and the way up. In Resize one on its far side sizes its width and one on its top its height; the sill is typed, or moved. Rotate and Edit shape have none for it, and their verbs in its menu say `wrong_kind`.
- *Adding in the editor.* A wall's menu offers the four openings after its part's verbs where the filter picks openings. One refused at the wall spot stays in the open menu with its reason in its place, and what is in its way is drawn red. The add list shows on the Buildings level and on a selected building, part or opening, and the phone's "+" wherever a wall stands: it adds on the selected building or part, a selected opening's part, else the first building that has a part. The new opening is picked.
- *Lists.* The Buildings level lists a building's openings under it after its parts, each named by what it is and numbered among its like: "Fenster 1", "Haustür 1".

**(amended 2026-11-29, #950)** What obstacles brought, in place of what is said above of the operations' kinds; ADR 35's *Obstacles as built* has the detail:
- *Add* has a fourth place, `ground`, a point on the ground; only what stands on the ground takes it.
- *Move, Rotate, Delete and Duplicate* take obstacles beside buildings, parts and points, one step for the group; Move refuses them beside an opening. *Resize* has their `width`, `depth`, `length`, `radius` and `height`.
- *The ground spot* offers the obstacles, and the Surroundings level lists them and adds them under the screen's middle. **(amended 2026-11-29, #953:** on the free ground nearest it, ADR 35**)**

**(amended 2026-11-29, #951)** What ground surfaces, fences and car places brought; ADR 35's *as built* has the detail:
- *The ground spot*, on the ground or on a ground surface or car place, offers them after the obstacles; the Surroundings level and the phone's "+" add them under the screen's middle. **(amended 2026-11-29, #953:** on the free ground nearest it, ADR 35**)**
- *Fence* is a drawing mode of Dach: the second click adds the fence through the first two, each click after it is one more point and one step, and Esc or a click on its last point ends the chain with the fence picked. An undo amid the chain ends it.
- *Edit shape* shapes a fence by its points; *Resize* has a ground surface's `width` and `depth`, a car place's `width` and `length`, and a fence's `height`.
- *The inspector* sets a ground surface's or a fence's finish, and a car place's loadpoint, colour and body; a body is uploaded through the core's car bodies.


**(amended 2026-11-29, #948)** What roof chimneys brought to the operations and the editor:
- *Add* takes a roof chimney (`roofChimney`, its width, depth and height) on a roof face: `{part, face, centre}` exactly, which is a face spot, or `{on: face}` for the free place nearest the face's middle (`no_room` without). A wall's place takes no roof item, nor a face's an opening (`wrong_kind`).
- *Move* slides a roof chimney in its face by the plan offset; *Rotate* turns it in its face about its own centre, whatever centre is named. Either takes roof items alone (`wrong_kind`, naming the others). A drag's Move stops at the face's edge and slides along it; a typed one off the face is refused (`off_face`, naming the chimney and its face).
- *Resize* has a roof chimney's handles `width`, `height` and `depth`.
- *Duplicate* copies roof chimneys alone, picked; Ctrl+D copies nothing a Duplicate does not take, so on a roof face it stays the browser's.
- *Reads.* `pick` strikes a chimney as a `roofItem`; `elements` lists it as `roofChimney`; its values are its place, size, turn, its foot's four corners and its top. A right click on a roof face keeps the face spot, as a wall's keeps the wall spot.
- *Editor.* In Module a chimney is picked as a roof item; Move's arrows and Rotate's ring act on it as on any selection, so the ring in its face is built; in Resize three handles stand on its lid: its right edge, its upper edge and its middle. The Modules level lists it under its building after the faces, "Schornstein 1"; a selected face or chimney offers it in the add list and the phone's "+".

**(amended 2026-11-29, #949)** What roof windows and existing PV brought to the operations and the editor; ADR 35's *Roof windows and existing PV as built* has the detail:
- *Add* takes `roofWindow` (width and length, each its usual size where left out) and `existingPv` (both required) on a roof face as a roof chimney is placed; the builder adds only the window.
- *Move*, *Rotate*, *Resize* and *Duplicate* take a roof window as a roof chimney, with Resize's `width` and `length` (a chimney takes no `length`, a window no `depth` or `height`: `wrong_kind`). A move, a size or a place that lands on another roof item but two chimneys is refused (`overlapping_roof_item`), naming the item, then what is in the way.
- Existing PV is read and deleted: Move, Rotate, Resize and Duplicate refuse it (`wrong_kind`).
- *Reads.* `pick` strikes a window as a `roofItem` and existing PV as `existingPv`; `elements` lists them as `roofWindow` and `existingPv`.
- *Editor.* Existing PV is its own pickable kind, `existingPv`, in Module; the menu and keys offer it Delete and Properties only and no handle stands on it. A window's Resize handles stand on its pane's right edge (width) and upper edge (length, along the roof).

**(amended 2026-11-29, spec #910)** What the electrical primitives' grilling settled, in place of the table's rows where they differ:
- *The operations.* `fillFace` (a face, fill rules), `layRow` (a face, a start, an end, an orientation), `autoString` (a face), `wire` (module ids and a string's id or `new`; micro-inverter ids and an AC circuit's id or `new`), `unwire` (those ids), `attach` (module ids, a type; ADR 34). A tap in Lay row is a `layRow` whose start is its end. Modules are moved by `move` and deleted by `delete`; a string's name, device, input, loss, count, tilt and azimuth, a module's orientation, a field's module type and a face's setback are `set`.
- *No clear face.* A field exists only while it holds modules (ADR 34), so clearing a face is `delete` with its fields' ids, from the face's menu, the inspector, or Delete on a face in Module, where it said `roof_not_here`.
- *No proposal.* Auto-stringing makes its strings at once, one undo step; its answer names the modules left over and why. ADR 35's proposal was a state hidden between gestures, which dropped on any other edit, swallowed that edit and was saved unkept: it fails *Understood untaught* as Duplicate's pointer-following copy did. Undo is the way back.
- *Rotate on modules* is a quarter turn of each about its own centre, portrait to landscape, refused where it does not fit; the ring snaps to 90°. A field does not turn off its laying frame.
- *Lay row* runs along its face's across or up, whichever the drag is nearer, never at a slant. Staggered rows are separate rows.
- *Resize on a field* is ADR 34's: it fills what is gained and deletes what is left outside.
- *Modules a shape edit strands.* A face made smaller, or a setback made larger, leaves its modules where they are and flags them "needs a new place" (ADR 30), drawn red. A roof item or a part added or moved onto modules removes them in the same undo step (ADR 35). Save is refused while a module needs a new place, naming them.
- *Reads.* An answer carries modules as places, no triangles: each its id, corner, its across and up vectors and its string, so a host draws all of them in one instanced draw and tints by string. `pick` strikes a module and names its field; `elements` lists modules, fields, strings, optimizers, micro-inverters, AC circuits and equipment objects.
- *New codes:* `mixed_module_type`, `device_placed`; with #960 `no_unwired_module`, `no_free_input`, `no_equal_cut`.
- *Types and lay row as built* (#957). `addType` (a type by value, tagged by its kind: `module` now, the optimizer and micro-inverter types later) copies a module type into the document; `delete` with its id takes it out, refused `type_in_use` naming the fields of it. A module's place is its lower left corner on its face's sheet, across and up from the outline's lower left in metres on the roof; a field's id comes before its first module's, so a Lay row drag's previews keep it. A refusal names the module that would not fit first, then what is in its way: `off_face` and `crossed_setback` the face, `crossed_setback` also a dormer whose wall line it comes nearer than the setback, `overlapping_roof_item` the roof items, `overlapping_module` the modules within 2 cm. Lay row on a face without a field when the document holds no module type is `no_module_type`. The read `keptFree` (a face) answers the roof no module may lie on as triangles, the setback along its outline and round its dormers' wall lines and its roof items' footprints, which the editor shades on a selected face; the rule stays the engine's. `layRow` naming no orientation takes its field's, else portrait. In the editor Lay row (P) is the Modules level's mode: without one roof face selected it asks for a face (`asks: "face"`) and a click selects; a press on the face begins the row's drag, a refused preview keeps the last valid row and draws what the drag made red. Modules are pickable in Module and drawn in one instanced draw; the Modules level lists the fields, shows the document's types apart and offers the host's `library` to add by value, one per name: in Home the core's module types, then its catalogue's modules. Not built here: the ghost before a press and a module's outline when picked; a field's orientation set came with #958.
- *Modules and fields as built* (#958).
  - `fillFace` (a face; `rules`, each optional and never stored: `gap` at least 2 cm, `alignment` `lowerLeft` or `centred`, `keepOut` a margin round what lies or stands on the face; an `orientation`, else its field's, else portrait) fills the free roof row by row from the setback's lower left and joins the face's field. The first column moves in a centimetre at a time, at most five, only where that lays more and never across the setback. Nothing laid is `no_room` naming the face.
  - `resize` with `handle: "field"` (an id, a `side`, a `value` in metres, in under zero) pulls a side of the extent the field's modules cover on their sheet: out fills what it gains in the field's rows and columns from its lower left; in deletes the modules no longer wholly inside. Each module that stays keeps its id, place and orientation.
  - `set` `orientation` on a module turns it a quarter about its own centre, refused where it does not fit; on a field it is the orientation a new module takes. `moduleType` on a field changes all its modules, each keeping its place, refused where one does not fit; a value that is no type is `wrong_kind`. `mixed_module_type` came with wiring (#960, below).
  - `move` takes modules and fields (a field's modules) and moves them in their face's plane, snapped as its lowest-id module is snapped to the others; `rotate` turns each module a quarter on an odd number of quarters.
  - After every operation the engine settles modules: a face whose outline changed on its sheet keeps each module's place on the plan; a roof item or a part's wall line now over a module removes it in the same step; a field removed of its last module goes. A merge carries the smaller face's roof items and fields to the larger.
  - The core refuses a layout whose modules need a new place, `layout.module-place` (pointer `/document`); the editor's Save refuses it first, asks the store nothing and selects the modules.
  - Editor: a face's menu and its inspector in Module offer Fill face and, while it holds modules, Clear face; Delete on a face in Module clears its fields. A module's inspector sets its orientation and removes it, a field's its module type, its new modules' orientation and its removal. Resize stands a handle in the middle of each side of a field. Move's and Rotate's gizmo take modules; in Select a press held 300 ms on a module lifts it and the drag after moves it as Move does, a finger lifted without moving opens the menu and a second finger puts the drag back. Lay row asks for a type (`asks: "type"`) while the document has none.
  - Not built: Lay row's ghost before a press, which needs a read of where a module would lie, as a drag held open on hover blocks Save and reads; an orientation chosen for a face that has no field yet, which lays portrait until its field is set; a picked module's outline; fill rules chosen in the editor, whose Fill face sends the defaults.
- *Wire and auto-stringing as built* (#960).
  - `wire` (`ids`, modules; `into`, a string's id or `"new"`) puts the modules after the string's last in the order given. One named twice counts once; one in another string leaves it; one already in the string moves to its end. `new` makes a string of their field's module type on no input, which `created` names. `unwire` (`ids`, modules) takes them out, and one in no string is passed by.
  - *A new string's name* is the engine's: "String" and one past the number of strings, counted on until no string has it. The word is the glossary's in both languages, and auto-stringing makes several strings in one step.
  - *One module type.* The modules named are all of one type: the string's own modules' where it has any, else the type typed for it (ADR 35), else the first's; otherwise `mixed_module_type` names the modules of another type. Wired, a typed string stores its modules' type and loses its typed count, tilt and azimuth; emptied, it keeps that type. `set` of a field's module type is refused `mixed_module_type`, naming the strings, where one of its strings also runs through a field of another type; else its strings take the type.
  - `autoString` (`face`, a roof face) wires each field on the face apart, its unwired modules in a serpentine: rows from the lowest, a module within 0.4 m up of a row's first in that row, the rows alternately left to right and right to left. The inverter is the first by device id that lists inputs, in its type in the document, else in the limits handed; its inputs no string of it names are free. `pv`'s cut gives each new string its input and length, and the strings take the serpentine in runs, in the cut's order. No inverter that lists inputs: one string for each field, on no input.
  - *Auto-stringing's codes.* Refused: `no_unwired_module` (the face) where it holds no module in no string, `no_free_input` (the face) where the inverter has no free input. Warnings, the step taken, each naming the modules left in no string: `no_equal_cut` where no cut of equal strings holds them, `no_free_input` for a later field's where an earlier field took the last free input.
  - *Editor: the Wire mode.* W in a filter that offers it; opening the Strings level enters it, and so does a string's row clicked, which picks that string until clicked again. The modules to wire are the mode's own, in the order they were selected, shown in the view state and never in the selection, so the inspector stays on the Strings level. A tap on a module adds it or takes it out. A drag from a module replaces them with the modules it crosses; a second finger, or the press taken away, puts back what was to wire before. A press off a module navigates, and a tap there changes nothing. Esc drops them, then leaves the mode; any step not the mode's own drops them too, as it may have deleted them.
  - *Editor: wiring actions.* `wire.into.<string>`, `wire.new`, `wire.unwire`, `wire.drop`, `wire.loose` (selects the modules in no string) and `wire.auto.<face>`, each from the menu, the toolbar or the Strings level; one asked for outside Wire enters it first. With modules to wire, a right click or a held finger opens their menu in place of the selection's: each string, the picked one first, then a new string, unwire and drop. The toolbar over the status line offers the same. A refused step leaves them to wire and says why in the status line. Every string is offered, whatever its type: the engine refuses.
  - *Editor: auto-stringing.* The Strings level offers it for each roof face that holds modules in no string, and a right click on such a face or on one of its modules offers it where the filter offers Wire. The modules its warnings name stay to wire.
  - *Editor: a module's page* offers its string as a choice: none, each string of no module type or of its, or a new one.
  - *Drawn.* In Wire each module takes its string's colour, grey in none; each string's wiring order is a line through its modules' middles from a marker on the first; the modules to wire are outlined in the selection's colour with a line of their own. All are overlays, drawn through the model.
  - Not built: micro-inverters and AC circuits in `wire`.
  - *As built (#961).* A wire or unwire step re-meshes the building's modules alone, from the kept mesh: 477 µs → 15 µs on the benchmark house. Each building re-mesh still costs about 140 µs per module (a house with 5 modules: 280 → 990 µs per edit); a module-move preview is about 2 ms natively and is the cost to watch at 4× throttle in the browser.
- *Labels.* **(as built, #961)** Until #911 brings live values, a selected module's label says its string and its place in the wiring order, a selected string's its module count and cold open-circuit voltage (ADR 32).
- *Benchmark.* **(as built, #961)** The large house has one filled south face (face 28, which faces south, az 0) wired into two strings; fill, lay row, wire, auto-string and 60-step lay-row and module-move drags are measured, and the crate's tests run each once without a clock.

## Open

- **Reference laptop** (owner). The machine the browser's drag frame is judged on.

## Considered options

- **Handles shown on selection** (the session's first round). Replaced by the owner: handles show only in the chosen mode.
- **A turn mode, other transforms by direct drag** (ADR 20, 2026-11-20). Replaced by modes for every verb.
- **Lengths snapped to 10 cm, angles to 5°** (ADR 20). Replaced by magnetic snapping.
- **A request per edit or drag.** Rejected: drags sent a stream of requests and slowed the editor.
- **Several editors of one plant, with reservations.** Not for now.
- **A plain drag that moves a module in Select.** Rejected: a drag meant to orbit moved modules (ADR 20); the held press is deliberate.

## Consequences

ADR 20's handle, snapping, mistaken-drag and context-toolbar rules no longer apply. Every editing test names a mode.
