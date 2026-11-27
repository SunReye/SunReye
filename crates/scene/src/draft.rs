use crate::Id;
use crate::scene::Scene;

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
