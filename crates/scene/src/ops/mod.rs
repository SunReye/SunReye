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

/// Declares each operation's module, its place in [`Operation`] and its dispatch.
macro_rules! operations {
    ($($module:ident :: $name:ident),* $(,)?) => {
        $(
            mod $module;
            pub use $module::$name;
        )*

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

// A new operation is its module and one line here, in alphabetical order.
operations! {
    add_roof_item::AddRoofItem,
    add_wall_item::AddWallItem,
    delete::Delete,
    delete_point::DeletePoint,
    draw_line::DrawLine,
    draw_rectangle::DrawRectangle,
    import_building::ImportBuilding,
    place_dormer::PlaceDormer,
    place_roof::PlaceRoof,
    insert_point::InsertPoint,
    r#move::Move,
    move_point::MovePoint,
    resize::Resize,
    roof_from_lines::RoofFromLines,
    rotate::Rotate,
    set_overhang::SetOverhang,
    set_pitch::SetPitch,
}

pub use place_dormer::ReadyDormer;
pub use place_roof::ReadyRoof;
