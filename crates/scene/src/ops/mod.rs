//! The named operations (ADR 31), one module each.

use serde::Deserialize;

use crate::scene::Scene;
use crate::{Id, Refusal};

/// The scene an operation edits. The engine keeps it only if the operation goes through, and
/// works out the answer from what changed.
pub struct Draft<'a> {
    pub scene: &'a mut Scene,
    next_id: &'a mut u64,
}

impl<'a> Draft<'a> {
    pub const fn new(scene: &'a mut Scene, next_id: &'a mut u64) -> Self {
        Self { scene, next_id }
    }

    /// A new element's id.
    pub const fn id(&mut self) -> Id {
        let id = Id(*self.next_id);

        *self.next_id += 1;

        id
    }
}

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
    draw_rectangle::DrawRectangle,
}
