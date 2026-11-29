//! An item's mesh, laid out quad by quad (ADR 35 *Look*): plain shapes, each run of them named
//! by what it is drawn as.

use crate::{Finish, Mesh, Run};

/// A mesh being laid out.
#[derive(Default)]
pub struct Drawing {
    mesh: Mesh,
}

impl Drawing {
    /// A flat four-cornered sheet, its corners counter-clockwise seen from outside.
    pub fn quad(&mut self, corners: [[f64; 3]; 4]) {
        let first = u32::try_from(self.mesh.positions.len() / 3).unwrap_or_default();

        #[expect(
            clippy::cast_possible_truncation,
            reason = "meshes are drawn in single precision"
        )]
        self.mesh
            .positions
            .extend(corners.iter().flatten().map(|at| *at as f32));
        self.mesh
            .indices
            .extend([0, 1, 2, 0, 2, 3].map(|corner| first + corner));
    }

    /// A triangle, its corners counter-clockwise seen from outside.
    pub fn triangle(&mut self, corners: [[f64; 3]; 3]) {
        let first = u32::try_from(self.mesh.positions.len() / 3).unwrap_or_default();

        #[expect(
            clippy::cast_possible_truncation,
            reason = "meshes are drawn in single precision"
        )]
        self.mesh
            .positions
            .extend(corners.iter().flatten().map(|at| *at as f32));
        self.mesh
            .indices
            .extend([0, 1, 2].map(|corner| first + corner));
    }

    /// Names what was laid out since the last run as drawn in `finish`; nothing where that is
    /// nothing.
    pub fn finish(&mut self, finish: Finish) {
        let run: u32 = self.mesh.finishes.iter().map(|run| run.count).sum();
        let count = u32::try_from(self.mesh.indices.len()).unwrap_or_default() - run;

        if count > 0 {
            self.mesh.finishes.push(Run { finish, count });
        }
    }

    pub fn done(self) -> Mesh {
        self.mesh
    }
}
