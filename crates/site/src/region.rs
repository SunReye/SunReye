//! The region list: each region's name and the outline that tells, offline, whether a position
//! lies in it.

use crate::aerial::Service;

mod hessen;

/// A state or country Home has public site services for.
#[derive(Debug, Clone, Copy)]
pub struct Region {
    /// A stable key: lowercase ASCII.
    pub id: &'static str,
    pub name: &'static str,
    /// The UTM zone the region's services are in (ETRS89, EPSG:258xx).
    pub utm_zone: u8,
    /// Where its aerial image comes from.
    pub aerial: Service,
    /// Whose data the outline is, and on what licence.
    pub outline_source: Source,
    /// Rings of `(latitude, longitude)` in degrees; a point is inside when it lies in an odd number
    /// of them, so a ring inside another is a hole.
    outline: &'static [&'static [(f64, f64)]],
}

/// Whose data something is: the credit line to show, and the licence's name and where it is
/// published.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Source {
    pub credit: &'static str,
    pub licence: &'static str,
    pub licence_url: &'static str,
}

/// Every region, Hessen first.
pub const REGIONS: &[Region] = &[Region {
    id: "hessen",
    name: "Hessen",
    utm_zone: 32,
    aerial: Service {
        endpoint: "https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-images.ows?",
        layer: "he_dop20_rgb",
        metres_per_pixel: 0.2,
        credit: "Geobasisdaten © Hessische Verwaltung für Bodenmanagement und Geoinformation (HVBG), DOP20",
        licence: "Datenlizenz Deutschland – Zero – Version 2.0",
        licence_url: "https://www.govdata.de/dl-de/zero-2-0",
    },
    outline_source: Source {
        credit: "© GeoBasis-DE / BKG (2025), vereinfacht",
        licence: "Datenlizenz Deutschland – Namensnennung – Version 2.0",
        licence_url: "https://www.govdata.de/dl-de/by-2-0",
    },
    outline: hessen::OUTLINE,
}];

impl Region {
    /// Whether the position lies inside the region's outline.
    #[must_use]
    pub fn covers(&self, latitude: f64, longitude: f64) -> bool {
        self.outline
            .iter()
            .filter(|ring| inside(ring, latitude, longitude))
            .count()
            % 2
            == 1
    }
}

/// The names of the regions there are, for a refusal and for the site's status.
#[must_use]
pub fn region_names() -> Vec<String> {
    REGIONS
        .iter()
        .map(|region| region.name.to_owned())
        .collect()
}

/// The region that covers the position, if any.
#[must_use]
pub fn region_at(latitude: f64, longitude: f64) -> Option<&'static Region> {
    REGIONS
        .iter()
        .find(|region| region.covers(latitude, longitude))
}

/// Even-odd ray casting towards the east.
fn inside(ring: &[(f64, f64)], latitude: f64, longitude: f64) -> bool {
    let edges = ring.iter().zip(ring.iter().skip(1).chain(ring.first()));
    edges
        .filter(|&(&(lat, lon), &(next_lat, next_lon))| {
            (lat > latitude) != (next_lat > latitude)
                && longitude < (next_lon - lon) * (latitude - lat) / (next_lat - lat) + lon
        })
        .count()
        % 2
        == 1
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_region_names_are_the_lists() {
        assert_eq!(region_names(), ["Hessen"]);
    }

    #[test]
    fn each_region_names_its_aerial_images_credit_line_and_licence() {
        let hessen = region_at(50.0826, 8.2416).unwrap().aerial;

        assert_eq!(
            hessen.credit,
            "Geobasisdaten © Hessische Verwaltung für Bodenmanagement und Geoinformation (HVBG), DOP20"
        );
        assert_eq!(
            hessen.licence,
            "Datenlizenz Deutschland – Zero – Version 2.0"
        );
        assert_eq!(hessen.licence_url, "https://www.govdata.de/dl-de/zero-2-0");
        for region in REGIONS {
            let Service {
                credit,
                licence,
                licence_url,
                ..
            } = region.aerial;
            assert!(credit.contains('©'), "{}: {credit}", region.name);
            assert!(!licence.is_empty(), "{}", region.name);
            assert!(licence_url.starts_with("https://"), "{}", region.name);
        }
    }

    #[test]
    fn hessen_covers_its_towns_and_not_the_neighbours_across_its_borders() {
        let hessen = [
            ("Wiesbaden Schlossplatz", 50.0826, 8.2416),
            ("Frankfurt Römer", 50.1106, 8.6821),
            ("Kassel Rathaus", 51.3127, 9.4797),
            ("Fulda Dom", 50.5558, 9.6808),
        ];
        let outside = [
            // Across the Rhine from Wiesbaden.
            ("Mainz Dom", 49.9987, 8.2743),
            ("Heidelberg Schloss", 49.4106, 8.7153),
            ("Würzburg Residenz", 49.7926, 9.9381),
            ("Göttingen Markt", 51.5333, 9.9355),
            ("Berlin", 52.52, 13.405),
        ];
        for (place, latitude, longitude) in hessen {
            let found = region_at(latitude, longitude).map(|region| region.id);
            assert_eq!(found, Some("hessen"), "{place}");
        }
        for (place, latitude, longitude) in outside {
            assert!(region_at(latitude, longitude).is_none(), "{place}");
        }
    }
}
