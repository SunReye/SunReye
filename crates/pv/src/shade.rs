//! Beam shade on a placed module's bypass-diode substrings (ADR 20).

use crate::{ModuleType, Occluder, Place, Plane, Point, Sun};

/// Sample points per substring, edge to edge: across its strip, and along the module's long side.
const ACROSS: u32 = 3;
const ALONG: u32 = 9;
/// What the samples weigh, as the trapezoid rule over the substring: a node's share of the
/// substring's sky closed is the shaded samples' weight over this.
pub const WHOLE: u8 = 4 * 16;
/// Metres the samples on a substring's edge stand inside it, so a shadow that ends on the line
/// between two substrings takes only the one it covers.
const INSET: f64 = 1e-4;
/// Metres a ray travels before it counts, so a module's own roof never shades it.
const CLEARANCE: f64 = 1e-6;

/// Slack on the bounds that rule a caster out for a module, in metres and of 1: a caster a
/// rounding error out of reach is still tested.
const SLACK: f64 = 1e-9;
/// The cosine of incidence from which a module's own plane rules casters out; below it a ray
/// gains too little height per metre to tell the plane from what lies in it.
const FACING: f64 = 1e-4;

/// What casts beam shade under one sun.
pub struct Casters {
    toward_sun: Point,
    casters: Vec<Caster>,
}

/// An occluder with what the sun's ray fixes of its test, in the ball that holds it.
struct Caster {
    centre: Point,
    radius: f64,
    shape: Shape,
}

enum Shape {
    Triangle(Triangle),
    /// About the caster's centre.
    Sphere {
        radius: f64,
    },
    Cylinder {
        base: Point,
        radius: f64,
        height: f64,
    },
    Cone {
        base: Point,
        radius: f64,
        height: f64,
    },
}

impl Casters {
    pub fn under(sun: Sun, occluders: &[Occluder]) -> Self {
        let toward_sun = direction(sun);
        let casters = occluders
            .iter()
            .filter_map(|occluder| Caster::new(toward_sun, occluder));
        Self {
            toward_sun,
            casters: casters.collect(),
        }
    }

    /// How many of the module's substrings lose their beam. A substring with any shaded sample
    /// is shaded, since its most shaded cell limits its current.
    #[cfg(test)]
    pub fn shaded_substrings(&self, module: &ModuleType, plane: Plane, at: Place) -> u8 {
        self.shaded(module, plane, at, true)
    }

    /// The same with every sample tested against every caster: what ruling casters out must
    /// never change.
    #[cfg(test)]
    pub fn shaded_exhaustively(&self, module: &ModuleType, plane: Plane, at: Place) -> u8 {
        self.shaded(module, plane, at, false)
    }

    /// Marks each of the module's substrings, `parts` of them in `shaded`, that loses its beam.
    pub fn mark(&self, module: &ModuleType, plane: Plane, at: Place, shaded: &mut [bool]) {
        for part in self.shaded_parts(module, plane, at, true) {
            if let Some(mark) = shaded.get_mut(usize::from(part)) {
                *mark = true;
            }
        }
    }

    /// Writes how much of each of the module's substrings, `parts` of them in `covered`, lies in
    /// shade, in samples weighed to `WHOLE`: a substring loses its beam at any, and takes the
    /// share in its view of the sky.
    pub fn cover(&self, module: &ModuleType, plane: Plane, at: Place, covered: &mut [u8]) {
        let sampler = Sampler::new(self, module, plane, at, true);
        for (part, covered) in (0..sampler.parts).zip(covered.iter_mut()) {
            *covered = sampler
                .samples(part)
                .filter(|&(_, shaded)| shaded)
                .map(|(weight, _)| weight)
                .sum();
        }
    }

    #[cfg(test)]
    fn shaded(&self, module: &ModuleType, plane: Plane, at: Place, rule_out: bool) -> u8 {
        let shaded = self.shaded_parts(module, plane, at, rule_out).count();
        u8::try_from(shaded).unwrap_or(u8::MAX)
    }

    /// Each of the module's substrings that loses its beam.
    fn shaded_parts<'a>(
        &'a self,
        module: &'a ModuleType,
        plane: Plane,
        at: Place,
        rule_out: bool,
    ) -> impl Iterator<Item = u8> + 'a {
        let sampler = Sampler::new(self, module, plane, at, rule_out);
        (0..sampler.parts).filter(move |&part| sampler.samples(part).any(|(_, shaded)| shaded))
    }
}

/// One module's samples under one sun, against the casters that can reach it.
struct Sampler<'a> {
    module: &'a ModuleType,
    toward_sun: Point,
    centre: Point,
    near: Vec<&'a Caster>,
    long: Point,
    short: Point,
    /// Its substrings; none when no caster can reach it.
    parts: u8,
}

impl<'a> Sampler<'a> {
    fn new(
        casters: &'a Casters,
        module: &'a ModuleType,
        plane: Plane,
        at: Place,
        rule_out: bool,
    ) -> Self {
        let (tilt, azimuth) = (plane.tilt.to_radians(), plane.azimuth.to_radians());
        let up_slope = [
            azimuth.sin() * tilt.cos(),
            azimuth.cos() * tilt.cos(),
            tilt.sin(),
        ];
        let across_slope = [azimuth.cos(), -azimuth.sin(), 0.0];
        let face = Face {
            centre: at.centre,
            normal: cross(across_slope, up_slope),
            reach: module.width.hypot(module.height) / 2.0,
        };
        // Most casters cannot shade this module under this sun: each sample tests the rest.
        let near: Vec<&Caster> = casters
            .casters
            .iter()
            .filter(|c| !rule_out || c.reaches(&face, casters.toward_sun))
            .collect();
        // Substrings are strips along the long side, side by side across the short side.
        let (long, short) = if at.landscape {
            (across_slope, up_slope)
        } else {
            (up_slope, across_slope)
        };
        let parts = if near.is_empty() {
            0
        } else {
            module.bypass_diodes.max(1)
        };
        Self {
            module,
            toward_sun: casters.toward_sun,
            centre: at.centre,
            near,
            long,
            short,
            parts,
        }
    }

    /// Each of the `part`th substring's samples: its weight, and whether it lies in shade.
    fn samples(&self, part: u8) -> impl Iterator<Item = (u8, bool)> + '_ {
        samples(self.module, self.parts, part).map(move |(s, l, weight)| {
            let origin = offset(offset(self.centre, self.short, s), self.long, l);
            let shaded = self.near.iter().any(|c| c.blocks(origin, self.toward_sun));
            (weight, shaded)
        })
    }
}

/// A module as its casters see it: its samples lie in its plane, within `reach` of its centre.
/// So does a patch of a map's points (ADR 37).
pub struct Face {
    pub centre: Point,
    /// Out of its front.
    pub normal: Point,
    pub reach: f64,
}

/// The casters under one sun that can reach a face, which its points are tested against.
pub struct Near<'a> {
    toward_sun: Point,
    casters: Vec<&'a Caster>,
}

impl Casters {
    /// Those that can reach `face`.
    pub fn near(&self, face: &Face) -> Near<'_> {
        Near {
            toward_sun: self.toward_sun,
            casters: self
                .casters
                .iter()
                .filter(|c| c.reaches(face, self.toward_sun))
                .collect(),
        }
    }
}

impl Near<'_> {
    /// Those of them that can reach `face`, which must lie within the face they were found for.
    pub fn within(&self, face: &Face) -> Self {
        Near {
            toward_sun: self.toward_sun,
            casters: self
                .casters
                .iter()
                .copied()
                .filter(|c| c.reaches(face, self.toward_sun))
                .collect(),
        }
    }

    pub const fn is_empty(&self) -> bool {
        self.casters.is_empty()
    }

    /// Whether the ray from `point` toward the sun meets any of them.
    pub fn blocks(&self, point: Point) -> bool {
        self.casters
            .iter()
            .any(|c| c.blocks(point, self.toward_sun))
    }
}

/// Out of the front of `plane`, one long.
pub fn normal(plane: Plane) -> Point {
    direction(Sun {
        zenith: plane.tilt,
        azimuth: plane.azimuth,
    })
}

impl Caster {
    /// `None` for a triangle edge-on to the ray, which blocks nothing.
    fn new(ray: Point, occluder: &Occluder) -> Option<Self> {
        let upright = |base: Point, radius: f64, height: f64, shape: Shape| Self {
            centre: offset(base, [0.0, 0.0, 1.0], height / 2.0),
            radius: radius.hypot(height / 2.0),
            shape,
        };
        Some(match *occluder {
            Occluder::Triangle(corners) => {
                let [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = corners;
                let centre = [
                    (ax + bx + cx) / 3.0,
                    (ay + by + cy) / 3.0,
                    (az + bz + cz) / 3.0,
                ];
                let far = corners.map(|p| dot(sub(p, centre), sub(p, centre)));
                Self {
                    centre,
                    radius: far.into_iter().fold(0.0, f64::max).sqrt(),
                    shape: Shape::Triangle(Triangle::new(ray, corners)?),
                }
            }
            Occluder::Sphere { centre, radius } => Self {
                centre,
                radius: radius.abs(),
                shape: Shape::Sphere { radius },
            },
            Occluder::Cylinder {
                base,
                radius,
                height,
            } => {
                let shape = Shape::Cylinder {
                    base,
                    radius,
                    height,
                };
                upright(base, radius, height, shape)
            }
            Occluder::Cone {
                base,
                radius,
                height,
            } => {
                let shape = Shape::Cone {
                    base,
                    radius,
                    height,
                };
                upright(base, radius, height, shape)
            }
        })
    }

    /// Whether a ray toward the sun, `ray`, from any of the module's samples could meet it. It
    /// cannot when the caster lies behind the module along the ray, beside the rays, or on or
    /// behind the module's own plane.
    fn reaches(&self, face: &Face, ray: Point) -> bool {
        let to = sub(self.centre, face.centre);
        let along = dot(to, ray);
        let apart = (self.radius + face.reach).mul_add(1.0 + SLACK, SLACK);
        if along < -apart || along.mul_add(-along, dot(to, to)) > apart * apart {
            return false;
        }
        let facing = dot(face.normal, ray);
        if facing < FACING {
            return true;
        }
        // A ray is `facing` above the plane per metre, and counts from CLEARANCE on.
        let above = match &self.shape {
            Shape::Triangle(triangle) => {
                let heights = triangle
                    .corners
                    .map(|p| dot(sub(p, face.centre), face.normal));
                heights.into_iter().fold(f64::MIN, f64::max)
            }
            Shape::Sphere { .. } | Shape::Cylinder { .. } | Shape::Cone { .. } => {
                dot(to, face.normal) + self.radius
            }
        };
        above > CLEARANCE * facing / 2.0
    }

    /// Whether the ray from `origin` toward the sun, `ray`, meets it.
    fn blocks(&self, origin: Point, ray: Point) -> bool {
        match self.shape {
            Shape::Triangle(ref triangle) => triangle.blocks(origin, ray),
            Shape::Sphere { radius } => {
                let to = sub(origin, self.centre);
                let b = dot(ray, to);
                let discriminant = b.mul_add(b, radius.mul_add(radius, -dot(to, to)));
                discriminant >= 0.0 && discriminant.sqrt() - b > CLEARANCE
            }
            Shape::Cylinder {
                base,
                radius,
                height,
            } => cylinder(sub(origin, base), ray, radius, height),
            Shape::Cone {
                base,
                radius,
                height,
            } => cone(sub(origin, base), ray, radius, height),
        }
    }
}

/// Offsets in metres along the short and the long side of one substring's sample points, and
/// each one's weight: edge to edge, so a shadow on a substring's edge takes its beam (#889).
fn samples(module: &ModuleType, parts: u8, part: u8) -> impl Iterator<Item = (f64, f64, u8)> + '_ {
    let strip = module.width / f64::from(parts);
    let start = strip.mul_add(f64::from(part), -module.width / 2.0);
    // The trapezoid rule's weights: the end points count half.
    let spread = |k: u32, n: u32, length: f64| {
        let at = length * f64::from(k) / f64::from(n - 1);
        match k {
            0 => (INSET, 1),
            _ if k + 1 == n => (at - INSET, 1),
            _ => (at, 2),
        }
    };
    (0..ACROSS).flat_map(move |a| {
        let (s, across) = spread(a, ACROSS, strip);
        (0..ALONG).map(move |b| {
            let (l, along) = spread(b, ALONG, module.height);
            (start + s, l - module.height / 2.0, across * along)
        })
    })
}

/// The unit vector toward the sun: east, north, up.
fn direction(sun: Sun) -> Point {
    let (zenith, azimuth) = (sun.zenith.to_radians(), sun.azimuth.to_radians());
    [
        -azimuth.sin() * zenith.sin(),
        -azimuth.cos() * zenith.sin(),
        zenith.cos(),
    ]
}

pub const fn offset(p: Point, along: Point, by: f64) -> Point {
    let [x, y, z] = p;
    let [dx, dy, dz] = along;
    [by.mul_add(dx, x), by.mul_add(dy, y), by.mul_add(dz, z)]
}

pub fn sub(a: Point, b: Point) -> Point {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

pub fn dot(a: Point, b: Point) -> f64 {
    a[0].mul_add(b[0], a[1].mul_add(b[1], a[2] * b[2]))
}

pub fn cross(a: Point, b: Point) -> Point {
    [
        a[1].mul_add(b[2], -a[2] * b[1]),
        a[2].mul_add(b[0], -a[0] * b[2]),
        a[0].mul_add(b[1], -a[1] * b[0]),
    ]
}

/// A triangle under one ray direction, by Möller and Trumbore 1997: what every ray shares.
struct Triangle {
    corners: [Point; 3],
    first: Point,
    edge: Point,
    other: Point,
    normal: Point,
    det: f64,
}

impl Triangle {
    /// `None` edge-on to the ray, where nothing is blocked.
    fn new(ray: Point, corners: [Point; 3]) -> Option<Self> {
        let [first, second, third] = corners;
        let (edge, other) = (sub(second, first), sub(third, first));
        let normal = cross(ray, other);
        let det = dot(edge, normal);
        (det.abs() >= 1e-12).then_some(Self {
            corners,
            first,
            edge,
            other,
            normal,
            det,
        })
    }

    fn blocks(&self, origin: Point, ray: Point) -> bool {
        let to = sub(origin, self.first);
        let u = dot(to, self.normal) / self.det;
        if !(0.0..=1.0).contains(&u) {
            return false;
        }
        let turned = cross(to, self.edge);
        let v = dot(ray, turned) / self.det;
        let distance = dot(self.other, turned) / self.det;
        v >= 0.0 && u + v <= 1.0 && distance > CLEARANCE
    }
}

/// Metres past which a level ray no longer counts, so its stretch in a slab stays finite.
const FAR: f64 = 1e6;

/// An upright cone standing on the origin of `origin`'s frame, its apex `height` above.
fn cone(origin: Point, ray: Point, radius: f64, height: f64) -> bool {
    let [ox, oy, oz] = origin;
    let [dx, dy, dz] = ray;
    // The stretch of the ray between the base and the apex…
    let (enter, leave) = if dz.abs() < 1e-12 {
        if !(0.0..=height).contains(&oz) {
            return false;
        }
        (CLEARANCE, FAR)
    } else {
        let (bottom, top) = (-oz / dz, (height - oz) / dz);
        (bottom.min(top).max(CLEARANCE), bottom.max(top).min(FAR))
    };
    if enter > leave {
        return false;
    }
    // …where it lies inside the double cone x² + y² ≤ k²(h − z)², which below the apex is this
    // one: f(t) = at² + 2bt + c ≤ 0.
    let (kk, rest) = ((radius / height).powi(2), height - oz);
    let a = (-kk * dz).mul_add(dz, dx.mul_add(dx, dy * dy));
    let b = (kk * rest).mul_add(dz, ox.mul_add(dx, oy * dy));
    let c = (-kk * rest).mul_add(rest, ox.mul_add(ox, oy * oy));
    let inside = |t: f64| a.mul_add(t, 2.0 * b).mul_add(t, c) <= 0.0;
    let vertex = -b / a;
    inside(enter)
        || inside(leave)
        || (a > 0.0 && (enter..=leave).contains(&vertex) && inside(vertex))
}

/// An upright cylinder standing on the origin of `origin`'s frame.
fn cylinder(origin: Point, ray: Point, radius: f64, height: f64) -> bool {
    let [ox, oy, oz] = origin;
    let [dx, dy, dz] = ray;
    // The stretch of the ray inside the infinite cylinder…
    let a = dx.mul_add(dx, dy * dy);
    let b = ox.mul_add(dx, oy * dy);
    let c = ox.mul_add(ox, oy.mul_add(oy, -radius * radius));
    let (mut enter, mut leave) = if a < 1e-12 {
        if c > 0.0 {
            return false;
        }
        (f64::NEG_INFINITY, f64::INFINITY)
    } else {
        let discriminant = b.mul_add(b, -a * c);
        if discriminant < 0.0 {
            return false;
        }
        (
            (-b - discriminant.sqrt()) / a,
            (-b + discriminant.sqrt()) / a,
        )
    };
    // …and between its base and its top.
    if dz.abs() < 1e-12 {
        if !(0.0..=height).contains(&oz) {
            return false;
        }
    } else {
        let (bottom, top) = (-oz / dz, (height - oz) / dz);
        enter = enter.max(bottom.min(top));
        leave = leave.min(bottom.max(top));
    }
    enter <= leave && leave > CLEARANCE
}
