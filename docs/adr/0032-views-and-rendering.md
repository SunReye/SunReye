# 32. Views and rendering

Status: accepted (2026-11-26), amended (2026-11-27)

## Context

ADR 20 drew the plan and the 3D view as separate canvases with separate navigations (`orbit`, `plan`, `model`), held the plan north up, flew a phone's camera in front of a face to lay modules, and let camera effects and ambient occlusion reach the handles. Editing (ADR 31) needs one editor whose views differ only in the camera.

## Decision

**One editor, two cameras.** The Plan camera (2D) is a camera mode of the one editor: orthographic, from above, and rotatable so an eave lies level on screen; turning it turns the camera, never the scene (ADR 30, *Coordinates*). Both views share one selection, one mode and one undo history. A host may show the Plan camera and the 3D camera side by side, each a canvas of the one editor.
- **(amended 2026-11-27, spec #908)** *Switching.* A 3D/2D segmented control (ADR 21) beside the views' button switches a canvas between the cameras, kept per browser with the last view; a host showing both side by side hides it.
- *Turning the Plan camera.* An edge's menu offers "Ansicht ausrichten", which turns the camera until that edge lies level on screen; the views' button offers "Norden oben". There is no free turn: a free angle does not help draw square to a house.
- *Not the 2D flow.* The dashboard's 2D power flow (ADR 11, ADR 21) is another thing; the editor's is the Plan camera.

**Navigation.** In Select (ADR 31) a drag orbits in 3D and pans in the Plan camera; a Shift-drag and a held press on a module are ADR 31's. Carried from ADR 20 (2026-11-25): the wheel and a pinch zoom to the cursor; the middle button and Space held pan; the right button opens the menu only when released where it was pressed.

**Editor look.** The model is white. Ambient occlusion and sun shadows fall on the model only. Handles, rings, labels, outlines and every helper are drawn after the model, never in its occlusion or its shadows. Tilt-shift and depth of field are off in the editor; they belong to Home's dashboard alone (ADR 35, *Camera effects*).

**Roof view.** The Equipment filter has none. Clicking a roof face in the Module filter (ADR 31, *Filters*) switches to the roof view:
- an orthographic camera facing the face square on, its eave level at the bottom, the face filling the view with a margin;
- orbiting is locked, and placing happens in the face's plane;
- Back or Esc restores the camera as it was; clicking another face jumps to it.

It replaces ADR 20's flight in front of a face on a phone.

**(amended 2026-11-27, spec #908)**
- *Framing.* The face fills the canvas between its fixed zones (ADR 35, *Zones*) with a 24 px margin, at most so close that the view is 4 m wide: a small face such as a dormer's does not swell. A steep face needs nothing more, as the view is square on whatever the pitch. Neighbouring faces show at half opacity; a click on one jumps to it.
- *Wiring.* The Verdrahtung filter opens no roof view: Wire selects modules across faces, and a zoomed Plan camera makes them large enough to hit on a phone.
- *Touch.* One finger orbits in 3D and pans in the Plan camera, as ADR 35's *Touch* and the Navigation above say.

## Considered options

- **Separate navigations per canvas** (ADR 20, `orbit`, `plan`, `model`), and a studio per canvas (ADR 25, *Two views on one scene*). Replaced by one editor with two cameras.
- **A plan held north up** (ADR 20). Replaced by a Plan camera that turns to an eave.
- **Flying in front of a face on a phone** (ADR 20). Replaced by the roof view.

## Consequences

The builder's consumer no longer picks a navigation.
