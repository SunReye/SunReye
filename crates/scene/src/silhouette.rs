//! The silhouette of the scene seen from a module or a roof face's centre (ADR 37, #1002), by id:
//! the shading table's sky grid with, at each node, what the scene closes of the sky there. The
//! engine reads it off its own casters, so the browser holds no geometry for the sun path diagram.

use sunreye_pv::{Seat, silhouette};

use crate::scene::Scene;
use crate::{Id, Refusal};
use crate::{elements, maps, plant};

/// A place's silhouette.
///
/// It has `columns` azimuths from north (−180°) round through east in 2° steps, by `rows`
/// elevations from the horizon to the zenith, node (column, row) at `row × columns + column`. A node is 0 where the sun there is free, up to 100 for the share of a
/// module the scene shades, and 255 where the sun stands behind the place's plane.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Silhouette {
    pub id: Id,
    pub columns: u32,
    pub rows: u32,
    pub shade: Vec<u8>,
}

/// The silhouette of the module or roof face `id` of `scene` under the plant's casters.
///
/// # Errors
/// `unknown_id` for an id that is no element, `wrong_kind` for one that is no module or face.
pub fn of(scene: &Scene, plant: &sunreye_pv::Plant, id: Id) -> Result<Silhouette, Refusal> {
    let shade = if let Some(at) = plant::module_ids(scene).iter().position(|&m| m == id) {
        let (module, place) = plant
            .modules
            .get(at)
            .and_then(|module| Some((module, module.place?)))
            .ok_or_else(|| Refusal::missing(true, id))?;
        silhouette(
            &plant.occluders,
            Seat::Module {
                kind: &module.kind,
                plane: module.plane,
                place,
            },
        )
    } else if let Some((plane, point)) = maps::centre(scene, id) {
        silhouette(&plant.occluders, Seat::Point { plane, point })
    } else {
        let listed = elements::listed(scene)
            .iter()
            .any(|element| element.id == id);

        return Err(Refusal::missing(listed, id));
    };

    Ok(Silhouette {
        id,
        columns: 180,
        rows: 46,
        shade,
    })
}
