//! ETRS89 / UTM (GRS80) by Krüger's series to the fourth order, good to well under a millimetre
//! inside a zone, and the metres east and north of one place to another.

use std::f64::consts::PI;

const A: f64 = 6_378_137.0;
const FLATTENING: f64 = 1.0 / 298.257_222_101;
const SCALE: f64 = 0.9996;
const FALSE_EASTING: f64 = 500_000.0;

/// The series' third flattening.
const N: f64 = FLATTENING / (2.0 - FLATTENING);
const N2: f64 = N * N;
const N3: f64 = N2 * N;
const N4: f64 = N2 * N2;

/// The rectifying radius.
const RADIUS: f64 = A / (1.0 + N) * (1.0 + N2 / 4.0 + N4 / 64.0);

/// Geodetic to transverse Mercator.
const ALPHA: [f64; 4] = [
    N / 2.0 - 2.0 * N2 / 3.0 + 5.0 * N3 / 16.0 + 41.0 * N4 / 180.0,
    13.0 * N2 / 48.0 - 3.0 * N3 / 5.0 + 557.0 * N4 / 1440.0,
    61.0 * N3 / 240.0 - 103.0 * N4 / 140.0,
    49_561.0 * N4 / 161_280.0,
];

/// Transverse Mercator to geodetic.
const BETA: [f64; 4] = [
    N / 2.0 - 2.0 * N2 / 3.0 + 37.0 * N3 / 96.0 - N4 / 360.0,
    N2 / 48.0 + N3 / 15.0 - 437.0 * N4 / 1440.0,
    17.0 * N3 / 480.0 - 37.0 * N4 / 840.0,
    4397.0 * N4 / 161_280.0,
];

/// Conformal to geodetic latitude.
const DELTA: [f64; 4] = [
    2.0 * N - 2.0 * N2 / 3.0 - 2.0 * N3 + 116.0 * N4 / 45.0,
    7.0 * N2 / 3.0 - 8.0 * N3 / 5.0 - 227.0 * N4 / 45.0,
    56.0 * N3 / 15.0 - 136.0 * N4 / 35.0,
    4279.0 * N4 / 630.0,
];

/// The central meridian of UTM `zone`, in radians.
fn meridian(zone: u8) -> f64 {
    (6.0 * f64::from(zone) - 183.0) * PI / 180.0
}

/// `(easting, northing)` in metres of the position in UTM `zone`, north hemisphere.
#[must_use]
pub fn to_utm(zone: u8, latitude: f64, longitude: f64) -> (f64, f64) {
    let phi = latitude.to_radians();
    let lambda = longitude.to_radians() - meridian(zone);
    let q = 2.0 * N.sqrt() / (1.0 + N);
    let t = (phi.sin().atanh() - q * (q * phi.sin()).atanh()).sinh();
    let xi = t.atan2(lambda.cos());
    let eta = (lambda.sin() / t.hypot(1.0)).atanh();
    let (mut easting, mut northing) = (eta, xi);
    for (j, alpha) in (1_u8..).zip(ALPHA) {
        let k = 2.0 * f64::from(j);
        easting += alpha * (k * xi).cos() * (k * eta).sinh();
        northing += alpha * (k * xi).sin() * (k * eta).cosh();
    }
    (
        FALSE_EASTING + SCALE * RADIUS * easting,
        SCALE * RADIUS * northing,
    )
}

/// `(latitude, longitude)` in degrees of a UTM `zone` position, north hemisphere.
#[must_use]
pub fn from_utm(zone: u8, easting: f64, northing: f64) -> (f64, f64) {
    let xi = northing / (SCALE * RADIUS);
    let eta = (easting - FALSE_EASTING) / (SCALE * RADIUS);
    let (mut xi_prime, mut eta_prime) = (xi, eta);
    for (j, beta) in (1_u8..).zip(BETA) {
        let k = 2.0 * f64::from(j);
        xi_prime -= beta * (k * xi).sin() * (k * eta).cosh();
        eta_prime -= beta * (k * xi).cos() * (k * eta).sinh();
    }
    let chi = (xi_prime.sin() / eta_prime.cosh()).asin();
    let mut phi = chi;
    for (j, delta) in (1_u8..).zip(DELTA) {
        phi += delta * (2.0 * f64::from(j) * chi).sin();
    }
    let lambda = meridian(zone) + eta_prime.sinh().atan2(xi_prime.cos());
    (phi.to_degrees(), lambda.to_degrees())
}

/// `(latitude in radians, prime vertical radius, meridian radius)` at `latitude` degrees.
fn radii(latitude: f64) -> (f64, f64, f64) {
    let e2 = FLATTENING * (2.0 - FLATTENING);
    let phi = latitude.to_radians();
    let w = (1.0 - e2 * phi.sin().powi(2)).sqrt();

    (phi, A / w, A * (1.0 - e2) / w.powi(3))
}

/// Metres east and north of `origin` to `point`, both `(latitude, longitude)` in degrees, by the
/// ellipsoid's radii of curvature at the origin: within a few millimetres over a kilometre.
#[must_use]
pub fn offset(origin: (f64, f64), point: (f64, f64)) -> (f64, f64) {
    let (phi, prime, meridian) = radii(origin.0);
    (
        (point.1 - origin.1).to_radians() * phi.cos() * prime,
        (point.0 - origin.0).to_radians() * meridian,
    )
}

/// The `(latitude, longitude)` in degrees that lies `east` and `north` metres from `origin`: the
/// inverse of [`offset`].
#[must_use]
pub fn displaced(origin: (f64, f64), east: f64, north: f64) -> (f64, f64) {
    let (phi, prime, meridian) = radii(origin.0);
    (
        origin.0 + (north / meridian).to_degrees(),
        origin.1 + (east / (prime * phi.cos())).to_degrees(),
    )
}
