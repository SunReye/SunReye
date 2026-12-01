use std::collections::BTreeMap;

use crate::scene::Scene;
use crate::strings::Limits;
use crate::{Code, Id, Warning};

/// The scene an operation edits. The engine keeps it only if the operation goes through, and
/// works out the answer from what changed.
pub struct Draft<'a> {
    pub scene: &'a mut Scene,
    next_id: &'a mut u64,
    warnings: Vec<Warning>,
    /// It is a drag's preview: what the pointer takes past a wall's end or a face's edge is
    /// kept there (ADR 35), where a typed value would be refused.
    keeping: bool,
    /// The profile limits of the inverters without a type, as the host handed them (ADR 34).
    limits: Option<&'a BTreeMap<u32, Limits>>,
}

impl<'a> Draft<'a> {
    pub const fn new(scene: &'a mut Scene, next_id: &'a mut u64) -> Self {
        Self {
            scene,
            next_id,
            warnings: Vec::new(),
            keeping: false,
            limits: None,
        }
    }

    /// The same draft with the profile limits the host handed.
    pub const fn handed(mut self, limits: &'a BTreeMap<u32, Limits>) -> Self {
        self.limits = Some(limits);

        self
    }

    /// The profile limits of the inverters without a type, by device.
    pub const fn limits(&self) -> Option<&'a BTreeMap<u32, Limits>> {
        self.limits
    }

    /// The same draft as a drag's preview, or not.
    pub const fn dragged(mut self, dragged: bool) -> Self {
        self.keeping = dragged;

        self
    }

    /// Whether the operation keeps what it moves in place rather than refuse it.
    pub const fn keeping(&self) -> bool {
        self.keeping
    }

    /// A new element's id.
    pub const fn id(&mut self) -> Id {
        let id = Id(*self.next_id);

        *self.next_id += 1;

        id
    }

    /// The scene, and new ids drawn as `id` draws them, at once: for an edit that draws only
    /// the ids it turns out to need.
    pub fn split(&mut self) -> (&mut Scene, impl FnMut() -> Id + '_) {
        let next = &mut *self.next_id;

        (&mut *self.scene, move || {
            let id = Id(*next);

            *next += 1;

            id
        })
    }

    /// Tells the person something about an operation that goes through.
    pub fn warn(&mut self, code: Code, ids: Vec<Id>) {
        self.warnings.push(Warning { code, ids });
    }

    /// What the operation warned of.
    pub fn warnings(self) -> Vec<Warning> {
        self.warnings
    }
}
