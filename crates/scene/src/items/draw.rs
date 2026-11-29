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

    /// A closed box from `[right, up, out]` corner `from` to `to`, `place` taking a corner to
    /// x, y and z: six sheets, each counter-clockwise seen from outside the box. `place` keeps
    /// the frame's turn: right, up and out run as x, y and z do.
    pub fn block(&mut self, place: impl Fn([f64; 3]) -> [f64; 3], from: [f64; 3], to: [f64; 3]) {
        let ([r, u, o], [right, top, out]) = (from, to);
        let sheets = [
            [
                [r, u, out],
                [right, u, out],
                [right, top, out],
                [r, top, out],
            ],
            [[r, u, o], [r, top, o], [right, top, o], [right, u, o]],
            [
                [r, top, o],
                [r, top, out],
                [right, top, out],
                [right, top, o],
            ],
            [[r, u, o], [right, u, o], [right, u, out], [r, u, out]],
            [
                [right, u, o],
                [right, top, o],
                [right, top, out],
                [right, u, out],
            ],
            [[r, u, o], [r, u, out], [r, top, out], [r, top, o]],
        ];

        for sheet in sheets {
            self.quad(sheet.map(&place));
        }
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
