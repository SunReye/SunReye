# 30. Scene geometry

Status: accepted (2026-11-26), amended (2026-11-27 to 2026-12-02)

## Context

ADR 20 grew one amendment at a time into two geometries: parametric blocks (a rectangle under one of four roofs) and traced free-form roofs, each with its own handles, naming and refusals. Items named a block by its place in a list and a wall by one of four sides, so a traced block, a split edge or a removed block renumbered what stood on it. The owner wants the base systems simple and right before more features. ADR 20 is superseded by ADRs 30 to 35; this one fixes what the scene's buildings are.

## Decision

**One geometry.** Every building is points, edges and planar faces, closed into a solid. A rectangle with a gable roof, a traced roof and a roof taken from a building model are the same thing once made. Templates, ready roofs and taking a roof from a building model are generators: they produce points, edges and faces.
- A generated building keeps its recipe (the generator and its arguments). Move, Rotate and adding items keep it; an edit of its shape or topology drops it, and the geometry is all there is.
- *Resize.* A building that keeps its recipe is rebuilt from it with the new size, keeping the id of every element that survives. Without one, Resize stretches its wall line.

**Building.** A building (German UI: Gebäude) is points, edges, roof faces and walls. It replaces the block.

**Parts.** A building is made of parts, each with its own wall line and roof faces. Parts touch or stack, move together with their building, and are picked alone. A garage against the house, an annex or a stepped roof are parts of one building; a separate garage or a neighbour's house is its own building.
- *Standing on.* A part stands on the ground, the default; at a fixed height; or on a roof face, named by id, whose plane it follows.
- A part standing on or against a roof face cuts its wall line out of that face's module area, as a dormer does.

**Dormers.** A dormer is a part standing on a roof face. Its eave height is measured above that face at the dormer's front edge; a ready dormer sets its default.

**Coordinates.** Metres, right-handed: +x east, −z north, +y up. The origin is the plant's location; heights are from the ground at the origin. Faces are wound counter-clockwise seen from outside; a part's edges run counter-clockwise seen from above. Move and Rotate write into the points: a building has no transform of its own. The scene never turns to north: a 2D view turned to an eave turns its camera (ADR 32).

**Roof faces.** A roof face is a base edge and a pitch. The base edge is the face's lowest level outline edge. A face without one, as a Mansard roof's upper face, measures its pitch from a level line through its lowest point. A flat face is pitch 0 at a height.
- *Stored, not traced.* Traced lines are input only: the scene stores each face's base edge and pitch, and a traced ridge becomes pitches. An outline edge that is a face's base edge is an eave; any other is a verge.
- *Computed lines.* Ridges, hips, valleys and apexes are where the faces' planes meet; the engine computes them. Every face is exactly planar. A 1 mm tolerance applies only to fitting an imported building model.
- *Fixed faces.* An imported face that base edge and pitch cannot express is kept as a fixed face: drawn and shading, not edited. Changing it means tracing it again.
- *Points.* A point stores its plan position (x, z) only. Its height always comes from its faces' planes.
- *Pitch.* Typing a face's pitch keeps its base edge and moves the ridge. Dragging or tracing a ridge solves the pitches of the faces that meet there.
- *A moved point* (Edit shape, ADR 31). A point on a base edge moves that edge, and its faces keep their pitch; a point on a computed line solves its faces' pitches. It is shown red, and refused, only where a face would collapse or cross itself.

**Walls and outlines.** A part's stored outline is its wall line. Its roof outline is the wall line widened by each edge's overhang. Walls close up to the roof above them, gable triangles and steps between parts included; they are derived, never drawn.
- *Eave height* is stored per part: its walls' top, on the wall line, shared by all its base edges. Eaves at different heights are different parts.
- *From the aerial image.* Seen from above, a building almost always sits inset under its roof. Tracing draws the roof's edge, and the walls stand inset from it by the default overhang, which each edge may reduce to zero.

**Overhang.** Every roof-outline edge carries its own overhang: how far, measured level, the roof reaches past the wall below it. It starts at 0.5 m at an eave and 0.3 m at a verge, and is set per edge; a negative one is refused. The overhang continues its face's plane outward and down, so changing it never changes a pitch or a ridge. It shades and carries modules like the rest of its face.

**Tracing.** Tracing is an operation that creates faces. A part narrower than its overhangs set in from both sides takes them shrunk to fit, with a warning.

**Permanent ids.** Points, edges, faces, parts, buildings and objects have permanent ids, never their place in a list.
- An id is an integer from one counter per scene, saved with the scene. The counter only rises, through undo and through a cancelled drag too: an undo step and a drag's beginning hold the scene's state, not the counter, so no id is reused.
- A wall item (an opening, a balcony, an equipment object, ADR 34) names its part, a wall-line edge by id and an offset in metres from that edge's start. An offset past the edge's end flags the item "needs a new place"; the flag is derived on read, not stored (*What items settled*, below).
- A roof item (a module field, a roof chimney, a roof window, existing PV) names its part and roof face by id.

**Ids through topology edits.** Nothing is dropped: an item without a place is flagged "needs a new place" and kept.
- *A split edge:* the start piece keeps the id; a wall item keeps its offset, measured on the piece it stands on. An opening across the split stays on the start piece, and needs a new place if it then reaches past its end.
- *A deleted point* joining two edges: the first, by direction, keeps its id; the other's items are measured again on it.
- *A split face:* the larger piece keeps the id; roof items go with the piece their centre is on.
- *Merged faces:* the larger keeps its id.
- *A deleted edge or face:* its items need a new place.

**Start fresh.** Development is early, so no data is converted: scenes stored before this format are not read. The scene carries a format version field. A core refuses a scene of a version it does not know, and every field it does not know.

**One engine.** One geometry engine, in Rust, runs every operation. It holds the scene and its undo history while editing; its calls and answers are ADR 31's.
- `crates/scene`: the geometry, the operations, the ids and the file format.
- `crates/pv`: the sun, shading, the electrical model and the simulation (ADRs 17, 34); it reads the scene.
- In the browser both are one WASM artifact, built by their one glue crate, `crates/pv-wasm` (ADR 2); natively they run in Home's core.
- `@sunreye/scene` is a thin typed wrapper over it, replacing its TypeScript operations (ADR 25).

**(amended 2026-11-27, spec #896 ticket 1)**
- *The document* is JSON of `version` (1), `nextId` and `scene`. Beside an unknown version and an unknown field, loading refuses an id named twice, an id the counter has not reached and a reference to no element.
- *Beside, then instead.* Until step 2's editor is on the engine, `@sunreye/scene` keeps its TypeScript operations and offers the engine beside them.
- *The handle.* The glue crate names each engine by a number. A reply is a JSON header followed by the meshes' bytes, which the wrapper copies into typed arrays of its own. The wrapper takes an instance of the artifact, so that `pv` can later read the scene in the same memory.

**(amended 2026-11-27, spec #896 ticket 2)** What the roof code settled:
- *A face's plane.* A pitched face passes through its base edge at its part's eave height and rises inward at its pitch; a flat face is level at its height. A base edge is an edge of its own part's wall line. A face without a base edge takes no typed pitch (lifted by ticket 6 for a face on a level line).
- *Where planes meet.* Over a part, the roof is the lowest of its faces' planes: they meet in ridges, hips and apexes. Faces whose base edges meet at a wall-line corner turned inward meet in a valley instead: there the higher of them is the roof. A face is the area of the roof outline over which its plane is the roof.
- *A roof-outline edge* is named by the wall-line edge under it, and its overhang is stored with that edge's place in the wall line. It takes its starting overhang when it is made; a flat roof's edges are verges.
- *Heights are over the wall line.* A part's ridge height is its roof's highest point over its wall line, as its eave height is its walls' top there, so no overhang changes either. A ready roof's top is that ridge height.
- *Area.* A face's area is its own, sloped, its overhang included.
- *Single precision.* Meshes are single precision, and corners that fall together there are one corner: a Zeltdach's two pitches miss one apex by a rounding. Stored geometry and derived values are never rounded.
- *The recipe* is its building's: a ready roof's arguments. A typed pitch drops it; an overhang keeps it. A Move or Rotate of the whole building takes its corner and turn along; one of only some of its points edits its shape and drops it.
- *The document* stores a wall line as its edges, each with its overhang; a face as its pitch and its base edge, or its height; a building's recipe. Loading also refuses a negative overhang, a base edge outside its part's wall line, a face with both or neither of a base edge and a height, and a pitch its face cannot have. It trusts a wall line to close and to run counter-clockwise.
- *Standing* is not stored yet: every part stands on the ground until a part stands on a face (ticket 7, which stores it).

**(amended 2026-11-27, spec #896 ticket 3)**
- *The id counter and drags.* Within a drag each preview counts from where the drag began again (ADR 31). **(amended 2026-11-27, spec #896 owner ruling)** Nothing takes the counter back. A cancelled drag gives back the scene and leaves the counter past the highest id any of its previews answered, a larger preview before a smaller one included: a host was shown those ids, so none is given out again. This replaces ticket 3's exception, under which a cancelled drag took the counter back to where it began.

**(amended 2026-11-27, spec #896 ticket 4)** What tracing settled:
- *A drawing* is a building without a part: traced lines are its points and edges until Roof from lines makes its roof (ADR 31). It has no walls and no roof outline.
- *From lines to faces.* The lines round every loop are the roof outline; every loop is one face. The person names the outline's eaves: an eave is the base edge of the loop it bounds, the first named where it bounds several. A loop no eave bounds is a level face at the eave height, and only where it is the only loop: a face without a base edge is not stored yet (ticket 6). (Ticket 6 stores it: see *Traced* below.) Nothing is guessed from the lines' shape.
- *Solved pitches.* A line two loops share lies where their planes meet. At its end deeper inside both, the two rises over their base edges are one height, which tells one face's pitch from the other's. All pitches then grow together until the roof's highest point over the wall line is the top given. Faces no line joins to the others rise alike.
- *Set in.* The wall line is the traced outline with each side moved in by its overhang, an eave's or a verge's; the outline's points and edges become the wall line's and keep their ids, running counter-clockwise. Every other traced point and line is deleted, the building's unnamed ones too. (Replaced by ticket 6: lines not named stay, see *Tracing part by part*.) A point where a traced ridge ended stays a point of its wall.
- *Shrunk to fit.* Overhangs fit where the wall line set in by them still runs as its outline does and crosses itself nowhere. Where they do not, all of the part's are halved, again until they fit; the answer warns (`overhang_shrunk`) and names the part.
- *Valleys* (ticket 2's rule) hold for wings of unequal pitch and under overhangs. A valley runs on from the walls' inner corner to the roof's edge; where the two eaves overhang unequally, the face that is higher there reaches past its own wall, under the other's overhang. The rule is wrong for a T-shaped house: at an inward corner where one edge carries no face, as the far piece of the bar's eave, the stem's face is taken as lowest over the bar and falls under the eaves. (Ticket 7 replaced the rule: see *Arms*.)
- *Nearly straight corners.* A traced line split by another leaves two edges a rounding off one line. The roof outline's corner between them is computed so that it loses nothing to that rounding where both overhang alike.

**(amended 2026-11-27, spec #896 ticket 8)** What Resize settled:
- *From a recipe.* A ready roof's edge or corner handle changes its width, its depth and, with a west or north side, its corner; its eave height and top stay, so its pitch follows. The building is made again from the new arguments, which it keeps as its recipe. An element survives where the building made again has one of its kind in its place, and keeps its id; one the building lacked takes a new id, one the recipe no longer makes goes. Each surviving roof-outline edge keeps its overhang.
- *Stretching.* Without a recipe every point of the building moves along the pulled edge's outward direction: the edge by the amount, the point farthest behind it not at all, each other by its share of the way out. Pitches, base edges and heights stay. A corner is the two edges meeting in it, pulled so that it lands on its offset; where they lie on one line, one pull. An edge not square to its neighbours tilts them.
- *Refused* (`collapsing_face`) where no area would be left, naming the handle, or where a pulled edge has no length, naming it.

**(amended 2026-11-27, spec #896 ticket 10)** What fixed faces and the fit settled:
- *A fixed face* is its part's, stored beside its roof faces as its own corners in space, counter-clockwise seen from outside. It is drawn as that polygon and tells its pitch and area from it. No plane of its part's roof cuts it, and it cuts none.
- *Not edited.* A fixed face goes with its part or building in a Move or Rotate of the whole wall line under it. Any other edit of its shape, or of the wall line under it, is refused; deleting it is not.
- *The fit* takes all of a part's imported faces together. Each is guessed: pitched from the wall-line edge it lies on at the eave height, up to its corner farthest in; else level, midway between its lowest and highest corner. The guesses are kept where the roof worked out from them is the imported one within 1 mm: every imported corner lies within 1 mm of a corner the engine draws, and every corner it draws within 1 mm of the imported outline. A fit that fails keeps the faces fixed, never wrong. They are stored exact, the imported corners gone.
- *Together or not at all.* Where one face of a part does not fit, all of its faces are kept fixed: a roof is worked out from all of a part's faces, so the fitted ones would be drawn through a fixed neighbour.
- *An imported building* has no overhang and no recipe. Its wall line and faces are turned counter-clockwise where the model winds them the other way.
- *Walls under fixed faces* close up to the part's eave height only: a gable under a fixed face stays open until walls can follow a polygon.
- *The fitting tolerance* is the fit's alone: nothing else moves a value to make it fit. Loading a fixed face checks only that it has three corners.
**(amended 2026-11-27, spec #896 ticket 5)** What Edit shape settled:
- *A point on a base edge* is an end of an edge some face rises from. Moving it only writes its place: the faces keep their pitch and the roof follows.
- *A point on a computed line* is any other point of a wall line over which two or more faces are the roof, such as a point inserted where a ridge meets a gable. It keeps its height: each face meeting there keeps its base edge and takes the pitch that reaches the point's new place at that height. A level face is left. Any other point, as a verge corner under one face, only moves, and its face's plane goes on to it.
- *Collapse and crossing* are judged on a part's wall line, which bounds its faces. A face collapses where an edge loses its length (the wall under it, and the face rising from it), where a wall line has fewer than three edges or no longer runs counter-clockwise, or where a solved pitch would leave 0° to 90°. A face crosses itself where two edges of its wall line cross, touch, or run back along each other: named are the faces rising from the two, or, where neither is a base edge, every face of the part. Only these are refused, by Move and Rotate of some points too; no edit of a shape is refused between parts or buildings. **(amended 2026-11-27, spec #896 review)** Making is: a new building that would touch another, and a part placed or traced onto a face over another part there (ADR 35). **(amended 2026-11-27, spec #908 ticket 2)** So is carrying: Move, Rotate and Resize where they make a building touch another, and Move where it lays a part onto another on its face (ADR 31). Move point, insert point and delete stay unchecked between parts and buildings.
- *An inserted point* splits its edge at an offset inside it. The new piece takes the next place in the wall line and the same overhang. A face that rose from the edge rises from the start piece; where the pieces run straight on, the roof is as before, a valley beside them included.
- *A deleted point* joins its two edges into the first by direction. A face that rose from the other rises from the joined edge; faces that rose from the two merge, and the larger keeps its id and pitch. A point that does not join two edges takes its edges along.
- *A deleted edge* opens its wall line, and a part without a closed wall line goes with its faces; its other edges stay as lines to close again. A deleted part takes the edges no other part stands on. A deleted face leaves its part to the others, and a part may have none. A point without an edge and a building without a point go.
- *Deleting in a drawing.* A join that lands on a line already drawn is that line, and the joined line keeps its id; where the line it lands on is a wall line's edge, the wall stays and the joined line goes. A join that would cross, touch or run along another line is refused as a crossing face, naming the two lines. A drawing cut apart is one drawing for each piece: the piece with the drawing's first point keeps its id, each other is a new building, and the items stay with the first piece. Drawings a drawn line joins keep the items of all in the one they become.
- *Tolerances for telling, none for storing.* Whether faces meet at a point is told to a nanometre, and whether edges run along one line to a billionth of their lengths. Nothing stored is rounded. **(amended 2026-11-27, spec #896 review)** Every such margin is in one module of the engine, `flat`, with its reason: places, heights and lengths a nanometre apart are one, directions that span under a billionth of their lengths' product are one line, and a piece of plan under 10⁻¹² m² is none. They exist because a place worked out in floating point is a rounding off what it stands for, and they only choose between outcomes: a refusal or none, one piece or two, a face on a level line or on none. Where the outcome chosen is stored, what is stored is unrounded: Roof from lines takes a traced line to run level on the face below where its ends lie equally far in to a billionth, and stores the first end's depth as the inset. The 1 mm of the import fit is the only tolerance for fitting.

**(amended 2026-11-27, spec #896 ticket 9)** What items settled:
- *An item is its building's*, beside its parts, so that it outlives its part. It stores only its place: a wall item its part, wall-line edge, offset and width; a roof item its part, face and centre. The engine knows no kind of item yet.
- *Offset and width.* A wall item's offset is from its edge's start to its near end, and it stands for its width along the edge from there. Adding one off its part's wall line, with an offset under 0 or without a width is refused; one reaching past the end is added.
- *A roof item's centre* is a plan position, as a point's is: its height is its face's there. A Move or Rotate takes it along where its part's whole wall line goes, or, without a part, its whole building. Resize and an edit of some points leave it where it is. It may lie on a fixed face as on any other roof face.
- *"Needs a new place" is told, never stored* (settled by the owner, 2026-11-27: derived on read). A wall item needs one where its part is gone, its edge is no longer of that part's wall line, or it reaches past the edge's end, to a nanometre since a length is worked out; a roof item where its part or face is gone. So an item names its gone element on, which no later element can be since no id is reused, and a wall made long enough again holds its item again. The engine reads an item's place and this flag with the derived values.
- *A split edge* moves the wall items that begin at or after the new point to the end piece, measured from it; one across the point stays.
- *A deleted point* adds the kept edge's old length to the offsets of the other edge's wall items. Roof items of the faces merged away lie on the larger one.
- *A deleted edge, face or part* leaves its items, which need a new place. A building of which only items are left stays until it is deleted itself. Delete takes an item alone, which is no edit of its building's shape; only a deleted building takes its items along.
- *Resize* from a recipe gives the building made again its items as they were: on an id that survives they stand as before.
- *Adding or deleting an item* keeps the recipe.
- *The document* stores a building's items; a building without any stores none. Loading refuses an item naming an id the counter has not reached, a wall item with an offset under 0 or no width, and reads one whose place is gone.
- *Open: a split face.* No operation splits a face yet: a point inserted into a base edge leaves its face whole (ticket 5). The rule, the larger piece keeping the id and roof items going with the piece their centre is on, waits for the first operation that does.

**(amended 2026-11-27, spec #896 ticket 6)** What the other ready roofs settled:
- *A point on a straight side.* A traced outline's point where its two lines run straight on and no other named line ends is no corner: Roof from lines makes the run one side, the first line by direction keeping its id, and the point and the lines after it go. Set in, such a point near a corner would stand behind it, and the overhangs were halved for nothing.
- *A face without a base edge* stores its level line: the face of its part it lies on, and how far in from that face's own line, its base edge or its level line, the line runs. Its plane passes through the line at the height of the face below there and rises on inward at its own pitch. It stores no height and no place, so Move, Rotate and Resize carry it with the wall line, and a typed pitch below it moves the break's height, never its place. Its pitch is typed like any other and keeps the line.
- *Stacked faces part at their line.* A face on a level line is the roof only from the line on, the face below only up to it, whichever is the steeper: a break may bend down, as a Mansard roof's, or up. Against every other face the lowest plane counts as before; a break that bends up is right only against its own stack.
- *Traced.* A loop no eave bounds lies on a face already told where it shares a line with it that runs level on that face, further in than the face's own line: to a billionth of its depth. Until it is given a pitch it rises as the face below; a line two such faces share tells one's pitch from the other's. A loop that shares no such line has no base edge and is refused, as before; one loop without any eave is still a level roof.
- *Deleted.* A deleted face takes the faces that lie on it. Merged faces carry the faces that lay on the one that goes.
- *Loading* refuses a face with more or fewer than one of a base edge, a height and a level line; a level line on no face of its part, with an inset under 0, or that reaches no base edge down its stack.
- *Parts of one roof.* A ready roof of several parts gives each part its own points and edges: two parts that meet have each an edge along their line, each running counter-clockwise round its own part. A roof-outline edge over a step, where another part of the building stands on the other side, has no overhang.
- *Tracing part by part.* Roof from lines makes one part of the loops its lines close, in the building its lines are of, which may hold parts already: eaves at different heights, and steps, are traced as one drawing and made a roof one part after the other. This replaces ticket 4's rule that every other line of the building goes, and its rule that a building with a part is no drawing to make a roof of.
  - The person names the outline's steps as they name its eaves; nothing is guessed. A step is set in by no overhang; it may be an eave as well.
  - A named line of the outline stays a line where another loop of the building's lines lies beyond it, for that loop's part; every line not named stays. Where a line stays, the part takes a new edge along it; where a line still ends at an outline point, the part takes a new point. Every other named line goes or becomes the part's, as before, and a point no line ends at goes.
  - So the last part made on a line takes the line. A loop made a part before the loops round it leaves its lines to them.
- *Resize of a ready roof of several parts.* The handles are the edges and corners on its whole rectangle's sides, told by where an edge lies and faces: an edge inside the roof, as a step's, is no handle of its size (`wrong_kind`).
- *Parts by the rules above.* A base edge is an edge of its own part's wall line, and its part's eave height is its height. So a Schmetterlingsdach, whose eaves meet over the middle, is two parts with a base edge each on that line; a Schleppdach is a Satteldach and a part with lower eaves; a Krüppelwalmdach's hips, whose eaves lie halfway up the gables, are parts standing in a cut of the Satteldach's wall line; a parapet is four parts round the roof it bounds.
- *Open.* A point moved on a computed line solves only the faces with a base edge. Stretching a building without a recipe leaves an inset as it is.

**(amended 2026-11-27, spec #896 ticket 7)** What joined roofs settled:
- *Arms.* Where a wall line turns inward and an eave runs into the corner, the wall line is cut there along each of the corner's two walls, run on to the wall line's other side. The largest pieces so cut are its arms: a T-shaped house has two, its bar and its stem run through the bar. An arm is roofed by the faces whose base edges bound it, the faces lying on them and every level face. This replaces ticket 2's rule, which joined the two faces at such a corner and so let the stem's face count over the whole bar.
- *Where planes meet.* An arm's roof is the lowest of its faces' planes. The roof over a place is the highest of the roofs of the arms the place lies in: arms meet in valleys. So no roof lies under its eaves over its walls, whatever the pitches: a stem's roof ends on the bar's, a wider stem's higher ridge runs through the bar, and a stem on a gable wall ends the bar's ridge at that wall.
- *Beyond the walls* the roof is that of the arms whose wall is under that stretch of the roof's edge; at a corner turned inward, of the arms on both walls. So a valley runs on to the roof's edge as ticket 4 has it, the unequal overhangs included: that is unchanged. **(settled by the owner, 2026-11-27)** At a valley a face with no overhang reaches under its neighbour's overhang to meet the valley line.
- *Faces on one plane.* Two faces of one arm that rise from two stretches of one line at one pitch, as the stems of a cross do, part midway between their base edges.
- *Faces on level lines* roof the arms the face at the bottom of their stack does, so a wall line that turns inward may carry a Mansard roof. Ticket 6's open point is closed.
- *A corner turned inward that no eave runs into,* as where a Krüppelwalmdach's wall line is cut in, makes no arm.
- *Standing* is stored with its part: the ground, which a document leaves out, a height, or a roof face by id. The face is one of another part of its building. Loading refuses a face its building lacks, and a part that stands on a face of its own or, face by face, on itself.
- *Heights from the standing.* A part's eave height, its level faces' heights and its ridge height are measured from what it stands on: the ground, its fixed height, or, on a face, that face's height under the lowest corner of the part's wall line, its front edge. So a typed pitch below a dormer moves it with the face, and nothing of it is stored again.
- *A part on a face.* Its walls stand from the face's plane up to its roof, and only where the roof lies above the face: a dormer's front and cheeks, none at its back. Its faces are drawn where they are not under the face. The face it stands on is drawn whole and keeps its area; its module area, read with its values, is its area less the wall lines of the parts standing on it.
- *A part against a face* stands in a cut of that face's part's wall line, as ticket 6's parts do, so the face does not reach under it; one in the middle of a face, as a tower, stands on it.
- *Edits of the face below.* A deleted face or part takes the parts standing on it, and those on theirs. Merged faces carry them to the larger. A Move or Rotate of a part takes the parts standing on its faces along.
- *Traced on a standing.* Roof from lines takes what its part stands on, and measures the eave height and top it is given from there. A drawn line meets no building with a part, so a dormer's lines are a drawing of their own: the part made of them to stand on a face becomes that face's building's, with whatever is left of the drawing, and the drawing is gone. That building's recipe goes. On a face an eave height of 0 is taken, a Zwerchhaus's. A standing on no roof face is refused (`unknown_id`, `wrong_kind`).

**(amended 2026-11-27, spec #908 ticket 2)** What templates and the eave height settled:
- *Two generators.* A recipe is a ready roof's arguments or an L-house's (ADR 35): the same corner, width, depth, eave height, top and turn. Every generator makes its building over that rectangle, so Move, Rotate and Resize treat both alike.
- *Heights go together.* Every height a generator makes rises by as much as its eave height and top do, so a recipe's eaves are lifted by lifting both: its pitches stay. A generator added later keeps to this.
- *A copy* (Duplicate, ADR 31) keeps its building's recipe, its corner where the copy stands.

**(amended 2026-11-27, spec #908 ticket 3)** What storing the document settled:
- *Beside the old scene.* Until the editor on the engine replaces the old builder, a layout version holds both: the old builder's scene and the engine's document. The layout route (ADR 9) takes the document as text in `document`, as the engine saves it, and returns it with the layout.
- *Read natively.* The core loads the document with `crates/scene` and stores what that engine saves again, so a stored document is always one an engine wrote. One the engine refuses, an unknown format version or field among them, is refused whole (`layout.document`), and nothing is stored.
- *A change without a document* keeps the document in force at its instant: the old builder sends none, and its save takes none away. Every other member a change sets as before, so the editor's Save sends the strings, the old scene and the types back as it read them. Both rules go with the old builder.

**(amended 2026-11-28, spec #908 ticket 931)** What the switch-over settled:
- *One shape.* A layout version holds the engine's document and no other scene. The layout route's change is `appliesFrom` and `document`, both required, and any other member is refused (`request.body`); "Beside the old scene" and "A change without a document" above are superseded. The old scene's table is dropped by a migration, so a scene stored in the old shape is gone.
- *Strings and types are carried.* A document stored takes the strings and the inverter types in force at its instant with it, in the same write. No route writes either until strings are drawn on the engine's scene (ADR 34); the core's layout module still takes them, for its own callers.
- *One implementation.* The TypeScript operations of `@sunreye/scene` and the old builder are removed: the package is the engine's wrapper and the generated types. Until `crates/pv` reads the engine's scene (build order, step 3), the WASM artifact holds the engine alone and the forecast shades nothing: a string is one plane without occluders.
- *Shown as drawn.* The dashboard shows the document through the editor's renderer with a controller that selects and edits nothing (ADR 32).

**Build order.** The core is rebuilt in Home from the ground up:
1. `crates/scene`: the geometry engine;
2. the one editor, 3D with a 2D view, on it (ADRs 31, 32);
3. shading, simulation, the electrical primitives and results (`crates/pv`, ADRs 34, 37);
4. site context (ADR 33).

Other features wait.

**(amended 2026-11-29, spec #909)** What the scene features' grilling settled:
- *An open part.* A part may carry the mark `open`: it has no walls, and a post stands at each free corner, a corner of its wall line that lies on no other part's wall line. One with no free corner has no post; none stands along a side. It stands against a house as any lower part does, the line they share a step. Its roof faces are as any part's. `set` (ADR 31) sets and clears the mark.
- *An item that breaks its kind's rule* (ADR 35) while its edge or face is still there, as a window above an eave lowered, a roof chimney off a face made smaller, or a wall item on a part marked open, needs a new place, told on read as above. No edit of a shape and no mark is refused for an item's sake; the edit undone, or the mark cleared, holds the item again. Adding an item, moving it or typing a value into a broken rule stays refused.
- *The format.* The fields of ADR 35's kinds join version 1: no scene in it is stored anywhere yet. The version rises only once one is.

**(amended 2026-11-29, #945)** Item kinds, the opening first:
- *A wall item of a kind* stores, beside its place, what stands there: its `object`, which names its kind and holds that kind's own values, an opening's kind, height and sill (ADR 35). A wall item without one is only a place, as before. Every later kind joins the same way and brings its rule, its usual size, its derived values, its mesh and its name in `elements` and `pick` (ADR 31).
- *A kind's rule is read against the wall as built:* its length, the height of its foot and of its top edge over the item's span, whether its part stands on the ground and whether it is open. A stored item is judged against the earlier items on its wall, the lower ids, so of two sharing wall the later one needs a new place; one added, moved or sized is judged against all of them.
- *An item that needs a new place is drawn while its wall is built:* above an eave lowered or across another opening it still shows, where it has to be dealt with. On a wall that is gone or a part marked open it is not drawn, and the engine reads no place for it.
- *The document.* `{"kind": "wall", "id", "part", "edge", "offset", "width", "object": {"kind": "opening", "opening": "window", "height": 1.4, "sill": 0.9}}`; a sill of 0 is left out. Loading refuses an object without a positive height or with a sill under 0 (`invalid_number`).

**(amended 2026-11-29, spec #910)** What the electrical primitives bring to the document (ADR 34):
- *What it holds.* Beside its buildings and ground items: module fields with their modules, strings, AC circuits, optimizers, micro-inverters, equipment objects, and the types by value: module, optimizer and micro-inverter types, and each device's inverter and battery type. "Strings and types are carried" above ends when the editor writes them: the core derives its rows from the document.
- *A module field is no roof item.* It is a kind of its own that names its carrier and stores no centre (ADR 34), in place of its mention among the roof items above. It follows its face as a roof item does: with the larger piece of a split face, and needing a new place when its part or face is gone.
- *A document's key.* A random key the host gives a document when it is first made, kept through every save; the core maps it and a scene string id to its own string id (ADR 34).
- *Version 1 still.* The new members join version 1: no scene in it is stored on a plant.
- *Crates.* `crates/scene` depends on `crates/pv` for the electrics and compiles its scene into `pv`'s plant input; `pv` never imports the scene. Build order step 3's "`crates/pv` reads `crates/scene`" means this.
- *A module that no longer fits* its face or setback needs a new place, told on read as any item's; Save refuses it (ADR 31).

**(amended 2026-12-02, spec #912's grilling)** What the site and the building-model import settled (ADR 33).
- *Generator arguments* is the term for what a generated building keeps; "recipe" in ADRs 30, 31 and 35 before this date reads so. The glossary's *Recipe* is a setting's steps. Code is renamed only where it is touched anyway.
- *The import* stays `importBuilding` and takes one building's roof, wall and ground surfaces as polygons in scene coordinates. The model's own building parts become parts; inside one, roof surfaces whose eaves differ in height become further parts. Every imported edge has no overhang, which an edge may be given afterwards. The building keeps no generator arguments.
- *Resize* of an imported building works where every face fitted, and stays refused while a fixed face remains.
- *Import refuses* `touching_building` as every operation that makes a building does.
- *Walls follow a polygon.* A gable under a fixed face closes up to the face's own edge, so an imported building is closed to light.
- *Heights on import.* A part's eave height is the model's eave less the lowest ground under its wall line, so an imported building stands on the terrain as a traced one.
- *The ground* is a grid of heights the host hands the engine, never saved. A part standing on the ground stands at the lowest ground under its wall line, and its walls reach the ground at every corner. *Heights from the standing* holds unchanged.
- *A neighbour's mark* makes a building one of the plant's own neighbours: it shades, takes every edit and holds no modules. A marked building may carry the source id it replaces. Marking a building that holds module fields, and adding a module field to a marked one, are refused naming the fields. Removing the mark makes it a building of the plant.
- *Stored.* The mark, a building's source id and the scene's lists of hidden and deleted source ids are in the document, under a new format version.

**(amended 2026-12-02, the owner's second round on #967: drawing a building)** A roof's shape is chosen, and chosen again.
- *Reshape* is a new operation: a building that keeps its generator arguments is made again with another ready roof, or with its ridge turned a quarter, over the same rectangle. Its outline, eave height, name, colours and the items on its walls stay; an item on a wall that goes needs a new place; a module on a face that goes is removed in the same undo step, and the answer says how many. A building without generator arguments is refused.
- *A turned ridge* is the generator's own argument, not a Rotate with its sides swapped: the rectangle stays where it is.
- *The pitch makes the top.* A ready roof placed by a pitch has its top worked out from its width and that pitch, so 35° is 35°; the fixed 7 m top made 45° on the usual house. A pitch typed for a generated building of one pitch sets its top and keeps its arguments; a pitch typed on one face of it still drops them, as before. **(#1032)** One pitch is judged over the rectangle: every face the kind makes there rises alike, so a Zeltdach has one on a square only and a Krüppelwalmdach where it is no deeper than wide; an L-house always has one. A pitch is never stored: the top it makes is the argument kept, and a document whose ready roof keeps a pitch, or no top it can be made of, is refused (`malformed_document`).
- *Free outlines wait.* A named roof on an outline that is no rectangle needs a generator the engine has not. Until it has, such a roof is traced with Roof from lines.

**(amended 2026-12-03, #1036: a rectangle against a house, and on a roof face)** What the engine lacked for ADR 31's *Against a building* and *On a roof face*, found first:
- *Against was touching.* A wall line laid along another building's wall was refused `touching_building`, so neither answer to "Zum Haus hinzufügen?" could stand. Now a ready roof whose wall line lies along another building's wall for more than a corner, sharing no ground with it, is refused `against_building`, naming that building: the host asks. Placed again with `against` naming that building it stands, either as a building of its own, which keeps its generator arguments and may share that wall, or joined as a part of that building, its sides on that building's walls steps without an overhang, as an L-house's wing's. Ground shared, walls crossing or a corner alone stay `touching_building`. Only `placeRoof` asks: Move, Rotate, Resize, a drawn rectangle and a traced roof judge touching as before, and a building that stood against another keeps standing there through them, but is refused (`touching_building`) where it would share ground with it. Either answer saves and loads as any building does. *Against* is judged as touching is, to a nanometre along the wall, so a wall drawn on another snapped to its corners holds at any turn.
- *`against` is never kept.* As a pitch (#1032), it is the operation's: a building's ready roof keeps none, and a document whose ready roof holds one is refused (`malformed_document`).
- *A joined part ends the arguments.* The building it joins keeps no generator arguments, as with any part more: its roof chooser shows "Frei", Reshape is refused (`no_ready_roof`), and so is a pitch typed for it (`wrong_kind`). An L or T from two rectangles has no valley generator; its roofs meet as two parts do.
- *A dormer drawn.* A rectangle drawn on a roof face is placed with `placeDormer`, square to the face's slope: its width along the eave, its depth up the face. A dormer turned to its face's eave is not placed; the drawing runs its wall along the eave.
- *Not yet.* Placing a dormer drops its building's generator arguments too, so one dormer on a new house ends its roof chooser. A part on a face keeps no dormer kind, and Reshape takes buildings only, so the chooser cannot offer the dormers for one already placed; that needs dormer arguments kept on the part and a Reshape of a dormer, which wait for the chooser (#1035).
- **(as built 2026-12-03, #1033)** `reshape` takes a building, a ready roof (the building's own where left out) and `turnRidge`, which turns the ridge a quarter: `turnedRidge` is a stored argument of the ready-roof generator, its ridge along z where it ran along x, and the generator makes the roof over the rectangle's sides swapped and lays it back into the same rectangle. A building made by no ready roof, drawn by hand or from a template, is refused `no_ready_roof`. Ids survive by place, not by order: a point where a point stands, an edge between the same two ends, a part that shares most of its edges, a face rising from the same edge or level line, a level face only over the same wall line. What is left takes new ids. An item or field on a wall or face that stays is named for the part that holds it now, as a roof that splits the walls moves them to another part. A wall item whose edge is gone needs a new place; a module field on a face that is gone goes with its modules, and the answer warns `modules_removed` naming the modules. A rack field on a face that is gone is a roof item like another: it stays, needing a new place, with its modules, and is not counted. An edge's overhang stays where it differs from what the old roof gave it, and follows the new roof's eave or verge where it does not. A part with no old one to stand for it takes the colours of the first old part. Reshape holds the pitch, not the top (review of #1031; lead's reading, owner to confirm): where the old roof has one pitch, the new roof or turned ridge gets the top that pitch makes over its rectangle, as a placing by pitch does, so a 35° Satteldach made a Pultdach is a 35° Pultdach. Where the old roof has no one pitch (several, or flat) or the new kind takes none, the recipe keeps its top; a building whose top is no more than its eaves (made flat, with no top) is given a sloped roof at 35°, or for a kind of two pitches the top 35° over its shorter side gives. A pitch typed for the building (`resize`, `roofPitch`) works over a turned ridge.

## Considered options

- **Blocks beside free-form roofs** (ADR 20). Replaced by one geometry.
- **Items named by list position** (ADR 20). Replaced by permanent ids: an index shifts on every insert and delete.
- **A stored bent face** (ADR 20, 2026-11-23). Replaced by always-planar faces.
- **A plane per face, point heights derived from it** (this ADR's first draft). Replaced by base edge and pitch: a face without an eave had no edge to tilt about, and a stored plane needed a tolerance.
- **Roof lines stored as kinds of edge** (ADR 20's tracing). Replaced by base edges and pitches; eaves and verges follow from them.
- **Refusing a part narrower than its overhangs.** Rejected: the overhangs shrink to fit, with a warning.
- **A compass dial turning the scene to north** (ADR 20). Replaced by fixed axes, north along −z.
- **Operations in TypeScript in `@sunreye/scene`** (ADR 20, 2026-11-23). Replaced by one engine in Rust.
- **Converting block scenes on load, one way** (this ADR's first draft). Rejected: development is early.
- **A dormer as a loop of lines cut into its face** (ADR 20). Replaced by a part on the face.

## Consequences

A core with this format reads no scene stored before it.
