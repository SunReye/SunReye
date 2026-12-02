//! The WMS reader on recorded answers (`samples/dop20`), at Wiesbaden Schlossplatz.

use super::*;
use crate::REGIONS;

const SCHLOSSPLATZ: &[u8] = include_bytes!("../../samples/dop20/schlossplatz.jpg");
const OUTSIDE: &[u8] = include_bytes!("../../samples/dop20/outside.jpg");
const SERVICE_ERROR: &[u8] = include_bytes!("../../samples/dop20/service-error.xml");

fn hessen() -> &'static Region {
    REGIONS.first().unwrap()
}

/// The recorded request: a 100 m square round the place.
fn recorded() -> AerialRequest {
    hessen().aerial_request(50.0826, 8.2416, 100.0)
}

#[test]
fn the_request_asks_the_service_for_the_square_in_the_grid_at_its_own_resolution() {
    // As recorded in `samples/dop20/LICENCE.md`.
    let expected = "https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-images.ows?\
        SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=he_dop20_rgb&STYLES=&CRS=EPSG:25832\
        &BBOX=445691.15,5548040.04,445791.15,5548140.04&WIDTH=500&HEIGHT=500&FORMAT=image/jpeg";

    assert_eq!(recorded().url, expected);

    // The site square is 500 m at 0.2 m: one request of 2500 px.
    let site = hessen().aerial_request(50.0826, 8.2416, 500.0);
    assert!(site.url.contains("&WIDTH=2500&HEIGHT=2500&"));
}

#[test]
fn the_sample_is_kept_as_fetched_and_its_corners_lie_at_their_true_places() {
    let image = recorded().read(SCHLOSSPLATZ).unwrap();

    assert_eq!(image.jpeg, SCHLOSSPLATZ);
    assert_eq!((image.width, image.height), (500, 500));
    // Metres east and −north of the position, from Snyder's transverse Mercator series and the
    // ellipsoid's radii: the grid's top left is north-west of the position, and grid north lies
    // 0.58° east of true north here, so the square lies turned.
    let expected = [
        [-50.5239, -49.5079],
        [49.5083, -50.5235],
        [50.5229, 49.5078],
        [-49.5074, 50.5234],
    ];
    for (corner, expected) in image.corners.iter().zip(expected) {
        assert!(
            (corner[0] - expected[0]).abs() < 0.01,
            "{corner:?} {expected:?}"
        );
        assert!(
            (corner[1] - expected[1]).abs() < 0.01,
            "{corner:?} {expected:?}"
        );
    }
}

#[test]
fn a_point_known_in_the_sample_lands_within_two_decimetres_of_its_place() {
    let image = recorded().read(SCHLOSSPLATZ).unwrap();
    // Pixel (123, 321) of 500 × 500 is the grid point 25.4 m west and 14.2 m south of the
    // position's grid place at 0.2 m a pixel: independently, by Snyder's series and the
    // ellipsoid's radii, 25.2637 m west and 14.4622 m south of the position.
    let (u, v) = (123.0 / 500.0, 321.0 / 500.0);
    let [top_left, top_right, bottom_right, bottom_left] = image.corners;
    let at = |axis: usize| {
        let top = top_left[axis] + (top_right[axis] - top_left[axis]) * u;
        let bottom = bottom_left[axis] + (bottom_right[axis] - bottom_left[axis]) * u;
        top + (bottom - top) * v
    };

    assert!((at(0) - -25.2637).abs() < 0.2, "{}", at(0));
    assert!((at(1) - 14.4622).abs() < 0.2, "{}", at(1));
}

#[test]
fn an_error_the_service_answers_with_status_200_is_refused_by_its_body() {
    assert_eq!(recorded().read(SERVICE_ERROR), Err(AerialError::Service));
}

#[test]
fn bytes_that_are_no_jpeg_or_a_cut_one_are_malformed() {
    let cut = SCHLOSSPLATZ.get(..2000).unwrap();

    assert_eq!(recorded().read(cut), Err(AerialError::Malformed));
    assert_eq!(
        recorded().read(b"GIF89a not a jpeg"),
        Err(AerialError::Malformed)
    );
    assert_eq!(recorded().read(b""), Err(AerialError::Malformed));
}

#[test]
fn the_all_white_answer_outside_the_services_extent_is_refused() {
    let request = hessen().aerial_request(51.9, 9.5, 100.0);

    assert_eq!(request.read(OUTSIDE), Err(AerialError::Blank));
}

#[test]
fn an_image_of_another_size_than_asked_is_refused() {
    let asked = hessen().aerial_request(50.0826, 8.2416, 120.0);

    assert_eq!(asked.read(SCHLOSSPLATZ), Err(AerialError::Size));
}

#[test]
fn each_refusal_has_a_stable_code() {
    let codes = [
        AerialError::Service,
        AerialError::Malformed,
        AerialError::Size,
        AerialError::Blank,
    ]
    .map(AerialError::code);

    assert_eq!(codes, ["service", "malformed", "size", "blank"]);
}

#[test]
fn a_place_displaced_by_metres_is_that_many_metres_away() {
    let origin = (50.0826, 8.2416);

    let moved = crate::displaced(origin, 50.0, -30.0);

    let (east, north) = crate::geodesy::offset(origin, moved);
    assert!(
        (east - 50.0).abs() < 1e-6 && (north + 30.0).abs() < 1e-6,
        "{east} {north}"
    );
    // Independently: a degree of latitude is about 111.2 km here, of longitude 71.4 km.
    assert!(
        (moved.0 - (origin.0 - 30.0 / 111_237.0)).abs() < 2e-6,
        "{moved:?}"
    );
    assert!(
        (moved.1 - (origin.1 + 50.0 / 71_460.0)).abs() < 3e-6,
        "{moved:?}"
    );
}
