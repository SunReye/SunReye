//! Shading as a table (ADR 17): which substrings a scene shades depends on where the sun stands,
//! not on the date, so it is traced once per scene over the sky and a time step looks it up.

use std::ops::Range;

use crate::bytes::{Reader, Writer};
use crate::kept::Digest;
use crate::module::{Module, Shade};
use crate::perez::cos_incidence;
use crate::plan::Nodes;
use crate::shade::{Casters, may_shade};
use crate::{ModuleType, Occluder, Place, Plane, Sun};

mod rows;

use rows::Rows;

/// Degrees between nodes, in elevation and in azimuth.
pub const STEP: u16 = 2;
/// From the horizon to the zenith, both included.
pub const ELEVATIONS: usize = 90 / STEP as usize + 1;
/// From north round to north, which wraps.
pub const AZIMUTHS: usize = 360 / STEP as usize;
/// The grid's nodes, elevation by azimuth.
const NODES: usize = ELEVATIONS * AZIMUTHS;

/// Which layout of bytes a share of a table is written in: the WASM build that reads them is the
/// browser's key (ADR 37), so this only guards against bytes of something else.
const FORMAT: u64 = 0x5359_5441_424c_0002;

/// Each substring's beam shade at every node of a grid over the sky, for one scene and layout.
/// The grid does not depend on the location, so a sky view or a horizon can be laid over it.
#[derive(Debug, Default)]
pub struct ShadingTable {
    /// What it was traced from.
    scene: Scene,
    /// Each node's row, elevation by azimuth: how much of each substring lies in shade, of
    /// `shade::WHOLE`, in plan order. None with nothing to shade.
    rows: Rows,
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

/// One of a count of shares of the grid's nodes (ADR 37, #1009): every node that many apart,
/// from its own first, so each share takes its turn at every elevation and azimuth and the
/// shares weigh alike.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Share {
    share: usize,
    shares: usize,
}

impl Share {
    /// Every node.
    const WHOLE: Self = Self {
        share: 0,
        shares: 1,
    };

    /// `share` of `shares`, from 0; none where it is none of them, or there are more shares
    /// than nodes.
    #[must_use]
    pub const fn new(share: usize, shares: usize) -> Option<Self> {
        if share < shares && shares <= NODES {
            Some(Self { share, shares })
        } else {
            None
        }
    }

    fn nodes(self) -> impl Iterator<Item = usize> {
        (self.share..NODES).step_by(self.shares)
    }
}

/// A share of a plan's shading table (ADR 37, #1009): what a Web Worker answers. The shares of
/// one count, one after the other in any order, are the table as [`crate::Plan::keep`] takes it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TablePart {
    pub table: Vec<u8>,
    /// Whether what shading reads of the plan changed since the table the plan held was traced.
    pub traced: bool,
    /// How many cells, a module at a node, it traced against the casters.
    pub cells: usize,
}

/// Each cell of the grid as its four corners, as `around` finds them.
fn cells() -> impl Iterator<Item = [usize; 4]> {
    let top = ELEVATIONS - 1;
    (0..ELEVATIONS).flat_map(move |below| {
        let above = (below + 1).min(top);
        (0..AZIMUTHS).map(move |before| {
            let after = (before + 1) % AZIMUTHS;
            [
                below * AZIMUTHS + before,
                below * AZIMUTHS + after,
                above * AZIMUTHS + before,
                above * AZIMUTHS + after,
            ]
        })
    })
}

/// What a refresh traced again: which of the plan's modules, and how many of their cells (a
/// module at a node) against the casters.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct Retraced {
    pub modules: Vec<usize>,
    pub cells: usize,
}

/// The occluders one list holds and the other does not, counting those alike.
fn changed<'a>(before: &'a [Occluder], after: &'a [Occluder]) -> Vec<&'a Occluder> {
    let mut changed = Vec::new();
    for (one, other) in [(before, after), (after, before)] {
        let mut matched = vec![false; other.len()];
        for occluder in one {
            let found = other
                .iter()
                .enumerate()
                .position(|(i, o)| o == occluder && matched.get(i) == Some(&false));
            match found.and_then(|i| matched.get_mut(i)) {
                Some(seen) => *seen = true,
                None => changed.push(occluder),
            }
        }
    }
    changed
}

impl Scene {
    /// Where each module's substrings lie in a row.
    fn spans(&self) -> Vec<Range<usize>> {
        let mut first = 0;
        self.modules
            .iter()
            .map(|row| {
                let parts = usize::from(row.bypass_diodes.max(1));
                let like = usize::try_from(row.like).unwrap_or(usize::MAX);
                let span = first..first + parts * like;
                first = span.end;
                span
            })
            .collect()
    }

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

    /// Whether nothing shades: no caster, or no module with a place.
    fn open(&self) -> bool {
        self.occluders.is_empty() || !self.modules.iter().any(|module| module.place.is_some())
    }

    fn digest(&self) -> u64 {
        Digest::new().of(self).finish()
    }
}

/// A table being traced row by row from the one kept (ADR 37): each module the kept table holds
/// alike keeps its cells, but at the nodes where a caster added or taken away may shade it.
struct Tracer<'a> {
    kept: &'a Rows,
    modules: Vec<(&'a ModuleType, &'a Module)>,
    /// Where the kept table's rows hold each module's cells; none for one it lacks.
    from: Vec<Option<Range<usize>>>,
    changed: Vec<&'a Occluder>,
    occluders: &'a [Occluder],
    /// A kept row and the one being traced, each written afresh at every node.
    held: Vec<u8>,
    row: Vec<u8>,
    /// The modules to trace at the node under way.
    wanted: Vec<usize>,
    /// Each module traced at some node.
    traced: Vec<bool>,
    cells: usize,
}

impl<'a> Tracer<'a> {
    fn new(kept: &'a ShadingTable, plan: &'a Nodes, scene: &'a Scene) -> Self {
        let modules: Vec<_> = plan.modules().collect();
        let from = kept.alike(scene);
        Self {
            kept: &kept.rows,
            // A module the kept table lacks is traced, whichever way it faces.
            traced: from.iter().map(Option::is_none).collect(),
            from,
            changed: changed(&kept.scene.occluders, &scene.occluders),
            occluders: &scene.occluders,
            held: vec![0; kept.rows.width()],
            row: vec![0; plan.substrings()],
            wanted: Vec::new(),
            modules,
            cells: 0,
        }
    }

    /// The row at `node`: what the kept table holds of it, and the rest traced.
    fn row(&mut self, node: usize) -> &[u8] {
        let sun = sun_at(node);
        self.row.fill(0);
        self.carry(node);
        self.want(sun);
        if !self.wanted.is_empty() {
            let casters = Casters::under(sun, self.occluders);
            let wanted = std::mem::take(&mut self.wanted);
            for &k in &wanted {
                self.trace(k, &casters, sun);
            }
            self.cells += wanted.len();
            self.wanted = wanted;
        }
        &self.row
    }

    /// Traces module `k` under `sun` into the row.
    fn trace(&mut self, k: usize, casters: &Casters, sun: Sun) {
        let Some(&(module_type, module)) = self.modules.get(k) else {
            return;
        };
        if let Some(shaded) = self.row.get_mut(span(module_type, module)) {
            cover(casters, (module_type, module), sun, shaded);
        }
        if let Some(traced) = self.traced.get_mut(k) {
            *traced = true;
        }
    }

    /// Copies into the row the cells the kept table holds of each module at `node`.
    fn carry(&mut self, node: usize) {
        if self.kept.lit(node) {
            return;
        }
        self.kept.read(node, &mut self.held);
        for (from, &(module_type, module)) in self.from.iter().zip(&self.modules) {
            let cells = from.clone().and_then(|from| self.held.get(from));
            let into = self.row.get_mut(span(module_type, module));
            if let (Some(cells), Some(into)) = (cells, into)
                && cells.len() == into.len()
            {
                into.copy_from_slice(cells);
            }
        }
    }

    /// Notes the modules to trace under `sun`: each one the kept table lacks, each one it holds
    /// that a caster added or taken away may shade. A module without a place, or behind whose
    /// plane the sun stands, is lit, and no caster is asked.
    fn want(&mut self, sun: Sun) {
        self.wanted.clear();
        for (k, (from, &(module_type, module))) in self.from.iter().zip(&self.modules).enumerate() {
            let Some(place) = module.place else { continue };
            let may =
                |occluder: &&Occluder| may_shade(occluder, module_type, (module.plane, place), sun);
            let facing = cos_incidence(module.plane, sun) > 0.0;
            if facing && (from.is_none() || self.changed.iter().any(may)) {
                self.wanted.push(k);
            }
        }
    }

    fn retraced(self) -> Retraced {
        Retraced {
            modules: (0..self.traced.len())
                .filter(|&k| self.traced.get(k) == Some(&true))
                .collect(),
            cells: self.cells,
        }
    }
}

impl ShadingTable {
    /// The table as the browser keeps it between sessions (#999): its one share.
    pub(crate) fn export(&self) -> Vec<u8> {
        written(&self.scene, Share::WHOLE, &self.rows)
    }

    /// `share` of the table of what shading reads of `plan` under `occluders` (ADR 37, #1009):
    /// this table's rows where it was traced from that, and traced otherwise, keeping what this
    /// table holds alike. None once it traced more than `at_most` cells.
    pub(crate) fn part(
        &self,
        plan: &Nodes,
        occluders: &[Occluder],
        share: Share,
        at_most: usize,
    ) -> Option<TablePart> {
        let scene = Scene::of(plan, occluders);
        if scene == self.scene {
            let mut rows = Rows::of(self.rows.width());
            for node in share.nodes().filter(|&node| node < self.rows.len()) {
                rows.push_from(&self.rows, node);
            }
            return Some(TablePart {
                table: written(&scene, share, &rows),
                traced: false,
                cells: 0,
            });
        }
        let (rows, retraced) = self.traced(plan, &scene, share, at_most)?;
        Some(TablePart {
            table: written(&scene, share, &rows),
            traced: true,
            cells: retraced.cells,
        })
    }

    /// The table shares wrote, one after the other, where they are every share of one count and
    /// were traced from what shading reads of `plan` under `occluders`; none otherwise, or where
    /// the bytes are no such shares.
    pub(crate) fn import(plan: &Nodes, occluders: &[Occluder], bytes: &[u8]) -> Option<Self> {
        let scene = Scene::of(plan, occluders);
        let (digest, width) = (scene.digest(), plan.substrings());
        let mut read = Reader::new(bytes);
        let mut parts: Vec<Option<Rows>> = Vec::new();
        while parts.is_empty() || !read.ended() {
            let of_scene = read.u64()? == FORMAT && read.u64()? == digest;
            (of_scene && read.count()? == width).then_some(())?;
            let share = Share::new(read.count()?, read.count()?)?;
            if parts.is_empty() {
                parts.resize(share.shares, None);
            }
            let rows = Rows::read_from(&mut read, width)?;
            let whole = rows.len()
                == if scene.open() {
                    0
                } else {
                    share.nodes().count()
                };
            (whole && parts.len() == share.shares).then_some(())?;
            let slot = parts.get_mut(share.share).filter(|slot| slot.is_none())?;
            *slot = Some(rows);
        }
        let parts: Vec<Rows> = parts.into_iter().collect::<Option<_>>()?;
        let mut rows = Rows::of(width);
        if !scene.open() {
            for node in 0..NODES {
                rows.push_from(parts.get(node % parts.len())?, node / parts.len());
            }
        }
        Some(Self { scene, rows })
    }

    /// Traces the table again where what shading reads of `plan` under `occluders` changed since
    /// it was traced, and says what it traced: nothing where nothing changed.
    pub(crate) fn refresh_for(&mut self, plan: &Nodes, occluders: &[Occluder]) -> Option<Retraced> {
        let scene = Scene::of(plan, occluders);
        if scene == self.scene {
            return None;
        }
        let (rows, retraced) = self.traced(plan, &scene, Share::WHOLE, usize::MAX)?;
        *self = Self { scene, rows };
        Some(retraced)
    }

    /// The rows at `share`'s nodes of the table of `plan` under `scene`, each module this table
    /// holds alike keeping its cells there but at the nodes where an occluder added or taken away
    /// may shade it (ADR 37); no rows with nothing to shade. None once it traced more than
    /// `at_most` cells.
    fn traced(
        &self,
        plan: &Nodes,
        scene: &Scene,
        share: Share,
        at_most: usize,
    ) -> Option<(Rows, Retraced)> {
        let mut rows = Rows::of(plan.substrings());
        if scene.open() {
            return Some((rows, Retraced::default()));
        }
        let mut tracer = Tracer::new(self, plan, scene);
        for node in share.nodes() {
            rows.push(tracer.row(node));
            if tracer.cells > at_most {
                return None;
            }
        }
        Some((rows, tracer.retraced()))
    }

    /// Where this table's rows hold the cells of each of `scene`'s modules: the first module it
    /// holds alike and not yet taken, none where it holds no cells.
    fn alike(&self, scene: &Scene) -> Vec<Option<Range<usize>>> {
        let spans = self.scene.spans();
        let mut taken = vec![self.rows.is_empty(); self.scene.modules.len()];
        let mut take = |row: &Row| {
            let i = (0..taken.len())
                .filter(|&i| taken.get(i) == Some(&false))
                .find(|&i| self.scene.modules.get(i) == Some(row))?;
            if let Some(taken) = taken.get_mut(i) {
                *taken = true;
            }
            spans.get(i).cloned()
        };
        scene.modules.iter().map(&mut take).collect()
    }

    /// The shade of `plan`'s substrings under `sun`, as `exact_row` has it. The table must have
    /// been refreshed for `plan` under `occluders`.
    pub(crate) fn shade(&self, plan: &Nodes, occluders: &[Occluder], sun: Sun) -> Looked {
        Looked(self.exact_row(plan, occluders, sun, 0..usize::MAX))
    }

    /// The same for `modules` of the plan's alone: the rest of the row is lit.
    pub(crate) fn shade_of(
        &self,
        plan: &Nodes,
        occluders: &[Occluder],
        sun: Sun,
        modules: Range<usize>,
    ) -> Looked {
        Looked(self.exact_row(plan, occluders, sun, modules))
    }

    /// The substrings of `modules` at the node nearest `sun`, how much of each lies in shade,
    /// except each module with a substring on whose beam the four nodes around the sun disagree:
    /// a shadow's edge crosses it between them, so it is traced at the sun itself (#890). None
    /// with the sun down, or with nothing shaded at the node or around it.
    fn exact_row(
        &self,
        plan: &Nodes,
        occluders: &[Occluder],
        sun: Sun,
        modules: Range<usize>,
    ) -> Option<Vec<u8>> {
        let elevation = 90.0 - sun.zenith;
        if self.rows.is_empty() || elevation < 0.0 {
            return None;
        }
        let nearest = nearest(elevation, sun.azimuth);
        let around = around(elevation, sun.azimuth);
        if self.rows.lit(nearest) && around.iter().all(|&node| self.rows.lit(node)) {
            return None;
        }
        let of: Vec<_> = plan
            .modules()
            .enumerate()
            .filter(|(k, _)| modules.contains(k))
            .map(|(_, module)| module)
            .collect();
        let spans = || {
            of.iter()
                .map(|(module_type, module)| span(module_type, module))
        };
        let within = spans().map(|span| span.start).min()?..spans().map(|span| span.end).max()?;
        let mut row = vec![0; within.end];
        self.rows
            .read_span(nearest, within.clone(), row.get_mut(within.clone())?);
        let mut corners = vec![0; 4 * within.len()];
        for (cells, node) in corners.chunks_exact_mut(within.len().max(1)).zip(around) {
            self.rows.read_span(node, within.clone(), cells);
        }
        let disagree = |k: usize| {
            let lit = |corner: usize| {
                let cell = corner * within.len() + (k - within.start);
                corners.get(cell).is_some_and(|&covered| covered == 0)
            };
            let lit = [lit(0), lit(1), lit(2), lit(3)];
            lit.contains(&true) && lit.contains(&false)
        };
        let traced: Vec<_> = of
            .iter()
            .filter(|(module_type, module)| span(module_type, module).any(disagree))
            .collect();
        if traced.is_empty() {
            return Some(row);
        }
        let casters = Casters::under(sun, occluders);
        for &&(module_type, module) in &traced {
            if let Some(shaded) = row.get_mut(span(module_type, module)) {
                cover(&casters, (module_type, module), sun, shaded);
            }
        }
        Some(row)
    }

    /// Feeds `digest` every node's row over `substrings`; that it is open where it shades
    /// nothing.
    pub(crate) fn describe(&self, substrings: Range<usize>, digest: &mut Digest) {
        if self.rows.is_empty() {
            digest.of(&"open");
            return;
        }
        let mut cells = vec![0; substrings.len()];
        for node in 0..self.rows.len() {
            self.rows.read_span(node, substrings.clone(), &mut cells);
            digest.bytes(&cells);
        }
    }

    /// The nodes at the corners of each cell of the grid whose four corners disagree on whether
    /// a substring of `module` is lit: a sun in such a cell has the module traced at itself
    /// (#890). None where nothing shades.
    pub(crate) fn edges(&self, (module_type, module): (&ModuleType, &Module)) -> Vec<usize> {
        let span = span(module_type, module);
        let parts = span.len();
        if self.rows.is_empty() || parts == 0 {
            return Vec::new();
        }
        // The module's cells at every node, node by node.
        let mut covered = vec![0; NODES * parts];
        for (node, cells) in covered.chunks_exact_mut(parts).enumerate() {
            self.rows.read_span(node, span.clone(), cells);
        }
        let lit = |node: usize, k: usize| covered.get(node * parts + k).is_some_and(|&c| c == 0);
        let disagree = |corners: &[usize; 4]| {
            (0..parts).any(|k| {
                let lit = corners.map(|node| lit(node, k));
                lit.contains(&true) && lit.contains(&false)
            })
        };
        let mut marked = vec![false; NODES];
        for node in cells().filter(disagree).flatten() {
            if let Some(mark) = marked.get_mut(node) {
                *mark = true;
            }
        }
        (0..marked.len())
            .filter(|&node| marked.get(node) == Some(&true))
            .collect()
    }

    /// Whether a step under `sun` traces the plan's `k`th module at the sun itself: the four
    /// nodes around it disagree on one of its substrings.
    #[cfg(test)]
    pub(crate) fn traces(&self, plan: &Nodes, k: usize, sun: Sun) -> bool {
        let Some((module_type, module)) = plan.modules().nth(k) else {
            return false;
        };
        let cells = self.cells();
        let width = self.rows.width();
        let lit = |node: usize, at: usize| {
            cells
                .get(node * width + at)
                .is_some_and(|&covered| covered == 0)
        };
        span(module_type, module).any(|at| {
            let lit = around(90.0 - sun.zenith, sun.azimuth).map(|node| lit(node, at));
            lit.contains(&true) && lit.contains(&false)
        })
    }

    /// Every node's row, in node order.
    #[cfg(test)]
    pub(crate) fn cells(&self) -> Vec<u8> {
        let mut cells = vec![0; self.rows.len() * self.rows.width()];
        for (node, row) in cells.chunks_exact_mut(self.rows.width().max(1)).enumerate() {
            self.rows.read(node, row);
        }
        cells
    }

    /// Whether the scene shades anything: without, no shading loss is computed.
    pub(crate) const fn shades(&self) -> bool {
        !self.rows.is_empty()
    }

    /// Hands `read` each node and its row of substrings, how much of each lies in shade, in node
    /// order: the nodes with a substring in shade alone.
    pub(crate) fn each_shaded(&self, mut read: impl FnMut(usize, &[u8])) {
        let mut row = vec![0; self.rows.width()];
        for node in (0..self.rows.len()).filter(|&node| !self.rows.lit(node)) {
            self.rows.read(node, &mut row);
            read(node, &row);
        }
    }

    /// The substrings at the node nearest `sun`, how much of each lies in shade; `None` with the
    /// sun down or nothing to shade.
    #[cfg(test)]
    pub(crate) fn row(&self, sun: Sun) -> Option<Vec<u8>> {
        let elevation = 90.0 - sun.zenith;
        if self.rows.is_empty() || elevation < 0.0 {
            return None;
        }
        let mut row = vec![0; self.rows.width()];
        self.rows.read(nearest(elevation, sun.azimuth), &mut row);
        Some(row)
    }
}

/// A share's bytes: the hash of the scene its table was traced from, which share it is, and its
/// nodes' rows.
fn written(scene: &Scene, share: Share, rows: &Rows) -> Vec<u8> {
    let mut out = Writer::default();
    out.u64(FORMAT)
        .u64(scene.digest())
        .count(rows.width())
        .count(share.share)
        .count(share.shares);
    rows.write(&mut out);
    out.done()
}

/// A plan's substrings under one sun, how much of each lies in shade; nothing with the sun down
/// or nothing to shade.
pub struct Looked(Option<Vec<u8>>);

impl Looked {
    pub(crate) fn shade(&self) -> Shade<'_> {
        Shade::Looked(self.0.as_deref().unwrap_or_default())
    }
}

/// Where the substrings of `module`, and of those alike it stands for, lie in a row.
fn span(module_type: &ModuleType, module: &Module) -> Range<usize> {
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
