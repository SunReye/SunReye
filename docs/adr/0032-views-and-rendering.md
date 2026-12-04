# 32. Views and rendering

Status: accepted (2026-11-26), amended (2026-11-27 to 2026-12-03)

## Context

ADR 20 drew the plan and the 3D view as separate canvases with separate navigations (`orbit`, `plan`, `model`), held the plan north up, flew a phone's camera in front of a face to lay modules, and let camera effects and ambient occlusion reach the handles. Editing (ADR 31) needs one editor whose views differ only in the camera.

## Decision

**One editor, two cameras.** The Plan camera (2D) is a camera mode of the one editor: orthographic, from above, and rotatable so an eave lies level on screen; turning it turns the camera, never the scene (ADR 30, *Coordinates*). Both views share one selection, one mode and one undo history. A host may show the Plan camera and the 3D camera side by side, each a canvas of the one editor.
- **(amended 2026-11-27, spec #908)** *Switching.* A 3D/2D segmented control (ADR 21) beside the views' button switches a canvas between the cameras, kept per browser with the last view; a host showing both side by side hides it.
- *Turning the Plan camera.* An edge's menu offers "Ansicht ausrichten", which turns the camera until that edge lies level on screen; the views' button offers "Norden oben". There is no free turn: a free angle does not help draw square to a house.
- *Not the 2D flow.* The dashboard's 2D power flow (ADR 11, ADR 21) is another thing; the editor's is the Plan camera.

**Navigation.** In Select (ADR 31) a drag orbits in 3D and pans in the Plan camera; a Shift-drag and a held press on a module are ADR 31's. Carried from ADR 20 (2026-11-25): the wheel and a pinch zoom to the cursor; the middle button and Space held pan; the right button opens the menu only when released where it was pressed.

**Editor look.** The model is white. Ambient occlusion and sun shadows fall on the model only. Handles, rings, labels, outlines and every helper are drawn after the model, never in its occlusion or its shadows. Tilt-shift and depth of field are off in the editor; they belong to Home's dashboard alone (ADR 35, *Camera effects*). **(amended 2026-11-30, #966)** A selected module glows: its panel takes the selection's blue in the one instanced draw, under red and a held press's lift, as its outline alone was too faint on a dark panel.

**Roof view.** The Equipment filter has none. Clicking a roof face in the Module filter (ADR 31, *Filters*) switches to the roof view:
- an orthographic camera facing the face square on, its eave level at the bottom, the face filling the view with a margin;
- orbiting is locked, and placing happens in the face's plane;
- Back or Esc restores the camera as it was; clicking another face jumps to it.

It replaces ADR 20's flight in front of a face on a phone.

**(amended 2026-11-27, spec #908)**
- *Framing.* The face fills the canvas between its fixed zones (ADR 35, *Zones*) with a 24 px margin, at most so close that the view is 4 m wide: a small face such as a dormer's does not swell. A steep face needs nothing more, as the view is square on whatever the pitch. Neighbouring faces show at half opacity; a click on one jumps to it.
- *Wiring.* The Verdrahtung filter opens no roof view: Wire selects modules across faces, and a zoomed Plan camera makes them large enough to hit on a phone.
- *Touch.* One finger orbits in 3D and pans in the Plan camera, as ADR 35's *Touch* and the Navigation above say.

**(amended 2026-11-27, spec #908 ticket 8, #927)** Settled while building the cameras:
- *The views' button* offers the six presets on the 3D camera, "Norden oben" alone on the Plan camera, and gives way to Back in the roof view. Presets are the 3D camera's (ADR 35, *Rendering*).
- *Flights.* A preset, "Norden oben" and "Ansicht ausrichten" fly in about 600 ms on the editor's injected clock, turning the short way; a hand on the camera takes over where the flight got to. Switching between 3D and 2D and entering or leaving the roof view are instant: no projection morph. **(amended 2026-11-30)** A jump from one roof view to another flies the same way, from where the camera shows to square on the new face: both views are orthographic, so nothing morphs. Entering and leaving the roof view stay instant, from the Plan camera as from the orbit, so a roof view opens and closes alike whichever camera it lies over. Back, or anything else that leaves the roof view, ends its flight.
- *Scale.* An orthographic view is as high as the perspective view is at its target. Each canvas holds its 3D and its Plan camera apart, each zoomed on its own; they open at the same scale.
- *"Ansicht ausrichten"* is offered on the Plan camera's menu where an edge lies within 12 px of the right click, found among the engine's snap candidates on the ground (`nearby`); failing one, where the click strikes a roof face, the wall-line edge it rises from, as the roof hides the wall below. This holds until Edit shape lets an edge be selected. Of the two turns that lay it level, the smaller.
- *The roof view* opens on a plain click that picks a roof face, which only a filter picking faces before their parts does (Module). It is left by Back, by Esc after the mode, by a change to a filter that picks no face first, and when its face is deleted. Back returns to the camera from before the first roof view, however many faces were jumped to; a click on the roof view's own face keeps the view where it was panned. A level face's roof view is north up. **(amended 2026-11-30, #966)** A click that picks a module or a roof item opens its face's roof view as a click on the face does, since they cover the face they lie or stand on; in Lay row a press on another face, or on what lies or stands on it, selects that face in its roof view instead of laying.
- *Kept per browser* is each canvas's camera switch and its 3D and Plan cameras, written once the camera is at rest: no pointer down and no flight. A roof view is never kept.
- *Navigation in every mode.* The middle button, a drag with Space held and two fingers navigate ahead of the mode; Space on a focused control presses the control; a second finger takes the first finger's gesture back from the mode. A pan moves the camera across its view. The wheel zooms about the ground under the cursor in 3D and about the cursor in an orthographic view; navigating never reaches the engine.
- *Controller inputs.* Beside pointer, key, menu and typed input, the controller takes the wheel, a key let go (Space), and a frame while its view state says a camera flies.

**(amended 2026-11-28, review of #908)** *Framing the scene.* A camera frames the scene by moving and zooming, at the turn it has, until the box round every mesh fills its canvas between the fixed zones (ADR 35, *Zones*) with the roof view's 24 px margin and 4 m floor.
- A canvas with no view kept in the browser opens framing the stored scene, its 3D and its Plan camera each; a kept view opens as it was kept. A framed view is not kept, only one the user moved, so the next open frames what stands there then. This replaces "they open at the same scale" above: each camera opens on what fills it.
- A template placed and a draft restored are framed on every canvas, at once and without a flight, and leave any roof view.
- A preset view flies to the scene framed from its side, not round the old target at the old distance. In an empty scene it only turns.
- Nothing else frames: a ready shape goes where it was asked for, and an edit, a resize of the canvas or an undo never moves the camera.
- **(amended 2026-11-29, #953)** Every mesh is a building's or a thing's on the ground (ADR 35), so a tree or a fence is framed with the houses. A camera the user has not moved since it was framed frames the scene again when it is switched to, so the 2D view shows what was added in 3D since; one the user moved, panned, zoomed, turned or flown to a preset, shows as it was left. Switching moves no camera on screen, so this is not the edit above.
- *Zoom and air.* The zoom reaches from 1 m to 500 m. The air (ADR 35, *Look*) starts no nearer than the far side of the plot from wherever the camera stands, so no reachable distance fogs the model out.
- **(amended 2026-12-04)** In a perspective view, cursor zoom gives progressively less weight to the ground hit as it recedes from the camera, so zooming near the horizon cannot pull the plant away. At the horizon the anchor is the point on the pointer ray nearest the camera target.
- **(amended 2026-12-04)** The builder's framed 3D view focuses on the plant's buildings, or the whole scene if there are no buildings. Plan and the 3D presets frame the whole scene. A kept 3D view is restored if the plant's midpoint remains in the visible canvas between the editor's zones. Otherwise it opens framed on the plant.

**(amended 2026-11-28, spec #908 *Labels*, #942)** *Labels in the editor.* The editor's labels are canvas chips (ADR 21) over each canvas, laid as ADR 35's *Labels*: in rows round the labelled objects, each row in its objects' order across the canvas, wrapping when too wide, never overlapping and inside the canvas between its zones.
- Until #910 and #911 bring module and string labels, a label stands for each selected object and says its kind and the engine's numbers for it (a part its eave and ridge heights, a roof face its pitch and area).
- The rows lie above the labelled objects, or below them where there is no room above. A leader runs from a ring at the object's top to the chip's nearer edge.
- The 16 px rule is judged per canvas by the controller: each object's place across the canvas, and each side of the box round the labelled objects, are held until the camera or an edit has moved them more than 16 px, then pulled along to 16 px behind. A new selection or canvas size lays the rows afresh. The leader's object end always follows its object.
- While a drag runs no label shows: the value box speaks for the drag, and the engine reads nothing until it ends.

**(amended 2026-12-02, spec #967's grilling)**
- *A compass* stands at the head of the view bar (ADR 35) on both cameras and in the roof view: its needle shows north as the camera is turned, and a click flies the view to north up. It replaces "Norden oben" in the views' menu. A north arrow on the ground was rejected: buildings and a shallow view hide it.
  - **(amended 2026-12-03, the owner on #967, #1040)** *The roof view does not roll.* Its camera faces its face square, eave below, so it cannot be turned north up: there the needle shows north, the button is greyed (not disabled, so it keeps its tooltip) and its tooltip says "Die Dachansicht blickt senkrecht auf ihre Fläche und dreht sich nicht." A click there does nothing. *Rejected:* rolling the roof view north up, which would set the face's eave at a slant and break Lay row's across and up.
- *The views' button and the 3D/2D control* stand in the view bar; in the roof view Back takes the views' place there.
- *The roof view opens on purpose:* a double click on a roof face, Lay row, or "Dachansicht" (ADR 31). Selecting a face no longer opens it, as a click may now change the level and must not move the camera with it.
- **(amended 2026-12-02, #1018, #1023)** *A roof view stays as a filter comes into force,* Verdrahtung's too, though its click opens none: on a phone Wire asks for the roof view first (ADR 31). *Wiring* above and the roof view's leaving on "a filter that picks no face first" give way to it.

**(amended 2026-12-03, spec #1043)** *The editor keeps live occlusion.* The builder draws live ambient occlusion while editing, as above; a saved version's occlusion bake (ADR 35) is for the dashboard and every read-only view, where it replaces the live pass.

## Considered options

- **Separate navigations per canvas** (ADR 20, `orbit`, `plan`, `model`), and a studio per canvas (ADR 25, *Two views on one scene*). Replaced by one editor with two cameras.
- **A plan held north up** (ADR 20). Replaced by a Plan camera that turns to an eave.
- **Flying in front of a face on a phone** (ADR 20). Replaced by the roof view.

## Consequences

The builder's consumer no longer picks a navigation.
