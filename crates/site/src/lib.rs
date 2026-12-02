//! The site context's data (ADR 33, *Sources*): the regions Home has public services for, and the
//! readers that turn a service's bytes into scene data. No I/O: the core fetches.

#![expect(
    clippy::suboptimal_flops,
    reason = "a fused multiply is a library call in WASM and the series are written as printed"
)]

mod aerial;
mod geodesy;
mod region;

pub use aerial::{AerialError, AerialImage, AerialRequest, Service};
pub use geodesy::displaced;
pub use region::{REGIONS, Region, Source, region_at, region_names};
