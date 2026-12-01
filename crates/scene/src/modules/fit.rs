//! Whether a module fits where it lies (ADR 35): wholly on its face, inside its setback, the
//! setback off each dormer's wall line, off the roof items of its face and 2 cm off every other
//! module. One rule, read by laying and by every read alike.

use super::{Carrier, GAP, SETBACK, Sheet};
use crate::flat::{Flat, cross};
use crate::items::Lying;
use crate::roof;
use crate::scene::{Building, Standing};
use crate::{Code, Id, Refusal};

/// Metres two modules may share, or a module cross its setback, by the rounding of a place.
pub const TOLERANCE: f64 = 1e-6;

/// A module's lower left and upper right corner on its sheet.
pub type Area = [Flat; 2];

/// The area of a module at `at` reaching `size` across and up.
pub const fn area(at: Flat, size: Flat) -> Area {
    [at, [at[0] + size[0], at[1] + size[1]]]
}

/// The roof a module lies on: its face's sheet and setback, and what it must keep off.
pub struct Bed {
    pub sheet: Sheet,
    pub face: Id,
    pub setback: f64,
    /// The wall lines of the parts standing on the face, each on the sheet.
    holes: Vec<(Id, Vec<Flat>)>,
    /// The footprints of the roof items of a kind lying on the face, seen from above.
    items: Vec<(Id, [Flat; 4])>,
    /// The other modules on the face.
    pub modules: Vec<(Id, Area)>,
}

/// The modules lying on `carrier` in `building`, each with its area on its sheet, that `counted`
/// takes.
fn on(
    building: &Building,
    carrier: Carrier,
    types: &[super::ModuleType],
    counted: impl Fn(Id) -> bool,
) -> Vec<(Id, Area)> {
    let fields = building
        .fields
        .iter()
        .filter(|field| field.carrier == carrier);

    fields
        .flat_map(|field| {
            let datasheet = super::datasheet(types, field.module_type);

            field.modules.iter().filter_map(move |module| {
                let size = super::laid(datasheet?, module.orientation);

                Some((module.id, area(module.at, size)))
            })
        })
        .filter(|&(id, _)| counted(id))
        .collect()
}

impl Bed {
    /// The face `face` of `part` in `building`, with the modules on it that `counted` takes;
    /// none where the face is gone or stands upright.
    pub fn of(
        building: &Building,
        (part, face): (Id, Id),
        types: &[super::ModuleType],
        counted: impl Fn(Id) -> bool,
    ) -> Option<Self> {
        let own = building.parts.iter().find(|own| own.id == part)?;
        let sheet = Sheet::of(building, own, face)?;
        let frame = sheet.frame()?;
        let setback = own
            .note(face)
            .and_then(|note| note.setback)
            .unwrap_or(SETBACK);
        let holes = building
            .parts
            .iter()
            .filter(|stood| stood.standing == Standing::Face(face))
            .map(|stood| {
                let corners = stood.corners(building);

                (stood.id, corners.iter().map(|&at| sheet.at(at)).collect())
            })
            .collect();
        let items = building
            .items
            .iter()
            .filter_map(Lying::of)
            .filter(|lying| lying.face == face)
            .map(|lying| (lying.id, lying.footprint(frame)))
            .collect();
        let modules = on(building, Carrier::RoofFace { part, face }, types, counted);

        Some(Self {
            sheet,
            face,
            setback,
            holes,
            items,
            modules,
        })
    }

    /// The side `side` of the railing of the balcony `balcony` of `part` in `building`, with
    /// the modules on it that `counted` takes; none where the balcony is gone or has no
    /// railing. It has no setback, and nothing lies on it.
    pub fn railing(
        building: &Building,
        (part, balcony, side): (Id, Id, super::Side),
        types: &[super::ModuleType],
        counted: impl Fn(Id) -> bool,
    ) -> Option<Self> {
        let own = building.parts.iter().find(|own| own.id == part)?;
        let sheet =
            super::railing::sheet(building, &roof::of(building, own), (part, balcony, side))?;
        let carrier = Carrier::BalconyRailing {
            part,
            balcony,
            side,
        };

        Some(Self {
            sheet,
            face: balcony,
            setback: 0.0,
            holes: Vec::new(),
            items: Vec::new(),
            modules: on(building, carrier, types, counted),
        })
    }

    /// What `carrier` carries in `building`, with the modules on it that `counted` takes; none
    /// where it is gone or stands upright as a roof face.
    pub fn on(
        building: &Building,
        carrier: Carrier,
        types: &[super::ModuleType],
        counted: impl Fn(Id) -> bool,
    ) -> Option<Self> {
        match carrier {
            Carrier::RoofFace { part, face } => Self::of(building, (part, face), types, counted),
            Carrier::BalconyRailing {
                part,
                balcony,
                side,
            } => Self::railing(building, (part, balcony, side), types, counted),
        }
    }

    /// The wall lines of the parts standing on the face, each on the sheet.
    pub fn holes(&self) -> impl Iterator<Item = &[Flat]> {
        self.holes.iter().map(|(_, hole)| hole.as_slice())
    }

    /// The footprints of the roof items of a kind lying on the face, seen from above.
    pub fn footprints(&self) -> impl Iterator<Item = &[Flat]> {
        self.items.iter().map(|(_, footprint)| footprint.as_slice())
    }

    /// Why module `id` does not fit over `area`, naming it and what is in its way: its face
    /// where it is off it or crosses its setback, the dormer whose setback it crosses, the roof
    /// items or the modules it overlaps. None where it fits.
    pub fn refusal(&self, id: Id, area: Area) -> Option<Refusal> {
        self.judged(id, area, |_| true)
    }

    /// As [`Self::refusal`], against only the other modules `against` takes.
    pub fn judged(&self, id: Id, area: Area, against: impl Fn(Id) -> bool) -> Option<Refusal> {
        let refused = |code, ids: Vec<Id>| {
            Some(Refusal {
                code,
                ids: std::iter::once(id).chain(ids).collect(),
            })
        };
        let plan = corners(area).map(|at| self.sheet.plan(at));

        if self.off(area, &plan) {
            let code = if self.sheet.frame().is_some() {
                Code::OffFace
            } else {
                Code::OffRailing
            };

            return refused(code, vec![self.face]);
        }

        let margin = self.setback - TOLERANCE;

        if self
            .sheet
            .outline
            .iter()
            .any(|&side| distance(area, side) < margin)
        {
            return refused(Code::CrossedSetback, vec![self.face]);
        }

        let dormers = self.dormers(area, &plan);

        if !dormers.is_empty() {
            return refused(Code::CrossedSetback, dormers);
        }

        let items: Vec<Id> = self
            .items
            .iter()
            .filter(|(_, footprint)| roof::overlaps(&plan, footprint))
            .map(|(id, _)| *id)
            .collect();

        if !items.is_empty() {
            return refused(Code::OverlappingRoofItem, items);
        }

        let modules: Vec<Id> = self
            .modules
            .iter()
            .filter(|&&(other, theirs)| other != id && against(other) && overlap(area, theirs, GAP))
            .map(|(other, _)| *other)
            .collect();

        (!modules.is_empty())
            .then_some(modules)
            .and_then(|modules| refused(Code::OverlappingModule, modules))
    }
}

impl Bed {
    /// Whether `area`, seen from above as `plan`, lies off the face, or past a railing side's
    /// ends or over its top.
    fn off(&self, [[left, low], [right, high]]: Area, plan: &[Flat]) -> bool {
        match (self.sheet.frame(), self.sheet.upright_of()) {
            (Some(frame), _) => !frame.holds(plan),
            (None, Some(upright)) => {
                let [across, up] = upright.size;

                left < -TOLERANCE
                    || low < -TOLERANCE
                    || right > across + TOLERANCE
                    || high > up + TOLERANCE
            }
            (None, None) => true,
        }
    }

    /// Whether a new module fits over `area`, `gap` metres off every module on the face and
    /// `margin` metres off its roof items and the wall lines of the parts on it.
    pub fn clear(&self, area: Area, gap: f64, margin: f64) -> bool {
        let [[left, low], [right, high]] = area;
        let grown = [
            [left - margin, low - margin],
            [right + margin, high + margin],
        ];

        // No module has id 0: the new one is judged against them all.
        self.refusal(Id(0), area).is_none()
            && !self
                .modules
                .iter()
                .any(|&(_, other)| overlap(area, other, gap))
            && (margin <= 0.0 || self.covering(grown).is_empty())
    }

    /// The roof items whose footprint `area` overlaps and the parts whose wall line it reaches
    /// into: what lies on it, with no setback and no gap.
    pub fn covering(&self, area: Area) -> Vec<Id> {
        self.under(&corners(area).map(|at| self.sheet.plan(at)))
    }

    /// Whether a roof item or a part's wall line that `counted` takes lies on the face.
    pub fn holds_any(&self, counted: impl Fn(Id) -> bool) -> bool {
        self.items.iter().any(|&(id, _)| counted(id))
            || self.holes.iter().any(|(id, _)| counted(*id))
    }

    /// As [`Self::covering`], over a convex outline `plan` seen from above.
    pub fn under(&self, plan: &[Flat]) -> Vec<Id> {
        let items = self
            .items
            .iter()
            .filter(|(_, footprint)| roof::overlaps(plan, footprint));
        let holes = self.holes.iter().filter(|(_, hole)| {
            let seen: Vec<Flat> = hole.iter().map(|&at| self.sheet.plan(at)).collect();

            roof::overlaps(plan, &seen)
        });

        items
            .map(|(id, _)| *id)
            .chain(holes.map(|(id, _)| *id))
            .collect()
    }

    /// As [`Self::under`], and the parts whose wall line the convex outline `plan`, seen from
    /// above, comes nearer than the setback: a dormer's wall line is an edge of the face
    /// (ADR 35), so what lies on the face keeps its setback off it.
    pub fn crowding(&self, plan: &[Flat]) -> Vec<Id> {
        let on: Vec<Flat> = plan.iter().map(|&at| self.sheet.at(at)).collect();
        let margin = self.setback - TOLERANCE;
        let items = self
            .items
            .iter()
            .filter(|(_, footprint)| roof::overlaps(plan, footprint))
            .map(|(id, _)| *id);
        let holes = self.holes.iter().filter(|(_, hole)| {
            let sides = hole.iter().zip(hole.iter().cycle().skip(1));
            let seen: Vec<Flat> = hole.iter().map(|&at| self.sheet.plan(at)).collect();

            roof::overlaps(plan, &seen)
                || sides
                    .into_iter()
                    .any(|(&from, &to)| apart(&on, [from, to]) < margin)
        });

        items.chain(holes.map(|(id, _)| *id)).collect()
    }

    /// Why a convex outline `plan`, seen from above, comes nearer the face's edge than the
    /// setback, naming the face; none where it keeps off.
    pub fn edged(&self, plan: &[Flat]) -> Option<Refusal> {
        let on: Vec<Flat> = plan.iter().map(|&at| self.sheet.at(at)).collect();
        let margin = self.setback - TOLERANCE;

        self.sheet
            .outline
            .iter()
            .any(|&side| apart(&on, side) < margin)
            .then(|| Refusal {
                code: Code::CrossedSetback,
                ids: vec![self.face],
            })
    }

    /// Why a convex outline `plan`, seen from above, overlaps modules, naming them; none where
    /// it overlaps none.
    pub fn overlapping(&self, plan: &[Flat]) -> Option<Refusal> {
        let modules: Vec<Id> = self
            .modules
            .iter()
            .filter(|(_, area)| {
                let seen = corners(*area).map(|at| self.sheet.plan(at));

                roof::overlaps(plan, &seen)
            })
            .map(|(id, _)| *id)
            .collect();

        (!modules.is_empty()).then_some(Refusal {
            code: Code::OverlappingModule,
            ids: modules,
        })
    }

    /// The dormers whose wall line `area`, seen from above as `plan`, reaches into or comes
    /// nearer than the setback.
    fn dormers(&self, area: Area, plan: &[Flat]) -> Vec<Id> {
        let margin = self.setback - TOLERANCE;

        self.holes
            .iter()
            .filter(|(_, hole)| {
                let sides = hole.iter().zip(hole.iter().cycle().skip(1));
                let mut sides = sides.map(|(&from, &to)| [from, to]);
                let seen: Vec<Flat> = hole.iter().map(|&at| self.sheet.plan(at)).collect();

                roof::overlaps(plan, &seen) || sides.any(|side| distance(area, side) < margin)
            })
            .map(|(id, _)| *id)
            .collect()
    }
}

/// The corners of `area`, counter-clockwise from its lower left.
const fn corners([[left, low], [right, high]]: Area) -> [Flat; 4] {
    [[left, low], [right, low], [right, high], [left, high]]
}

/// Whether two areas, each grown by `apart` metres between them, share more than the
/// tolerance.
pub fn overlap([[left, low], [right, high]]: Area, [[l, b], [r, t]]: Area, apart: f64) -> bool {
    let reach = apart - TOLERANCE;

    left < r + reach && l < right + reach && low < t + reach && b < high + reach
}

/// How far the side `from`–`to` stays from `area`: none where it runs through it.
fn distance(area: Area, [from, to]: [Flat; 2]) -> f64 {
    if crosses(area, [from, to]) {
        return 0.0;
    }

    let [[left, low], [right, high]] = area;
    let corners = [[left, low], [right, low], [right, high], [left, high]];
    let to_area = |[x, y]: Flat| {
        let across = (left - x).max(x - right).max(0.0);
        let up = (low - y).max(y - high).max(0.0);

        across.hypot(up)
    };
    let to_side = |at: Flat| {
        let (x, y) = (to[0] - from[0], to[1] - from[1]);
        let long = x * x + y * y;
        let share = if long > 0.0 {
            (((at[0] - from[0]) * x + (at[1] - from[1]) * y) / long).clamp(0.0, 1.0)
        } else {
            0.0
        };

        (at[0] - from[0] - share * x).hypot(at[1] - from[1] - share * y)
    };

    corners
        .into_iter()
        .map(to_side)
        .chain([to_area(from), to_area(to)])
        .fold(f64::INFINITY, f64::min)
}

/// How far the side `from`–`to` stays from the convex `polygon`: none where it reaches into it.
fn apart(polygon: &[Flat], [from, to]: [Flat; 2]) -> f64 {
    let edges: Vec<[Flat; 2]> = polygon
        .iter()
        .zip(polygon.iter().cycle().skip(1))
        .map(|(&a, &b)| [a, b])
        .collect();
    let turns = edges.iter().map(|&[a, b]| cross(a, b, from));
    let (left, right) = turns.fold((true, true), |(left, right), turn| {
        (left && turn >= 0.0, right && turn <= 0.0)
    });

    if left
        || right
        || edges
            .iter()
            .any(|&edge| crate::flat::crosses(edge, [from, to]))
    {
        return 0.0;
    }

    let to_side = |at: Flat, [a, b]: [Flat; 2]| {
        let (x, y) = (b[0] - a[0], b[1] - a[1]);
        let long = x.mul_add(x, y * y);
        let share = if long > 0.0 {
            ((at[0] - a[0]).mul_add(x, (at[1] - a[1]) * y) / long).clamp(0.0, 1.0)
        } else {
            0.0
        };

        (at[0] - a[0] - share * x).hypot(at[1] - a[1] - share * y)
    };
    let ends = edges
        .iter()
        .flat_map(|&edge| [to_side(from, edge), to_side(to, edge)]);
    let corners = polygon.iter().map(|&at| to_side(at, [from, to]));

    ends.chain(corners).fold(f64::INFINITY, f64::min)
}

/// Whether the side `from`–`to` runs into `area`'s inside, clipped to it as Liang and Barsky
/// clip a line.
fn crosses([[left, low], [right, high]]: Area, [from, to]: [Flat; 2]) -> bool {
    let (x, y) = (to[0] - from[0], to[1] - from[1]);
    let (mut enter, mut leave) = (0.0_f64, 1.0_f64);
    let bounds = [
        (-x, from[0] - left),
        (x, right - from[0]),
        (-y, from[1] - low),
        (y, high - from[1]),
    ];

    for (step, room) in bounds {
        if step == 0.0 {
            if room <= TOLERANCE {
                return false;
            }
        } else {
            let at = room / step;

            if step < 0.0 {
                enter = enter.max(at);
            } else {
                leave = leave.min(at);
            }
        }
    }

    // Grazing a side is no crossing.
    let long = x.hypot(y);

    (leave - enter) * long > TOLERANCE
}

/// Refuses the first of the modules `ids` of `building` that does not fit where it lies, against
/// everything on its face; a module whose face is gone is off it.
///
/// # Errors
/// The first module's refusal, as [`Bed::refusal`] has it.
pub fn placed(building: &Building, types: &[super::ModuleType], ids: &[Id]) -> Result<(), Refusal> {
    for holding in super::held::of(building, types) {
        let named = holding.modules().filter(|module| ids.contains(&module.id));
        let bed = holding.bed(types, |_| true);

        for module in named {
            let (Some(bed), Some(size)) = (&bed, module.size()) else {
                return Err(Refusal {
                    code: Code::OffFace,
                    ids: std::iter::once(module.id)
                        .chain(holding.carrier())
                        .collect(),
                });
            };

            if let Some(refusal) = bed.refusal(module.id, area(module.at, size)) {
                return Err(refusal);
            }
        }
    }

    Ok(())
}
