//! The silhouette (ADR 37, #1002): what the scene closes of the sky seen from a module or from a
//! roof face's centre, by id, on the shading table's grid.
//!
//! On the Satteldach of `year_run::house`, modules 15 to 17 lie about x 3, z 6.5 on the south face
//! 11, which falls south at 45°; a neighbour's wall 9 m tall stands along z 11, 4.5 m beyond them.

use sunreye_pv::BEHIND;

use super::year_run::house;
use crate::{Code, Engine, Id, Neighbour, Shown, Silhouette};

fn wall() -> Neighbour {
    Neighbour {
        id: "DEHE0001".into(),
        faces: vec![vec![
            [0.0, 0.0, 11.0],
            [10.0, 0.0, 11.0],
            [10.0, 9.0, 11.0],
            [0.0, 9.0, 11.0],
        ]],
        shown: Shown::Shown,
    }
}

/// The node at `elevation` and `azimuth`, west positive, both on the grid's 2° steps.
fn at(seen: &Silhouette, elevation: u32, azimuth: i32) -> u8 {
    let (up, round) = (elevation / 2, u32::try_from(azimuth + 180).unwrap() / 2);

    seen.shade[usize::try_from(up * seen.columns + round).unwrap()]
}

fn seen(engine: &Engine, id: u64) -> Silhouette {
    engine.silhouette(Id(id)).unwrap()
}

#[test]
fn a_modules_and_a_faces_silhouette_hold_the_neighbours_wall_south_of_them() {
    let mut engine = house();

    engine.surround(vec![wall()]);

    for id in [15, 11] {
        let found = seen(&engine, id);

        assert_eq!(found.id, Id(id));
        assert_eq!((found.columns, found.rows), (180, 46));
        assert_eq!(found.shade.len(), 180 * 46);
        assert_eq!(
            at(&found, 20, 0),
            100,
            "{id}: the wall closes the low south sky"
        );
        assert_eq!(at(&found, 80, 0), 0, "{id}: and leaves the high sun free");
        assert_eq!(
            at(&found, 20, 90),
            0,
            "{id}: not the west, past the wall's end"
        );
        assert_eq!(
            at(&found, 10, 180),
            BEHIND,
            "{id}: the north sun is behind the roof's plane"
        );
    }
}

#[test]
fn without_a_wall_nothing_closes_the_sky() {
    let engine = house();

    for id in [15, 11] {
        let found = seen(&engine, id);

        assert!(
            found
                .shade
                .iter()
                .all(|&share| share == 0 || share == BEHIND),
            "{id}"
        );
    }
}

#[test]
fn an_id_that_is_no_module_or_face_is_refused() {
    let engine = house();

    // 18 is the string; 999 is nothing.
    assert_eq!(engine.silhouette(Id(18)).unwrap_err().code, Code::WrongKind);
    assert_eq!(
        engine.silhouette(Id(999)).unwrap_err().code,
        Code::UnknownId
    );
}
