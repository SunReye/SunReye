//! The site context's data (ADR 33, *Sources*): the regions Home has public services for, and the
//! readers that turn a service's bytes into scene data. No I/O: the core fetches.

mod region;

pub use region::{REGIONS, Region, region_at};
