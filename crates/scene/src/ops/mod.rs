//! The named operations (ADR 31), one module each.

use serde::Deserialize;

use crate::draft::Draft;
use crate::{Id, Refusal};

mod against;
mod fixed;
mod loops;
mod regenerate;
#[expect(
    clippy::redundant_pub_crate,
    reason = "the engine reads a group's points; `pub` would publish it through the crate's glob"
)]
pub(crate) mod selection;
mod shape;
mod template_openings;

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
mod add;
mod add_ac_circuit;
mod add_roof_item;
mod add_string;
mod add_type;
mod add_wall_item;
mod attach;
mod auto_string;
mod delete;
mod delete_point;
mod draw_line;
mod draw_rectangle;
mod duplicate;
mod extend_fence;
mod fill_face;
mod import_building;
mod insert_point;
mod lay_row;
mod r#move;
mod move_point;
mod place_dormer;
mod place_roof;
mod place_template;
mod reshape;
mod resize;
mod roof_from_lines;
mod rotate;
mod set;
mod set_overhang;
mod set_pitch;
mod unwire;
mod wire;

operations! {
    add::Add,
    add_ac_circuit::AddAcCircuit,
    add_roof_item::AddRoofItem,
    add_string::AddString,
    add_type::AddType,
    add_wall_item::AddWallItem,
    attach::Attach,
    auto_string::AutoString,
    delete::Delete,
    delete_point::DeletePoint,
    draw_line::DrawLine,
    draw_rectangle::DrawRectangle,
    duplicate::Duplicate,
    extend_fence::ExtendFence,
    fill_face::FillFace,
    import_building::ImportBuilding,
    insert_point::InsertPoint,
    lay_row::LayRow,
    r#move::Move,
    move_point::MovePoint,
    place_dormer::PlaceDormer,
    place_roof::PlaceRoof,
    place_template::PlaceTemplate,
    reshape::Reshape,
    resize::Resize,
    roof_from_lines::RoofFromLines,
    rotate::Rotate,
    set::Set,
    set_overhang::SetOverhang,
    set_pitch::SetPitch,
    unwire::Unwire,
    wire::Wire,
}

pub use add::{Object, Place};
pub use add_type::NewType;
pub use against::Against;
#[expect(
    clippy::redundant_pub_crate,
    reason = "the read `landing` lays as Lay row does; `pub` would publish it through the crate's glob"
)]
pub(crate) use lay_row::{Target, typed};
pub use place_dormer::ReadyDormer;
pub use place_roof::ReadyRoof;
pub use place_template::{LHouse, Template};
pub use set::Property;
pub use wire::WireInto;

impl Operation {
    /// The elements it moves or reshapes, as it names them; not those it only places onto, as a
    /// dormer's face.
    pub(crate) fn moves(&self) -> Vec<Id> {
        match self {
            Self::Move(Move { ids, .. })
            | Self::Rotate(Rotate { ids, .. })
            | Self::Delete(Delete { ids }) => ids.clone(),
            Self::RoofFromLines(RoofFromLines { edges, .. }) => edges.clone(),
            Self::MovePoint(MovePoint { point, .. }) | Self::DeletePoint(DeletePoint { point }) => {
                vec![*point]
            }
            Self::ExtendFence(ExtendFence { fence, .. }) => vec![*fence],
            Self::InsertPoint(InsertPoint { edge, .. })
            | Self::SetOverhang(SetOverhang { edge, .. }) => vec![*edge],
            Self::Reshape(Reshape { building, .. }) => vec![*building],
            Self::SetPitch(SetPitch { face, .. }) => vec![*face],
            Self::Resize(
                Resize::Edge { id, .. }
                | Resize::Corner { id, .. }
                | Resize::Pitch { id, .. }
                | Resize::EaveHeight { id, .. }
                | Resize::RoofPitch { id, .. }
                | Resize::Width { id, .. }
                | Resize::Height { id, .. }
                | Resize::Sill { id, .. }
                | Resize::Depth { id, .. }
                | Resize::Railing { id, .. }
                | Resize::Floor { id, .. }
                | Resize::Radius { id, .. }
                | Resize::Length { id, .. }
                | Resize::Field { id, .. },
            ) => vec![*id],
            Self::Add(_)
            | Self::AddAcCircuit(_)
            | Self::AddRoofItem(_)
            | Self::AddString(_)
            | Self::AddType(_)
            | Self::AddWallItem(_)
            | Self::Attach(_)
            | Self::AutoString(_)
            | Self::DrawLine(_)
            | Self::DrawRectangle(_)
            | Self::FillFace(_)
            // A copy is new: its originals stay where they are.
            | Self::Duplicate(_)
            | Self::ImportBuilding(_)
            | Self::LayRow(_)
            | Self::PlaceDormer(_)
            | Self::PlaceRoof(_)
            | Self::PlaceTemplate(_)
            | Self::Unwire(_)
            | Self::Wire(_)
            // What it sets reshapes nothing.
            | Self::Set(_) => Vec::new(),
        }
    }
}
