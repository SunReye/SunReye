//! Shading as a table (ADR 17): which substrings a scene shades depends on where the sun stands,
//! not on the date, so it is traced once per scene over the sky and a time step looks it up.

use std::borrow::Cow;

use crate::kept::Digest;
use crate::module::{Module, Shade};
use crate::perez::cos_incidence;
use crate::plan::Nodes;
use crate::shade::Casters;
use crate::{ModuleType, Occluder, Place, Plane, Sun};

/// Degrees between nodes, in elevation and in azimuth.
pub const STEP: u16 = 2;
/// From the horizon to the zenith, both included.
pub const ELEVATIONS: usize = 90 / STEP as usize + 1;
/// From north round to north, which wraps.
pub const AZIMUTHS: usize = 360 / STEP as usize;

/// Each substring's beam shade at every node of a grid over the sky, for one scene and layout.
/// The grid does not depend on the location, so a sky view or a horizon can be laid over it.
#[derive(Debug, Default)]
pub struct ShadingTable {
    /// What it was traced from.
    scene: Scene,
    /// How many substrings a node's row holds, in plan order.
    width: usize,
    /// Row by row, elevation by azimuth: how much of each substring lies in shade, of
    /// `shade::WHOLE`. Empty with nothing to shade.
    nodes: Vec<u8>,
}

/// What shading reads of a plan: the shade casters and each of its modules.
#[derive(Debug, Default, PartialEq)]
struct Scene {
    occluders: Vec<Occluder>,
    modules: Vec<Row>,
}

/// What shading reads of a module: its size, bypass diodes, plane and place, and how many alike
/// it stands for.
#[derive(Debug, PartialEq)]
struct Row {
    width: f64,
    height: f64,
    bypass_diodes: u8,
    plane: Plane,
    place: Option<Place>,
    like: u32,
}

impl Scene {
    fn of(plan: &Nodes, occluders: &[Occluder]) -> Self {
        let modules = plan.modules().map(|(module_type, module)| Row {
            width: module_type.width,
            height: module_type.height,
            bypass_diodes: module_type.bypass_diodes,
            plane: module.plane,
            place: module.place,
            like: module.like,
        });
        Self {
            occluders: occluders.to_vec(),
            modules: modules.collect(),
        }
    }
}

impl ShadingTable {
    /// Traces the table again when what shading reads of `plan` under `occluders` changed since
    /// it was traced, and says whether it did.
    pub(crate) fn refresh_for(&mut self, plan: &Nodes, occluders: &[Occluder]) -> bool {
        let scene = Scene::of(plan, occluders);
        if scene == self.scene {
            return false;
        }
        *self = Self::trace(plan, scene);
        true
    }

    fn trace(plan: &Nodes, scene: Scene) -> Self {
        let width = plan.substrings();
        let placed = scene.modules.iter().any(|module| module.place.is_some());
        if scene.occluders.is_empty() || !placed {
            return Self {
                scene,
                width,
                nodes: Vec::new(),
            };
        }
        let modules: Vec<_> = plan.modules().collect();
        let mut nodes = vec![0; ELEVATIONS * AZIMUTHS * width];
        for (node, row) in nodes.chunks_exact_mut(width).enumerate() {
            mark(&modules, sun_at(node), &scene.occluders, row);
        }
        Self {
            scene,
            width,
            nodes,
        }
    }

    /// The shade of `plan`'s substrings under `sun`, as `exact_row` has it. The table must have
    /// been refreshed for `plan` under `occluders`.
    pub(crate) fn shade(&self, plan: &Nodes, occluders: &[Occluder], sun: Sun) -> Looked<'_> {
        Looked(self.exact_row(plan, occluders, sun, 0..usize::MAX))
    }

    /// The same for `modules` of the plan's alone: the rest of the row is the nearest node's.
    pub(crate) fn shade_of(
        &self,
        plan: &Nodes,
        occluders: &[Occluder],
        sun: Sun,
        modules: std::ops::Range<usize>,
    ) -> Looked<'_> {
        Looked(self.exact_row(plan, occluders, sun, modules))
    }

    /// The substrings at the node nearest `sun`, how much of each lies in shade, except each of
    /// `modules` with a substring on whose beam the four nodes around the sun disagree: a
    /// shadow's edge crosses it between them, so it is traced at the sun itself (#890). `None` as
    /// `row`.
    fn exact_row(
        &self,
        plan: &Nodes,
        occluders: &[Occluder],
        sun: Sun,
        modules: std::ops::Range<usize>,
    ) -> Option<Cow<'_, [u8]>> {
        let nearest = self.row(sun)?;
        let width = nearest.len();
        let around = around(90.0 - sun.zenith, sun.azimuth).map(|node| {
            self.nodes
                .get(node * width..(node + 1) * width)
                .unwrap_or_default()
        });
        let disagree = |k: usize| {
            let lit = around.map(|row| row.get(k).is_some_and(|&covered| covered == 0));
            lit.contains(&true) && lit.contains(&false)
        };
        let traced: Vec<_> = plan
            .modules()
            .enumerate()
            .filter(|(k, _)| modules.contains(k))
            .filter(|(_, (module_type, module))| span(module_type, module).any(disagree))
            .map(|(_, module)| module)
            .collect();
        if traced.is_empty() {
            return Some(Cow::Borrowed(nearest));
        }
        let casters = Casters::under(sun, occluders);
        let mut row = nearest.to_vec();
        for (module_type, module) in traced {
            if let Some(shaded) = row.get_mut(span(module_type, module)) {
                cover(&casters, (module_type, module), sun, shaded);
            }
        }
        Some(Cow::Owned(row))
    }

    /// Feeds `digest` every node's row over `substrings`; that it is open where it shades
    /// nothing.
    pub(crate) fn describe(&self, substrings: std::ops::Range<usize>, digest: &mut Digest) {
        if self.nodes.is_empty() {
            digest.of(&"open");
            return;
        }
        for row in self.rows() {
            digest.bytes(row.get(substrings.clone()).unwrap_or_default());
        }
    }

    /// Whether the scene shades anything: without, no shading loss is computed.
    pub(crate) const fn shades(&self) -> bool {
        !self.nodes.is_empty()
    }

    /// Each node's row of substrings, how much of each lies in shade, in node order; none with
    /// nothing to shade.
    pub(crate) fn rows(&self) -> impl Iterator<Item = &[u8]> {
        self.nodes.chunks_exact(self.width.max(1))
    }

    /// The substrings at the node nearest `sun`, how much of each lies in shade; `None` with the
    /// sun down or nothing to shade.
    pub(crate) fn row(&self, sun: Sun) -> Option<&[u8]> {
        let elevation = 90.0 - sun.zenith;
        if self.nodes.is_empty() || elevation < 0.0 {
            return None;
        }
        let node = nearest(elevation, sun.azimuth);
        self.nodes.get(node * self.width..(node + 1) * self.width)
    }
}

/// A plan's substrings under one sun, how much of each lies in shade; nothing with the sun down
/// or nothing to shade.
pub struct Looked<'a>(Option<Cow<'a, [u8]>>);

impl Looked<'_> {
    pub(crate) fn shade(&self) -> Shade<'_> {
        Shade::Looked(self.0.as_deref().unwrap_or_default())
    }
}

/// Where the substrings of `module`, and of those alike it stands for, lie in a row.
fn span(module_type: &ModuleType, module: &Module) -> std::ops::Range<usize> {
    let parts = usize::from(module_type.bypass_diodes.max(1));
    let like = usize::try_from(module.like).unwrap_or(usize::MAX);
    module.first..module.first + parts * like
}

/// How much of each of `plan`'s substrings lies in shade under `sun`, of `shade::WHOLE`, traced at
/// the sun itself.
pub fn traced(plan: &Nodes, occluders: &[Occluder], sun: Sun) -> Vec<u8> {
    let modules: Vec<_> = plan.modules().collect();
    let mut row = vec![0; plan.substrings()];
    mark(&modules, sun, occluders, &mut row);
    row
}

/// Writes in `row` how much of each substring of `modules`, in their order, lies in shade under
/// `sun`.
fn mark(modules: &[(&ModuleType, &Module)], sun: Sun, occluders: &[Occluder], row: &mut [u8]) {
    let casters = Casters::under(sun, occluders);
    for &(module_type, module) in modules {
        if let Some(shaded) = row.get_mut(span(module_type, module)) {
            cover(&casters, (module_type, module), sun, shaded);
        }
    }
}

/// Writes in `shaded` how much of each of the module's substrings lies in shade under `sun`:
/// none when it is not placed or faces away.
fn cover(
    casters: &Casters,
    (module_type, module): (&ModuleType, &Module),
    sun: Sun,
    shaded: &mut [u8],
) {
    shaded.fill(0);
    if let Some(place) = module.place
        && cos_incidence(module.plane, sun) > 0.0
    {
        casters.cover(module_type, module.plane, place, shaded);
    }
}

#[expect(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    reason = "rounded and kept within the grid first"
)]
pub fn nearest(elevation: f64, azimuth: f64) -> usize {
    let step = f64::from(STEP);
    let up = (elevation / step).round().clamp(0.0, 90.0 / step) as usize;
    let round = ((azimuth + 180.0) / step).round().rem_euclid(360.0 / step) as usize;
    up * AZIMUTHS + round
}

/// The four nodes around a sun at `elevation` and `azimuth`: the corners of its cell of the grid.
#[expect(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    reason = "floored and kept within the grid first"
)]
fn around(elevation: f64, azimuth: f64) -> [usize; 4] {
    let step = f64::from(STEP);
    let top = ELEVATIONS - 1;
    let below = ((elevation / step).floor().max(0.0) as usize).min(top);
    let before = ((azimuth + 180.0) / step).floor().rem_euclid(360.0 / step) as usize;
    let (above, after) = ((below + 1).min(top), (before + 1) % AZIMUTHS);
    [
        below * AZIMUTHS + before,
        below * AZIMUTHS + after,
        above * AZIMUTHS + before,
        above * AZIMUTHS + after,
    ]
}

/// The sun at a node: azimuths from north, −180, round through east.
#[expect(
    clippy::cast_precision_loss,
    reason = "a node's index is far below 2^52"
)]
pub fn sun_at(node: usize) -> Sun {
    let (up, round) = (node / AZIMUTHS, node % AZIMUTHS);
    let step = f64::from(STEP);
    Sun {
        zenith: (step * (-(up as f64)) + 90.0),
        azimuth: (step * (round as f64) - 180.0),
    }
}
