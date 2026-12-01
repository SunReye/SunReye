//! A rack field on the ground (ADR 35 *Racks*, #990): the roof rack's recipe on level ground, its
//! rectangle its own outline, no face to keep inside and no setback. Its modules are a roof
//! rack's, read through `held`; what differs is where it stands.

use super::{Size, lot};
use crate::flat::{Flat, shared};
use crate::items::draw::Drawing;
use crate::items::rack::Rack;
use crate::roof::Frame;
use crate::scene::Scene;
use crate::{Derived, Finish, Id, Mesh};

/// How far above the ground its footprint is drawn, metres: over the ground surfaces and the
/// car places, so a ray strikes it in the gaps between its rows.
const LIFT: f64 = 0.03;

/// Its footprint seen from above, counter-clockwise from its own lower left.
pub fn footprint(rack: &Rack, centre: Flat) -> [Flat; 4] {
    rack.pane().footprint(&Frame::ground(), centre)
}

/// Whether it overlaps a part's wall line in `scene`, an open part's too: sharing more than a
/// sliver with it, so one against a wall stands.
pub fn inside(scene: &Scene, rack: &Rack, centre: Flat) -> bool {
    let corners = footprint(rack, centre);

    scene.buildings.iter().any(|building| {
        let mut parts = building.parts.iter();

        parts.any(|part| shared(&corners, &part.corners(building)))
    })
}

/// Sized to `size`, its anchor corner kept: its width along its rows, its length back from its
/// front. False, unchanged, for a size it has not.
pub fn sized(rack: &mut Rack, centre: &mut Flat, size: Size) -> bool {
    let (own, by) = match size {
        Size::Width(value) => ([(value - rack.width) / 2.0, 0.0], Size::Width(value)),
        Size::Length(value) => ([0.0, (value - rack.length) / 2.0], Size::Length(value)),
        Size::Depth(_) | Size::Height(_) | Size::Radius(_) => return false,
    };
    let [x, z] = rack.pane().plan(&Frame::ground(), own);

    *centre = [centre[0] + x, centre[1] + z];

    match by {
        Size::Width(value) => rack.width = value,
        Size::Length(value) => rack.length = value,
        Size::Depth(_) | Size::Height(_) | Size::Radius(_) => {}
    }

    true
}

/// What the engine reads of the rack field `id` alone: whether it needs a new place is
/// [`placed`]'s, which reads the scene.
pub fn derived(rack: &Rack, centre: Flat) -> Derived {
    let frame = Frame::ground();

    Derived::RackField {
        part: None,
        face: None,
        centre,
        width: rack.width,
        length: rack.length,
        turn: rack.turn,
        module_type: rack.module_type,
        tilt: rack.tilt,
        spacing: rack.spacing,
        orientation: rack.orientation,
        back_to_back: rack.back_to_back,
        modules: rack.modules.clone(),
        azimuth: Some(rack.azimuth(&frame)),
        footing: Some(rack.pane().footing(&frame, centre, 0.0)),
        needs_new_place: false,
    }
}

/// Its footprint drawn flat over the ground, in gravel: what Dach strikes, as its rows and
/// their modules are what Module and Verdrahtung do.
pub fn drawn(rack: &Rack, centre: Flat) -> Mesh {
    let mut drawing = Drawing::default();

    lot::level(&mut drawing, &footprint(rack, centre), LIFT);
    drawing.finish(Finish::Gravel);

    drawing.done()
}

/// Whether the rack field `id` of `scene` needs a new place: it stands inside a building, or its
/// recipe is broken where it stands.
pub fn needs_new_place(scene: &Scene, id: Id) -> bool {
    scene.ground.iter().any(|on| {
        let super::OnGround::RackField {
            id: own,
            centre,
            rack,
        } = on
        else {
            return false;
        };

        *own == id && crate::modules::racked::judged_on_ground(scene, rack, *centre).is_some()
    })
}
