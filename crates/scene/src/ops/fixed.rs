//! A fixed face is not edited (ADR 30): the one check every edit of a shape runs first.

use crate::scene::{Building, Part, Scene};
use crate::{Code, Id, Refusal};

/// Refuses an edit of the shape of what `ids` name where that is a fixed face or would leave one
/// behind: the building or part it is in, an edge of that part's wall line or a point such an
/// edge ends at. The refusal names the fixed faces.
pub fn unedited(scene: &Scene, ids: &[Id]) -> Result<(), Refusal> {
    let fixed: Vec<Id> = scene
        .buildings
        .iter()
        .flat_map(|building| building.parts.iter().map(move |part| (building, part)))
        .flat_map(|(building, part)| {
            let whole = ids.contains(&building.id) || shaped(building, part, ids);
            let faces = part.fixed_faces.iter().map(|face| face.id);

            faces.filter(move |id| whole || ids.contains(id))
        })
        .collect();

    if fixed.is_empty() {
        Ok(())
    } else {
        Err(Refusal {
            code: Code::FixedFace,
            ids: fixed,
        })
    }
}

/// Whether `ids` name `part`, an edge of its wall line or an end of one.
fn shaped(building: &Building, part: &Part, ids: &[Id]) -> bool {
    let sides = part.wall_line.iter();
    let mut named = sides
        .filter_map(|side| building.edge(side.edge))
        .flat_map(|edge| [edge.id, edge.from, edge.to]);

    ids.contains(&part.id) || named.any(|id| ids.contains(&id))
}
