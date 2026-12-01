//! A module as every reader takes it (ADR 34, 35): what holds it, what carries that, its type
//! and where it lies. Wiring, the plant, `pick`, `elements`, the flow lines, drawing and the save
//! checks read modules here alone, so a second carrier or a second kind that holds modules is
//! one arm of each `match` below.

use sunreye_catalogue::modules::Datasheet;

use super::fit::Bed;
use super::{Carrier, ModuleField, ModuleType, Orientation, Sheet};
use crate::Id;
use crate::flat::Flat;
use crate::roof::Roofs;
use crate::scene::{Building, Scene};

/// What holds a module: a module field on its carrier.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Holder {
    Field { id: Id, carrier: Carrier },
}

impl Holder {
    /// The id of the field that holds it.
    pub const fn id(self) -> Id {
        match self {
            Self::Field { id, .. } => id,
        }
    }
}

/// Modules of one type held as one, and what holds them.
#[derive(Clone, Copy)]
pub struct Holding<'a> {
    pub holder: Holder,
    /// The building it belongs to.
    pub building: Id,
    pub module_type: Id,
    /// Its type's datasheet; none where the document lacks the type.
    pub datasheet: Option<&'a Datasheet>,
    /// The orientation a new module takes.
    pub orientation: Orientation,
    of: &'a Building,
    field: &'a ModuleField,
}

/// One module, where it lies on its holding's sheet, and its holding.
#[derive(Clone, Copy)]
pub struct Held<'a> {
    pub id: Id,
    /// Its lower left corner across and up its sheet.
    pub at: Flat,
    pub orientation: Orientation,
    pub holding: Holding<'a>,
}

/// Every holding of `scene`: buildings in order, each's fields in order.
pub fn holdings(scene: &Scene) -> impl Iterator<Item = Holding<'_>> {
    let types = &scene.module_types;

    scene
        .buildings
        .iter()
        .flat_map(move |building| of(building, types))
}

/// The holdings of `building`, in order, their types among `types`.
pub fn of<'a>(
    building: &'a Building,
    types: &'a [ModuleType],
) -> impl Iterator<Item = Holding<'a>> {
    building.fields.iter().map(move |field| Holding {
        holder: Holder::Field {
            id: field.id,
            carrier: field.carrier,
        },
        building: building.id,
        module_type: field.module_type,
        datasheet: super::datasheet(types, field.module_type),
        orientation: field.orientation,
        of: building,
        field,
    })
}

/// Every module of `scene`, in the order of its holdings.
pub fn every(scene: &Scene) -> impl Iterator<Item = Held<'_>> {
    holdings(scene).flat_map(Holding::modules)
}

/// The module `id` of `scene`; none where `id` names no module.
pub fn find(scene: &Scene, id: Id) -> Option<Held<'_>> {
    every(scene).find(|module| module.id == id)
}

impl<'a> Holding<'a> {
    /// The part of its building that carries it.
    pub const fn part(&self) -> Id {
        match self.holder {
            Holder::Field {
                carrier: Carrier::RoofFace { part, .. } | Carrier::BalconyRailing { part, .. },
                ..
            } => part,
        }
    }

    /// The element that carries it, as a refusal names it: its roof face, or its balcony.
    pub const fn carrier(&self) -> Id {
        match self.holder {
            Holder::Field {
                carrier: Carrier::RoofFace { face, .. },
                ..
            } => face,
            Holder::Field {
                carrier: Carrier::BalconyRailing { balcony, .. },
                ..
            } => balcony,
        }
    }

    /// The ids its carrier names: a railing's three sides name one balcony.
    pub const fn carried_by(&self) -> [Id; 2] {
        [self.part(), self.carrier()]
    }

    /// Whether `carrier` is what carries it.
    pub fn lies_on(&self, carrier: Carrier) -> bool {
        match self.holder {
            Holder::Field { carrier: own, .. } => own == carrier,
        }
    }

    /// Its modules, in order.
    pub fn modules(self) -> impl Iterator<Item = Held<'a>> {
        self.field.modules.iter().map(move |module| Held {
            id: module.id,
            at: module.at,
            orientation: module.orientation,
            holding: self,
        })
    }

    /// Whether `id` is its own or one of its modules'.
    pub fn holds(&self, id: Id) -> bool {
        self.field.ids().any(|own| own == id)
    }

    /// The sheet its modules lie on, its carrier's roof read from `roofs`; none where its
    /// carrier is gone or stands upright.
    pub fn sheet(&self, roofs: &mut Roofs) -> Option<Sheet> {
        match self.holder {
            Holder::Field {
                carrier: Carrier::RoofFace { part, face },
                ..
            } => {
                let part = self.of.parts.iter().find(|own| own.id == part)?;

                Sheet::on(part, roofs.of(self.of, part), face)
            }
            Holder::Field {
                carrier:
                    Carrier::BalconyRailing {
                        part,
                        balcony,
                        side,
                    },
                ..
            } => {
                let own = self.of.parts.iter().find(|own| own.id == part)?;

                super::railing::sheet(self.of, roofs.of(self.of, own), (part, balcony, side))
            }
        }
    }

    /// What its modules must fit on, with the modules there that `counted` takes, as
    /// [`Bed::of`] has it; none where its carrier is gone or stands upright.
    pub fn bed(&self, types: &[ModuleType], counted: impl Fn(Id) -> bool) -> Option<Bed> {
        match self.holder {
            Holder::Field { carrier, .. } => Bed::on(self.of, carrier, types, counted),
        }
    }
}

impl Held<'_> {
    /// Metres it reaches across and up its sheet; none where its type is gone.
    pub fn size(&self) -> Option<Flat> {
        Some(super::laid(self.holding.datasheet?, self.orientation))
    }

    /// Its tilt and azimuth in degrees (ADR 17), on `sheet`, its holding's.
    #[expect(
        clippy::unused_self,
        reason = "a module's plane is read here alone, whatever holds it (ADR 35)"
    )]
    pub fn plane(&self, sheet: &Sheet) -> (f64, f64) {
        sheet.plane()
    }

    /// Its lower left corner on `sheet`, `lift` metres above it: x, y, z.
    pub fn corner(&self, sheet: &Sheet, lift: f64) -> [f64; 3] {
        sheet.point(self.at, lift)
    }

    /// Its middle on `sheet`, `lift` metres above it; none where its type is gone.
    pub fn middle(&self, sheet: &Sheet, lift: f64) -> Option<[f64; 3]> {
        let [across, up] = self.size()?;

        Some(sheet.point([self.at[0] + across / 2.0, self.at[1] + up / 2.0], lift))
    }

    /// Its sides on `sheet` from its lower left corner, across and up: x, y, z each.
    pub fn sides(&self, sheet: &Sheet) -> Option<[[f64; 3]; 2]> {
        let size = self.size()?;
        let [across, up] = sheet.axes();

        Some([across.map(|at| at * size[0]), up.map(|at| at * size[1])])
    }
}
