//! The named operations (ADR 31), one module each.

use serde::Deserialize;

use crate::Refusal;
use crate::draft::Draft;

mod fixed;
mod loops;
mod regenerate;
#[expect(
    clippy::redundant_pub_crate,
    reason = "the engine reads a group's points; `pub` would publish it through the crate's glob"
)]
pub(crate) mod selection;
mod shape;

/// Declares each operation's place in [`Operation`] and its dispatch.
macro_rules! operations {
    ($($module:ident :: $name:ident),* $(,)?) => {
        $(pub use $module::$name;)*

        /// An edit of the scene, named by `op`.
        #[derive(Clone, Debug, Deserialize)]
        #[serde(tag = "op", rename_all = "camelCase")]
        pub enum Operation {
            $($name($name),)*
        }

        impl Operation {
            pub(crate) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
                match self {
                    $(Self::$name(operation) => operation.run(draft),)*
                }
            }
        }
    };
}

// A new operation is its module, declared here by name so that `cargo shear` sees it, and one
// line in the list below: both in alphabetical order.
mod add_roof_item;
mod add_wall_item;
mod delete;
mod delete_point;
mod draw_line;
mod draw_rectangle;
mod duplicate;
mod import_building;
mod insert_point;
mod r#move;
mod move_point;
mod place_dormer;
mod place_roof;
mod place_template;
mod resize;
mod roof_from_lines;
mod rotate;
mod set_overhang;
mod set_pitch;

operations! {
    add_roof_item::AddRoofItem,
    add_wall_item::AddWallItem,
    delete::Delete,
    delete_point::DeletePoint,
    draw_line::DrawLine,
    draw_rectangle::DrawRectangle,
    duplicate::Duplicate,
    import_building::ImportBuilding,
    insert_point::InsertPoint,
    r#move::Move,
    move_point::MovePoint,
    place_dormer::PlaceDormer,
    place_roof::PlaceRoof,
    place_template::PlaceTemplate,
    resize::Resize,
    roof_from_lines::RoofFromLines,
    rotate::Rotate,
    set_overhang::SetOverhang,
    set_pitch::SetPitch,
}

pub use place_dormer::ReadyDormer;
pub use place_roof::ReadyRoof;
pub use place_template::{LHouse, Template};
