use serde::Deserialize;
use serde_json::Value;

use crate::draft::Draft;
use crate::scene::{self, Building, Part, Scene};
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
}

/// What an id names, as far as `set` tells kinds apart.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Target {
    Building,
    Part,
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
            Named::Open => {
                Property::Open(serde_json::from_value::<Option<bool>>(value)?.unwrap_or(false))
            }
        };

        Ok(Self { ids, property })
    }
}

impl Property {
    /// Whether an element of `target` has it.
    fn of(&self, target: Target) -> bool {
        match self {
            Self::Name(_) => target == Target::Building,
            Self::RoofColour(_) | Self::WallColour(_) | Self::Open(_) => target == Target::Part,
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
            Self::Name(_) | Self::RoofColour(_) | Self::WallColour(_) | Self::Open(_) => None,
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

        for part in &mut building.parts {
            if self.ids.contains(&part.id) {
                self.part(part);
            }
        }
    }

    fn part(&self, part: &mut Part) {
        match &self.property {
            Property::RoofColour(colour) => part.roof_colour.clone_from(colour),
            Property::WallColour(colour) => part.wall_colour.clone_from(colour),
            Property::Open(open) => part.open = *open,
            Property::Name(_) => {}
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

        if building.ids().any(|held| held == id) {
            return Some(Target::Other);
        }
    }

    None
}

fn refuse(code: Code, ids: Vec<Id>) -> Result<(), Refusal> {
    if ids.is_empty() {
        Ok(())
    } else {
        Err(Refusal { code, ids })
    }
}
