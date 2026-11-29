use serde::Deserialize;
use serde_json::Value;

use crate::draft::Draft;
use crate::items::Light;
use crate::scene::{self, Building, Covering, FaceNote, Item, Part, Scene, WallKind};
use crate::{Code, Id, Refusal};

/// Sets what no handle sizes (ADR 31): one property of every element named, or clears it where
/// no value is sent. A property an element's kind has not is refused.
#[derive(Clone, Debug, Deserialize)]
#[serde(try_from = "Sent")]
pub struct Set {
    pub ids: Vec<Id>,
    pub property: Property,
}

/// A property and its value; `None` clears it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Property {
    /// A building's.
    Name(Option<String>),
    /// A part's, `#rrggbb`.
    RoofColour(Option<String>),
    /// A part's, `#rrggbb`.
    WallColour(Option<String>),
    /// A part's mark: no walls, a post at each free corner. Cleared, it has walls again.
    Open(bool),
    /// A roof face's.
    Covering(Option<Covering>),
    /// A roof face's: its pitch measured, not estimated.
    PitchConfirmed(bool),
    /// A glass opening's night light. Cleared, it is auto.
    Light(Option<Light>),
}

/// What an id names, as far as `set` tells kinds apart.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Target {
    Building,
    Part,
    Face,
    /// An opening with glass.
    Glazed,
    Other,
}

/// `set` as the host sends it: the value is read by the property it is of.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Sent {
    ids: Vec<Id>,
    property: Named,
    #[serde(default)]
    value: Option<Value>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum Named {
    Name,
    RoofColour,
    WallColour,
    Open,
    Covering,
    PitchConfirmed,
    Light,
}

impl TryFrom<Sent> for Set {
    type Error = serde_json::Error;

    fn try_from(
        Sent {
            ids,
            property,
            value,
        }: Sent,
    ) -> Result<Self, Self::Error> {
        let value = value.unwrap_or(Value::Null);
        let property = match property {
            Named::Name => Property::Name(serde_json::from_value(value)?),
            Named::RoofColour => Property::RoofColour(serde_json::from_value(value)?),
            Named::WallColour => Property::WallColour(serde_json::from_value(value)?),
            Named::Open => Property::Open(flag(value)?),
            Named::Covering => Property::Covering(serde_json::from_value(value)?),
            Named::PitchConfirmed => Property::PitchConfirmed(flag(value)?),
            Named::Light => Property::Light(serde_json::from_value(value)?),
        };

        Ok(Self { ids, property })
    }
}

/// A mark's value: none is false.
fn flag(value: Value) -> Result<bool, serde_json::Error> {
    Ok(serde_json::from_value::<Option<bool>>(value)?.unwrap_or(false))
}

impl Property {
    /// Whether an element of `target` has it.
    fn of(&self, target: Target) -> bool {
        match self {
            Self::Name(_) => target == Target::Building,
            Self::RoofColour(_) | Self::WallColour(_) | Self::Open(_) => target == Target::Part,
            Self::Covering(_) | Self::PitchConfirmed(_) => target == Target::Face,
            Self::Light(_) => target == Target::Glazed,
        }
    }

    /// Why its value is refused, where it is.
    fn refused(&self) -> Option<Code> {
        match self {
            Self::Name(Some(name)) if !scene::named(name) => Some(Code::InvalidName),
            Self::RoofColour(Some(colour)) | Self::WallColour(Some(colour))
                if !scene::coloured(colour) =>
            {
                Some(Code::InvalidColour)
            }
            Self::Name(_)
            | Self::RoofColour(_)
            | Self::WallColour(_)
            | Self::Open(_)
            | Self::Covering(_)
            | Self::PitchConfirmed(_)
            | Self::Light(_) => None,
        }
    }
}

impl Set {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let targets: Vec<(Id, Option<Target>)> = self
            .ids
            .iter()
            .map(|&id| (id, target(draft.scene, id)))
            .collect();
        let offending = |keep: &dyn Fn(Option<Target>) -> bool| -> Vec<Id> {
            let kept = targets.iter().filter(|(_, target)| keep(*target));

            kept.map(|(id, _)| *id).collect()
        };

        refuse(Code::UnknownId, offending(&|target| target.is_none()))?;
        refuse(
            Code::WrongKind,
            offending(&|target| target.is_some_and(|target| !self.property.of(target))),
        )?;

        if let Some(code) = self.property.refused() {
            refuse(code, self.ids.clone())?;
        }

        for building in &mut draft.scene.buildings {
            self.building(building);
        }

        Ok(())
    }

    /// Sets the property on `building` and what of it is named.
    fn building(&self, building: &mut Building) {
        if let Property::Name(name) = &self.property
            && self.ids.contains(&building.id)
        {
            building.name.clone_from(name);
        }

        if let Property::Light(light) = self.property {
            for item in &mut building.items {
                self.item(item, light.unwrap_or_default());
            }
        }

        for part in &mut building.parts {
            if self.ids.contains(&part.id) {
                self.part(part);
            }

            let faces = part.faces.iter().map(|face| face.id);
            let faces = faces.chain(part.fixed_faces.iter().map(|face| face.id));
            let named: Vec<Id> = faces.filter(|face| self.ids.contains(face)).collect();

            for face in named {
                self.face(part, face);
            }
        }
    }

    /// Sets `light` on `item` where it is named.
    fn item(&self, item: &mut Item, light: Light) {
        if let Item::Wall {
            id,
            object: Some(WallKind::Opening(opening)),
            ..
        } = item
            && self.ids.contains(id)
        {
            opening.light = light;
        }
    }

    fn part(&self, part: &mut Part) {
        match &self.property {
            Property::RoofColour(colour) => part.roof_colour.clone_from(colour),
            Property::WallColour(colour) => part.wall_colour.clone_from(colour),
            Property::Open(open) => part.open = *open,
            Property::Name(_)
            | Property::Covering(_)
            | Property::PitchConfirmed(_)
            | Property::Light(_) => {}
        }
    }

    /// Notes the property of `part`'s roof face `face`; a note that says nothing goes.
    fn face(&self, part: &mut Part, face: Id) {
        let mut note = part.note(face).cloned().unwrap_or(FaceNote {
            face,
            covering: None,
            pitch_confirmed: false,
        });

        match &self.property {
            Property::Covering(covering) => note.covering = *covering,
            Property::PitchConfirmed(confirmed) => note.pitch_confirmed = *confirmed,
            Property::Name(_)
            | Property::RoofColour(_)
            | Property::WallColour(_)
            | Property::Open(_)
            | Property::Light(_) => {}
        }

        part.face_notes.retain(|kept| kept.face != face);

        if note.covering.is_some() || note.pitch_confirmed {
            part.face_notes.push(note);
            part.face_notes.sort_by_key(|note| note.face);
        }
    }
}

/// What `id` names in `scene`; none where nothing.
fn target(scene: &Scene, id: Id) -> Option<Target> {
    for building in &scene.buildings {
        if building.id == id {
            return Some(Target::Building);
        }

        if building.parts.iter().any(|part| part.id == id) {
            return Some(Target::Part);
        }

        if building.parts.iter().any(|part| part.roofed(id)) {
            return Some(Target::Face);
        }

        if building.items.iter().any(|item| glazed(item, id)) {
            return Some(Target::Glazed);
        }

        if building.ids().any(|held| held == id) {
            return Some(Target::Other);
        }
    }

    None
}

/// Whether `item` is the opening `id`, with glass.
fn glazed(item: &Item, id: Id) -> bool {
    matches!(item, Item::Wall { id: held, object: Some(WallKind::Opening(opening)), .. }
        if *held == id && opening.kind.glazed())
}

fn refuse(code: Code, ids: Vec<Id>) -> Result<(), Refusal> {
    if ids.is_empty() {
        Ok(())
    } else {
        Err(Refusal { code, ids })
    }
}
