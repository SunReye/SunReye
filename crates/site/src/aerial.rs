//! The aerial image (ADR 33): the WMS request for the square round a position, and the reader that
//! turns a service's answer into the image and the scene coordinates of its four corners. No I/O:
//! the core fetches.

use jpeg_decoder::Decoder;

use crate::geodesy::{from_utm, offset, to_utm};
use crate::region::Region;

/// How a region's WMS is asked for its aerial image.
#[derive(Debug, Clone, Copy)]
pub struct Service {
    /// The `GetMap` endpoint, up to and including the `?`.
    pub endpoint: &'static str,
    pub layer: &'static str,
    /// The service's own resolution: the image is asked for at it, so nothing is resampled here.
    pub metres_per_pixel: f64,
    /// The credit line shown while the image is (ADR 33, *Credits*).
    pub credit: &'static str,
    /// The licence's name, as the source's terms call it.
    pub licence: &'static str,
    pub licence_url: &'static str,
}

/// A `GetMap` request and what its answer must be.
#[derive(Debug, Clone)]
pub struct AerialRequest {
    /// The whole request, which carries the exact position to the state's service.
    pub url: String,
    pixels: u32,
    /// The grid's corners, top left first and clockwise, as `(easting, northing)`.
    grid: [(f64, f64); 4],
    zone: u8,
    origin: (f64, f64),
}

/// The image as fetched, and where it lies in the scene.
#[derive(Debug, Clone, PartialEq)]
pub struct AerialImage {
    /// The service's bytes, never decoded and encoded again.
    pub jpeg: Vec<u8>,
    pub width: u32,
    pub height: u32,
    /// The image's top left, top right, bottom right and bottom left corners as scene metres
    /// `[x, z]`: +x east, −z true north. The image's up is grid north, so it lies slightly turned.
    pub corners: [[f64; 2]; 4],
}

/// Why an answer is no aerial image.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AerialError {
    /// The service answered an error, which it does with HTTP 200.
    Service,
    /// The bytes are no JPEG that decodes.
    Malformed,
    /// The image is not the size asked for.
    Size,
    /// All white: what Hessen's service answers outside its extent.
    Blank,
}

impl AerialError {
    /// A stable code, as the core's API names it.
    #[must_use]
    pub const fn code(self) -> &'static str {
        match self {
            Self::Service => "service",
            Self::Malformed => "malformed",
            Self::Size => "size",
            Self::Blank => "blank",
        }
    }
}

impl Region {
    /// The request for the `side` metres square round the position, at the service's resolution.
    #[must_use]
    pub fn aerial_request(&self, latitude: f64, longitude: f64, side: f64) -> AerialRequest {
        let Service {
            endpoint,
            layer,
            metres_per_pixel,
            ..
        } = self.aerial;
        let (easting, northing) = to_utm(self.utm_zone, latitude, longitude);
        let half = side / 2.0;
        let (west, south, east, north) = (
            easting - half,
            northing - half,
            easting + half,
            northing + half,
        );
        // The count of pixels is a few thousand: far below any float's integer range.
        #[expect(
            clippy::cast_possible_truncation,
            clippy::cast_sign_loss,
            reason = "a few thousand"
        )]
        let pixels = (side / metres_per_pixel).round() as u32;
        let url = format!(
            "{endpoint}SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS={layer}&STYLES=\
             &CRS=EPSG:{epsg}&BBOX={west:.2},{south:.2},{east:.2},{north:.2}\
             &WIDTH={pixels}&HEIGHT={pixels}&FORMAT=image/jpeg",
            epsg = 25_800 + u32::from(self.utm_zone),
        );
        AerialRequest {
            url,
            pixels,
            grid: [(west, north), (east, north), (east, south), (west, south)],
            zone: self.utm_zone,
            origin: (latitude, longitude),
        }
    }
}

impl AerialRequest {
    /// The image `body` answers this request with.
    ///
    /// # Errors
    /// An error from the service, bytes that are no JPEG, an image of another size, or an
    /// all-white one.
    pub fn read(&self, body: &[u8]) -> Result<AerialImage, AerialError> {
        if body
            .first()
            .is_some_and(|first| first.is_ascii_whitespace() || *first == b'<')
        {
            return Err(AerialError::Service);
        }
        let mut decoder = Decoder::new(body);
        decoder.read_info().map_err(|_| AerialError::Malformed)?;
        let info = decoder.info().ok_or(AerialError::Malformed)?;
        let (width, height) = (u32::from(info.width), u32::from(info.height));
        if (width, height) != (self.pixels, self.pixels) {
            return Err(AerialError::Size);
        }
        let pixels = decoder.decode().map_err(|_| AerialError::Malformed)?;
        if pixels.iter().all(|&channel| channel >= WHITE) {
            return Err(AerialError::Blank);
        }
        Ok(AerialImage {
            jpeg: body.to_vec(),
            width,
            height,
            corners: self.grid.map(|(easting, northing)| {
                let place = from_utm(self.zone, easting, northing);
                let (east, north) = offset(self.origin, place);
                [east, -north]
            }),
        })
    }
}

/// A channel at least this bright, in every pixel, is an all-white answer: JPEG leaves a white
/// image at 255, and a real picture is never all of it.
const WHITE: u8 = 252;

#[cfg(test)]
mod tests;
