//! A module as every reader takes it (ADR 34, 35): what holds it, what carries that, its type
//! and where it lies. Wiring, the plant, `pick`, `elements`, the flow lines, drawing and the save
//! checks read modules here alone, so a second carrier or a second kind that holds modules is
//! one arm of each `match` below.

use std::borrow::Cow;

use sunreye_catalogue::modules::Datasheet;

use super::fit::Bed;
use super::{Carrier, ModuleField, ModuleType, Orientation, Sheet};
use crate::Id;
use crate::flat::Flat;
use crate::ground::OnGround;
use crate::items::Lying;
use crate::items::pane::FIELD;
use crate::items::rack::{Rack, Rows, Stance};
use crate::roof::{Frame, Roofs};
use crate::scene::{Building, RoofKind, Scene};

/// What holds a module: a module field on its carrier, or a rack field on its roof face or on
/// the ground.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Holder {
    Field { id: Id, carrier: Carrier },
    Rack { id: Id, stands: Stands },
}

/// What a rack field stands on (ADR 35 *Racks*): a roof face, of a part, or the ground.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Stands {
    Face { part: Id, face: Id },
    Ground,
}

impl Holder {
    /// The id of the field that holds it.
    pub const fn id(self) -> Id {
        match self {
            Self::Field { id, .. } | Self::Rack { id, .. } => id,
        }
    }
}

/// Modules of one type held as one, and what holds them.
#[derive(Clone, Copy)]
pub struct Holding<'a> {
    pub holder: Holder,
    /// The building it belongs to; a rack field on the ground names itself, as what stands on
    /// the ground does.
    pub building: Id,
    pub module_type: Id,
    /// Its type's datasheet; none where the document lacks the type.
    pub datasheet: Option<&'a Datasheet>,
    /// The orientation a new module takes.
    pub orientation: Orientation,
    /// Its building; none for a rack field on the ground.
    of: Option<&'a Building>,
    source: Source<'a>,
}

/// What a holding's modules are read from.
#[derive(Clone, Copy)]
enum Source<'a> {
    Field(&'a ModuleField),
    /// A rack field and its centre on its face.
    Rack(&'a Rack, Flat),
}

/// One module, where it lies on its holding's sheet or rack, and its holding.
#[derive(Clone, Copy)]
pub struct Held<'a> {
    pub id: Id,
    /// Its lower left corner across and up its sheet; on a rack, its column's offset along its
    /// rows and its row's back from its front.
    pub at: Flat,
    pub orientation: Orientation,
    /// On a back-to-back rack's second row of a pair: it faces the other way, and `at` is its low
    /// edge.
    pub back: bool,
    pub holding: Holding<'a>,
}

/// Where a holding's modules lie, borrowed: a face's sheet or a rack's rows.
#[derive(Clone, Copy)]
pub enum Lay<'s> {
    Sheet(&'s Sheet),
    Rack(&'s Rows),
}

/// Where a holding's modules lie, and the frame of the roof face under them.
pub enum Laid {
    Sheet(Sheet),
    Rack(Rows, Frame),
}

impl Lay<'_> {
    /// Metres over where it lies that a module is read for the plant. A racked module is read
    /// where it is drawn (ADR 17), which is where it shades (ADR 35 *Racks*): a module read
    /// under its own face would shade itself. One lying on a sheet is read on the sheet, until
    /// the run reads it as drawn too (#994).
    pub const fn lift(self) -> f64 {
        match self {
            Self::Sheet(_) => 0.0,
            Self::Rack(_) => FIELD,
        }
    }
}

impl Laid {
    /// Where its modules lie.
    pub const fn lay(&self) -> Lay<'_> {
        match self {
            Self::Sheet(sheet) => Lay::Sheet(sheet),
            Self::Rack(rows, _) => Lay::Rack(rows),
        }
    }

    /// The frame of the roof face under its modules; none on a railing side.
    pub const fn frame(&self) -> Option<&Frame> {
        match self {
            Self::Sheet(sheet) => sheet.frame(),
            Self::Rack(_, frame) => Some(frame),
        }
    }
}

/// Every holding of `scene`: buildings in order, each's fields in order, then its rack fields,
/// then the rack fields on the ground.
pub fn holdings(scene: &Scene) -> impl Iterator<Item = Holding<'_>> {
    let types = &scene.module_types;
    let grounded = scene.ground.iter().filter_map(move |on| {
        let OnGround::RackField { id, centre, rack } = on else {
            return None;
        };

        Some(Holding {
            holder: Holder::Rack {
                id: *id,
                stands: Stands::Ground,
            },
            building: *id,
            module_type: rack.module_type,
            datasheet: super::datasheet(types, rack.module_type),
            orientation: rack.orientation,
            of: None,
            source: Source::Rack(rack, *centre),
        })
    });

    scene
        .buildings
        .iter()
        .flat_map(move |building| of(building, types))
        .chain(grounded)
}

/// The holdings of `building`, in order, their types among `types`.
pub fn of<'a>(
    building: &'a Building,
    types: &'a [ModuleType],
) -> impl Iterator<Item = Holding<'a>> {
    let fields = building.fields.iter().map(move |field| Holding {
        holder: Holder::Field {
            id: field.id,
            carrier: field.carrier,
        },
        building: building.id,
        module_type: field.module_type,
        datasheet: super::datasheet(types, field.module_type),
        orientation: field.orientation,
        of: Some(building),
        source: Source::Field(field),
    });
    let racks = building.items.iter().filter_map(move |item| {
        let lying = Lying::of(item)?;
        let Cow::Borrowed(RoofKind::Rack(rack)) = lying.object else {
            return None;
        };

        Some(Holding {
            holder: Holder::Rack {
                id: lying.id,
                stands: Stands::Face {
                    part: lying.part,
                    face: lying.face,
                },
            },
            building: building.id,
            module_type: rack.module_type,
            datasheet: super::datasheet(types, rack.module_type),
            orientation: rack.orientation,
            of: Some(building),
            source: Source::Rack(rack, lying.centre),
        })
    });

    fields.chain(racks)
}

/// Every module of `scene`, in the order of its holdings.
pub fn every(scene: &Scene) -> impl Iterator<Item = Held<'_>> {
    holdings(scene).flat_map(Holding::modules)
}

/// The module `id` of `scene`; none where `id` names no module.
pub fn find(scene: &Scene, id: Id) -> Option<Held<'_>> {
    every(scene).find(|module| module.id == id)
}

/// Refuses the modules of a rack field among `ids` in `scene`, naming them: a racked module is
/// never moved, turned or deleted alone (ADR 35 *Racks*).
///
/// # Errors
/// `wrong_kind`, naming the racked modules among `ids`.
pub fn alone(scene: &Scene, ids: &[Id]) -> Result<(), crate::Refusal> {
    let racked: Vec<Id> = ids
        .iter()
        .copied()
        .filter(|&id| {
            holdings(scene).any(|holding| match holding.holder {
                Holder::Rack { id: rack, .. } => rack != id && holding.holds(id),
                Holder::Field { .. } => false,
            })
        })
        .collect();

    if racked.is_empty() {
        Ok(())
    } else {
        Err(crate::Refusal {
            code: crate::Code::WrongKind,
            ids: racked,
        })
    }
}

impl<'a> Holding<'a> {
    /// The part of its building that carries it; none for a rack field on the ground.
    pub const fn part(&self) -> Option<Id> {
        match self.holder {
            Holder::Field {
                carrier: Carrier::RoofFace { part, .. } | Carrier::BalconyRailing { part, .. },
                ..
            }
            | Holder::Rack {
                stands: Stands::Face { part, .. },
                ..
            } => Some(part),
            Holder::Rack {
                stands: Stands::Ground,
                ..
            } => None,
        }
    }

    /// The element that carries it, as a refusal names it: its roof face, or its balcony; none
    /// for a rack field on the ground.
    pub const fn carrier(&self) -> Option<Id> {
        match self.holder {
            Holder::Field {
                carrier: Carrier::RoofFace { face, .. },
                ..
            }
            | Holder::Rack {
                stands: Stands::Face { face, .. },
                ..
            } => Some(face),
            Holder::Field {
                carrier: Carrier::BalconyRailing { balcony, .. },
                ..
            } => Some(balcony),
            Holder::Rack {
                stands: Stands::Ground,
                ..
            } => None,
        }
    }

    /// The ids its carrier names: a railing's three sides name one balcony; none on the ground.
    pub fn carried_by(&self) -> Vec<Id> {
        self.part().into_iter().chain(self.carrier()).collect()
    }

    /// Whether it is a module field on `carrier`.
    pub fn lies_on(&self, carrier: Carrier) -> bool {
        match self.holder {
            Holder::Field { carrier: own, .. } => own == carrier,
            Holder::Rack { .. } => false,
        }
    }

    /// Its modules, in order: a rack's row by row, as it stores them.
    pub fn modules(self) -> impl Iterator<Item = Held<'a>> {
        let (field, rack) = match self.source {
            Source::Field(field) => (Some(field), None),
            Source::Rack(rack, _) => (None, Some(rack)),
        };
        let laid = field.into_iter().flat_map(|field| &field.modules);
        let laid = laid.map(move |module| Held {
            id: module.id,
            at: module.at,
            orientation: module.orientation,
            back: false,
            holding: self,
        });
        let racked = rack.into_iter().flat_map(move |rack| {
            let places = rack.modules.iter().enumerate().flat_map(|(row, ids)| {
                ids.iter()
                    .enumerate()
                    .filter_map(move |(column, &id)| Some((id?, [row, column])))
            });

            let stance = self.datasheet.map_or_else(Stance::default, |datasheet| {
                Stance::of(datasheet, rack.orientation, rack.tilt)
            });

            places.map(move |(id, place)| {
                let (at, back) = rack.place(stance, place);

                Held {
                    id,
                    at,
                    orientation: rack.orientation,
                    back,
                    holding: self,
                }
            })
        });

        laid.chain(racked)
    }

    /// Whether `id` is its own or one of its modules'.
    pub fn holds(&self, id: Id) -> bool {
        match self.source {
            Source::Field(field) => field.ids().any(|own| own == id),
            Source::Rack(rack, _) => {
                self.holder.id() == id
                    || rack
                        .modules
                        .iter()
                        .flatten()
                        .flatten()
                        .any(|&own| own == id)
            }
        }
    }

    /// Where its modules lie, its carrier's roof read from `roofs`: a roof face's or a railing
    /// side's sheet, or a rack's rows. None where its carrier is gone or a roof face stands
    /// upright, or a rack's module type is gone.
    pub fn laid(&self, roofs: &mut Roofs) -> Option<Laid> {
        if let (
            Source::Rack(rack, centre),
            Holder::Rack {
                stands: Stands::Ground,
                ..
            },
        ) = (self.source, self.holder)
        {
            let frame = Frame::ground();

            self.datasheet?;

            return Some(Laid::Rack(rack.rows(&frame, centre), frame));
        }

        let (part, face) = (self.part()?, self.carrier()?);
        let building = self.of?;
        let own = building.parts.iter().find(|own| own.id == part)?;
        let roof = roofs.of(building, own);

        match (self.source, self.holder) {
            (
                Source::Field(_),
                Holder::Field {
                    carrier:
                        Carrier::BalconyRailing {
                            part,
                            balcony,
                            side,
                        },
                    ..
                },
            ) => super::railing::sheet(building, roof, (part, balcony, side)).map(Laid::Sheet),
            (Source::Field(_), _) => Sheet::on(own, roof, face).map(Laid::Sheet),
            (Source::Rack(rack, centre), _) => {
                let frame = Frame::on(own, roof, face)?;
                self.datasheet?;

                Some(Laid::Rack(rack.rows(&frame, centre), frame))
            }
        }
    }

    /// The faces its modules shade with (ADR 35 *Racks*), each under its module's id: an
    /// allow-list by what holds them. A rack's modules shade as the tilted faces they are drawn
    /// as; modules lying on a roof face or hanging on a railing cast no shade of their own.
    pub fn shading(&self, roofs: &mut Roofs) -> Vec<(Id, Vec<[f64; 3]>)> {
        match self.holder {
            Holder::Field { .. } => Vec::new(),
            Holder::Rack { .. } => {
                let Some(laid) = self.laid(roofs) else {
                    return Vec::new();
                };
                let lay = laid.lay();
                let faces = self.modules().filter_map(|module| {
                    Some((module.id, module.outline(lay, lay.lift())?.to_vec()))
                });

                faces.collect()
            }
        }
    }

    /// What a module field's modules must fit on, with the modules there that `counted` takes,
    /// as [`Bed::of`] has it; none where its carrier is gone or stands upright, and for a rack
    /// field, whose modules stand by its rule.
    pub fn bed(&self, types: &[ModuleType], counted: impl Fn(Id) -> bool) -> Option<Bed> {
        match self.holder {
            Holder::Field { carrier, .. } => Bed::on(self.of?, carrier, types, counted),
            Holder::Rack { .. } => None,
        }
    }
}

impl Held<'_> {
    /// Metres it reaches across and up its sheet, or along its row and up its slope; none where
    /// its type is gone.
    pub fn size(&self) -> Option<Flat> {
        Some(super::laid(self.holding.datasheet?, self.orientation))
    }

    /// Its tilt and azimuth in degrees (ADR 17), where `lay`, its holding's, has it.
    pub fn plane(&self, lay: Lay<'_>) -> (f64, f64) {
        match lay {
            Lay::Sheet(sheet) => sheet.plane(),
            Lay::Rack(rows) => rows.plane(self.back),
        }
    }

    /// Its lower left corner seen from its face where `lay` has it, `lift` metres above: x, y,
    /// z. A back row's is its rack's right end.
    pub fn corner(&self, lay: Lay<'_>, lift: f64) -> [f64; 3] {
        match lay {
            Lay::Sheet(sheet) => sheet.point(self.at, lift),
            Lay::Rack(rows) => {
                let across = self.size().map_or(0.0, |[across, _]| across);
                let right = if rows.mirrored(self.back) {
                    across
                } else {
                    0.0
                };

                rows.point([self.at[0] + right, self.at[1]], 0.0, lift, self.back)
            }
        }
    }

    /// Its middle where `lay` has it, `lift` metres above; none where its type is gone.
    pub fn middle(&self, lay: Lay<'_>, lift: f64) -> Option<[f64; 3]> {
        let [across, up] = self.size()?;

        Some(match lay {
            Lay::Sheet(sheet) => {
                sheet.point([self.at[0] + across / 2.0, self.at[1] + up / 2.0], lift)
            }
            Lay::Rack(rows) => rows.point(
                [self.at[0] + across / 2.0, self.at[1]],
                up / 2.0,
                lift,
                self.back,
            ),
        })
    }

    /// Its four corners where `lay` has it, `lift` metres above: from its lower left,
    /// counter-clockwise seen from its front. None where its type is gone.
    pub fn outline(&self, lay: Lay<'_>, lift: f64) -> Option<[[f64; 3]; 4]> {
        let corner = self.corner(lay, lift);
        let [across, up] = self.sides(lay)?;
        let by = |[x, y, z]: [f64; 3], [dx, dy, dz]: [f64; 3]| [x + dx, y + dy, z + dz];

        Some([
            corner,
            by(corner, across),
            by(by(corner, across), up),
            by(corner, up),
        ])
    }

    /// Its sides where `lay` has it, from its lower left corner, across and up: x, y, z each.
    pub fn sides(&self, lay: Lay<'_>) -> Option<[[f64; 3]; 2]> {
        let size = self.size()?;

        Some(match lay {
            Lay::Sheet(sheet) => {
                let [across, up] = sheet.axes();

                [across.map(|at| at * size[0]), up.map(|at| at * size[1])]
            }
            Lay::Rack(rows) => rows.sides(size, self.back),
        })
    }
}
