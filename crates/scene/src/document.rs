//! The file format (ADR 30): one JSON document of a version, the id counter, the document's key
//! (ADR 34) and the scene.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use crate::devices::{Datasheet, Kind};
use crate::ground::{self, OnGround};
use crate::items::{self, Rack, lying};
use crate::modules::{ModuleType, held, racked};
use crate::scene::{self, Building, Face, Item, Part, Recipe, Scene, Standing, WallKind};
use crate::strings;
use crate::{Code, Id, Refusal};
use crate::{modules, roof};

const VERSION: u64 = 1;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Document {
    version: u64,
    next_id: u64,
    /// Random, given by the host when the document is first made; none in one made before.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    key: Option<String>,
    scene: Scene,
}

/// The most characters a key has.
const KEY: usize = 64;

/// Whether `key` may be a document's: not blank, at most 64 characters.
pub fn keyed(key: &str) -> bool {
    !key.trim().is_empty() && key.chars().count() <= KEY
}

pub fn save(scene: &Scene, next_id: u64, key: Option<&str>) -> String {
    let mut scene = scene.clone();

    // The grid object the engine stood is stored nowhere (#983).
    scene
        .ground
        .retain(|on| !matches!(on, OnGround::Equipment(grid) if grid.unmoved));

    let document = Document {
        version: VERSION,
        next_id,
        key: key.map(str::to_owned),
        scene,
    };

    // Cannot fail: the document has no map and no fallible `Serialize`.
    serde_json::to_string(&document).unwrap_or_default()
}

/// The scene, id counter and key of a document, or why it is not read. Nothing is half-read.
pub fn load(text: &str) -> Result<(Scene, u64, Option<String>), Refusal> {
    /// Read first and alone: a newer format's fields are not this one's to judge.
    #[derive(Deserialize)]
    struct Versioned {
        version: u64,
    }

    let malformed = |_| Refusal::of(Code::MalformedDocument);

    if serde_json::from_str::<Versioned>(text)
        .map_err(malformed)?
        .version
        != VERSION
    {
        return Err(Refusal::of(Code::UnknownFormatVersion));
    }

    let document: Document = serde_json::from_str(text).map_err(|error| {
        // serde names an unknown field only in its message.
        let unknown = error.to_string().starts_with("unknown field");

        Refusal::of(if unknown {
            Code::UnknownField
        } else {
            Code::MalformedDocument
        })
    })?;

    sound(&document)?;

    Ok((document.scene, document.next_id, document.key))
}

/// Refuses a document that does not hold together.
fn sound(document: &Document) -> Result<(), Refusal> {
    refuse(Code::DuplicateId, twice(&document.scene.ids()))?;
    refuse(Code::DuplicateId, ground::taken(&document.scene))?;
    refuse(
        Code::IdBeyondCounter,
        document
            .scene
            .ids()
            .into_iter()
            .filter(|id| id.0 >= document.next_id),
    )?;
    refuse(
        Code::UnknownId,
        document.scene.buildings.iter().flat_map(dangling),
    )?;

    let parts = || {
        let buildings = document.scene.buildings.iter();

        buildings.flat_map(|building| &building.parts)
    };
    faced(document)?;
    refuse(
        Code::MalformedDocument,
        document.scene.buildings.iter().flat_map(unfounded),
    )?;
    recipes(document)?;

    refuse(
        Code::MalformedDocument,
        parts()
            .flat_map(|part| &part.fixed_faces)
            .filter(|face| face.polygon.len() < 3)
            .map(|face| face.id),
    )?;
    refuse(
        Code::NegativeOverhang,
        document.scene.buildings.iter().flat_map(|building| {
            let sides = building.parts.iter().flat_map(|part| &part.wall_line);

            sides
                .filter(|side| side.overhang < 0.0)
                .map(|side| side.edge)
        }),
    )?;

    set(document)?;
    placed(document)?;
    racked(document)?;
    fielded(document)?;
    strung(document)?;
    devised(document)?;
    circuited(document)?;
    grounded(document)
}

/// Refuses a ready roof's arguments that no placing keeps: a pitch is the operation's alone, and
/// what is kept is the top it makes.
fn recipes(document: &Document) -> Result<(), Refusal> {
    refuse(
        Code::MalformedDocument,
        document
            .scene
            .buildings
            .iter()
            .filter_map(|building| match &building.recipe {
                Some(Recipe::ReadyRoof(roof)) if !roof.kept() => Some(building.id),
                Some(Recipe::ReadyRoof(_) | Recipe::LHouse(_)) | None => None,
            }),
    )
}

/// Refuses a blank key, a device type a datasheet would not print, and a string `set` could not
/// have made: one of a type the document does not carry, wiring a module it lacks or one another
/// string wires, or with both placed modules and a typed count or plane.
fn strung(document: &Document) -> Result<(), Refusal> {
    let scene = &document.scene;
    let strings = || scene.strings.iter();

    if document.key.as_deref().is_some_and(|key| !keyed(key)) {
        return Err(Refusal::of(Code::InvalidKey));
    }

    if !strings::physical(scene) {
        return Err(Refusal::of(Code::InvalidNumber));
    }

    let modules: Vec<Id> = held::every(scene).map(|module| module.id).collect();
    let wired: Vec<Id> = strings()
        .flat_map(|string| string.modules.clone())
        .collect();

    refuse(
        Code::InvalidName,
        strings()
            .filter(|string| !scene::named(&string.name))
            .map(|string| string.id),
    )?;
    refuse(
        Code::InvalidNumber,
        strings()
            .filter(|string| !string.sound())
            .map(|string| string.id),
    )?;
    refuse(
        Code::UnknownId,
        strings()
            .filter_map(|string| string.module_type)
            .filter(|&id| modules::datasheet(&scene.module_types, id).is_none())
            .chain(wired.iter().copied().filter(|id| !modules.contains(id))),
    )?;
    refuse(Code::DuplicateId, twice(&wired))?;
    refuse(
        Code::MalformedDocument,
        strings()
            .filter(|string| string.wired() && string.typed())
            .map(|string| string.id),
    )
}

/// Refuses what `attach` could not have made (ADR 34), kind by kind: a type a datasheet would
/// not print, a device of a type the document lacks or serving a module it lacks, a module under
/// two devices, and a device serving another number of modules than its type or modules its kind
/// cannot serve where they are wired.
fn devised(document: &Document) -> Result<(), Refusal> {
    let scene = &document.scene;
    let modules: Vec<Id> = held::every(scene).map(|module| module.id).collect();

    for (at, kind) in Kind::ALL.into_iter().enumerate() {
        let devices = || kind.devices(scene).iter();
        let served: Vec<Id> = devices()
            .flat_map(|device| device.modules.clone())
            .collect();
        // Each kind's modules are held against its own and those of the kinds before it.
        let held: Vec<Id> = Kind::ALL
            .iter()
            .take(at + 1)
            .flat_map(|before| before.devices(scene))
            .flat_map(|device| device.modules.clone())
            .collect();

        refuse(
            Code::InvalidNumber,
            kind.types(scene)
                .into_iter()
                .filter(|(_, datasheet)| datasheet.unphysical().is_some())
                .map(|(id, _)| id),
        )?;
        refuse(
            Code::UnknownId,
            devices()
                .map(|device| device.r#type)
                .filter(|&id| kind.datasheet(scene, id).is_none())
                .chain(served.iter().copied().filter(|id| !modules.contains(id))),
        )?;
        refuse(Code::DuplicateId, twice(&held))?;
        refuse(
            Code::MalformedDocument,
            devices()
                .filter(|device| {
                    let wanted = kind.datasheet(scene, device.r#type).map(Datasheet::served);

                    wanted != Some(device.modules.len())
                        || !kind.misplaced(scene, &device.modules).is_empty()
                })
                .map(|device| device.id),
        )?;
    }

    Ok(())
}

/// Refuses what `wire` could not have made of an AC circuit (ADR 34): a blank name, a
/// micro-inverter the document lacks, and one on two circuits or twice on one.
fn circuited(document: &Document) -> Result<(), Refusal> {
    let scene = &document.scene;
    let circuits = || scene.ac_circuits.iter();
    let wired: Vec<Id> = circuits()
        .flat_map(|circuit| circuit.micro_inverters.clone())
        .collect();

    refuse(
        Code::InvalidName,
        circuits()
            .filter(|circuit| !scene::named(&circuit.name))
            .map(|circuit| circuit.id),
    )?;
    refuse(
        Code::UnknownId,
        wired
            .iter()
            .copied()
            .filter(|&id| !scene.micro_inverters.iter().any(|micro| micro.id == id)),
    )?;
    refuse(Code::DuplicateId, twice(&wired))
}

/// Refuses what stands on the ground where it could not have been added.
fn grounded(document: &Document) -> Result<(), Refusal> {
    let broken = |code| {
        let ground = document.scene.ground.iter();

        ground
            .filter(move |on| on.broken() == Some(code))
            .map(OnGround::id)
    };

    refuse(Code::InvalidNumber, broken(Code::InvalidNumber))?;
    refuse(Code::CrownOnGround, broken(Code::CrownOnGround))?;
    refuse(Code::InvalidColour, broken(Code::InvalidColour))?;
    refuse(Code::InvalidBody, broken(Code::InvalidBody))?;
    refuse(Code::TooFewPoints, broken(Code::TooFewPoints))?;
    refuse(Code::MalformedDocument, broken(Code::MalformedDocument))
}

/// Refuses what `set` would: a blank or overlong name, a colour that is not `#rrggbb`.
fn set(document: &Document) -> Result<(), Refusal> {
    let buildings = || document.scene.buildings.iter();

    refuse(
        Code::InvalidName,
        buildings().filter_map(|building| {
            let name = building.name.as_deref()?;

            (!scene::named(name)).then_some(building.id)
        }),
    )?;
    refuse(
        Code::InvalidColour,
        buildings()
            .flat_map(|building| &building.parts)
            .filter(|part| {
                let colours = [&part.roof_colour, &part.wall_colour];

                colours
                    .iter()
                    .copied()
                    .flatten()
                    .any(|colour| !scene::coloured(colour))
            })
            .map(|part| part.id),
    )?;
    noted(document)
}

/// Refuses a face note on no roof face of its part, and a second one for a face.
fn noted(document: &Document) -> Result<(), Refusal> {
    let parts = || {
        document
            .scene
            .buildings
            .iter()
            .flat_map(|building| &building.parts)
    };

    refuse(
        Code::UnknownId,
        parts().flat_map(|part| {
            let notes = part.face_notes.iter().map(|note| note.face);

            notes.filter(|&face| !part.roofed(face))
        }),
    )?;
    refuse(
        Code::DuplicateId,
        parts().flat_map(|part| {
            let faces: Vec<Id> = part.face_notes.iter().map(|note| note.face).collect();

            twice(&faces)
        }),
    )?;
    refuse(
        Code::InvalidNumber,
        parts()
            .flat_map(|part| &part.face_notes)
            .filter(|note| {
                note.setback
                    .is_some_and(|setback| !modules::setback(setback))
            })
            .map(|note| note.face),
    )
}

/// Refuses a module type a datasheet would not print, and a module field of no type the
/// document carries, without modules or naming an id still to come. One whose carrier is gone
/// is read: it needs a new place (ADR 30).
fn fielded(document: &Document) -> Result<(), Refusal> {
    let scene = &document.scene;
    let holdings = || held::holdings(scene);

    refuse(
        Code::InvalidNumber,
        scene
            .module_types
            .iter()
            .filter(|module_type| module_type.datasheet.check().is_err())
            .map(|module_type| module_type.id),
    )?;
    refuse(
        Code::IdBeyondCounter,
        holdings()
            .filter(|holding| {
                let named = holding.carried_by();

                named.iter().any(|id| id.0 >= document.next_id)
            })
            .map(|holding| holding.holder.id()),
    )?;
    refuse(
        Code::UnknownId,
        holdings()
            .filter(|holding| holding.datasheet.is_none())
            .map(|holding| holding.holder.id()),
    )?;
    refuse(
        Code::InvalidNumber,
        held::every(scene)
            .filter(|module| !module.at.iter().all(|at| at.is_finite()))
            .map(|module| module.id),
    )?;
    refuse(
        Code::MalformedDocument,
        holdings()
            .filter(|holding| holding.modules().next().is_none())
            .map(|holding| holding.holder.id()),
    )
}

/// Refuses a face that is not one of pitched from a base edge, pitched from a level line and
/// level at a height.
fn faced(document: &Document) -> Result<(), Refusal> {
    let parts = || {
        let buildings = document.scene.buildings.iter();

        buildings.flat_map(|building| &building.parts)
    };
    let faces = || parts().flat_map(|part| &part.faces);
    let given = |face: &Face| {
        let given = [
            face.base_edge.is_some(),
            face.height.is_some(),
            face.level_line.is_some(),
        ];

        given.iter().filter(|given| **given).count()
    };

    refuse(
        Code::MalformedDocument,
        faces().filter(|face| given(face) != 1).map(|face| face.id),
    )?;
    refuse(
        Code::InvalidNumber,
        faces()
            .filter(|face| {
                let inset = face.level_line.as_ref().map_or(0.0, |line| line.inset);
                let sloped = face.height.is_none();

                if sloped {
                    !(face.pitch > 0.0 && face.pitch < 90.0 && inset >= 0.0 && inset.is_finite())
                } else {
                    !level(face.pitch)
                }
            })
            .map(|face| face.id),
    )?;
    // A level line lies on a face that rises from a base edge, however many faces down.
    refuse(
        Code::MalformedDocument,
        document.scene.buildings.iter().flat_map(|building| {
            building.parts.iter().flat_map(move |part| {
                let lined = part.faces.iter().filter(|face| face.level_line.is_some());

                lined
                    .filter(move |face| !roof::pitched(building, part, face))
                    .map(|face| face.id)
            })
        }),
    )?;

    Ok(())
}

/// Whether a level face's pitch is the zero the engine writes: a negative zero is not, so a
/// document read and saved again is the same text.
fn level(pitch: f64) -> bool {
    pitch == 0.0 && pitch.is_sign_positive()
}

/// Refuses an item that could not have been added. One whose place is gone is read: it needs
/// a new place (ADR 30).
fn placed(document: &Document) -> Result<(), Refusal> {
    let items = || {
        let buildings = document.scene.buildings.iter();

        buildings.flat_map(|building| &building.items)
    };
    // The part and the edge or face an item names.
    let named = |item: &Item| match *item {
        Item::Wall { part, edge, .. } => [part, edge],
        Item::Roof { part, face, .. } => [part, face],
    };
    let sized = |item: &&Item| match item {
        &&Item::Wall {
            offset,
            width,
            object,
            ..
        } => offset >= 0.0 && width > 0.0 && object.as_ref().is_none_or(items::sound),
        Item::Roof { object, .. } => object.as_ref().is_none_or(lying::sound),
    };

    let hung = items().filter_map(|item| match *item {
        Item::Wall {
            id,
            object: Some(WallKind::Equipment(equipment)),
            ..
        } => Some((id, equipment)),
        Item::Wall { .. } | Item::Roof { .. } => None,
    });
    let grounded = document.scene.ground.iter().filter_map(|on| match on {
        OnGround::Equipment(standing) => standing
            .equipment()
            .map(|equipment| (standing.id, equipment)),
        OnGround::Obstacle { .. }
        | OnGround::GroundSurface { .. }
        | OnGround::CarPlace { .. }
        | OnGround::Fence { .. }
        | OnGround::RackField { .. } => None,
    });
    let equipped = hung.chain(grounded).filter(|&(id, equipment)| {
        items::equipment::placed(&document.scene, equipment, id).is_some_and(|other| other < id)
    });

    refuse(Code::DevicePlaced, equipped.map(|(id, _)| id))?;
    // An id still to come would one day be another element's.
    refuse(
        Code::IdBeyondCounter,
        items()
            .filter(|item| named(item).iter().any(|id| id.0 >= document.next_id))
            .map(Item::id),
    )?;
    refuse(
        Code::InvalidNumber,
        items().filter(|item| !sized(item)).map(Item::id),
    )
}

/// Refuses a rack field that is not as its recipe makes it.
fn racked(document: &Document) -> Result<(), Refusal> {
    let scene = &document.scene;
    let items = scene.buildings.iter().flat_map(|building| &building.items);
    let roofed = items
        .filter(|item| {
            item.rack()
                .is_some_and(|rack| !racked_as_made(rack, &scene.module_types))
        })
        .map(Item::id);
    let grounded = scene.ground.iter().filter_map(|on| {
        let OnGround::RackField { id, rack, .. } = on else {
            return None;
        };

        (!racked_as_made(rack, &scene.module_types)).then_some(*id)
    });

    refuse(Code::MalformedDocument, roofed.chain(grounded))
}

/// Whether the rack field `rack` is as its recipe makes it (ADR 35 *Racks*): rows that do not
/// touch, and a module for each place of its grid. Its type is judged with the fields'.
fn racked_as_made(rack: &Rack, types: &[ModuleType]) -> bool {
    let Some(stance) = racked::stance(rack, types) else {
        return true;
    };
    let [columns, rows] = rack.counts(stance);

    !rack.touches(stance)
        && !rack.crowded(stance)
        && rack.modules.len() == rows
        && rack.modules.iter().all(|row| row.len() == columns)
}

fn refuse(code: Code, ids: impl IntoIterator<Item = Id>) -> Result<(), Refusal> {
    let ids: Vec<Id> = ids.into_iter().collect();

    if ids.is_empty() {
        Ok(())
    } else {
        Err(Refusal { code, ids })
    }
}

/// The ids that stand more than once in `ids`.
fn twice(ids: &[Id]) -> BTreeSet<Id> {
    let mut seen = BTreeSet::new();

    ids.iter()
        .filter(|&&id| !seen.insert(id))
        .copied()
        .collect()
}

/// The points an edge of `building` names and the edges a wall line or a face names that it
/// lacks.
fn dangling(building: &Building) -> Vec<Id> {
    let ends = building.edges.iter().flat_map(|edge| [edge.from, edge.to]);
    let lined = building
        .parts
        .iter()
        .flat_map(|part| part.wall_line.iter().map(|side| side.edge));
    // A base edge is one of its own part's wall line.
    let based = building.parts.iter().flat_map(|part| {
        let bases = part.faces.iter().filter_map(|face| face.base_edge);

        bases.filter(|&id| part.wall_line.iter().all(|side| side.edge != id))
    });
    let rested = building.parts.iter().flat_map(|part| {
        let below = part
            .faces
            .iter()
            .filter_map(|face| face.level_line.as_ref());

        below
            .map(|line| line.face)
            .filter(|&id| part.faces.iter().all(|face| face.id != id))
    });

    let faces = || building.parts.iter().flat_map(|part| &part.faces);
    let stood = building
        .parts
        .iter()
        .filter_map(|part| match part.standing {
            Standing::Face(face) => Some(face),
            Standing::Ground | Standing::Height(_) => None,
        });
    let stood = stood.filter(|&id| faces().all(|face| face.id != id));

    ends.filter(|&id| building.points.iter().all(|point| point.id != id))
        .chain(stood)
        .chain(lined.filter(|&id| building.edge(id).is_none()))
        .chain(based)
        .chain(rested)
        .collect()
}

/// The parts of `building` that stand on nothing in the end: on a face of their own, or on
/// one of a part that stands on theirs.
fn unfounded(building: &Building) -> Vec<Id> {
    let below = |part: &Part| match part.standing {
        Standing::Face(face) => building
            .parts
            .iter()
            .find(|host| host.faces.iter().any(|held| held.id == face)),
        Standing::Ground | Standing::Height(_) => None,
    };
    let founded = |part: &&Part| {
        let mut part = *part;

        for _ in 0..building.parts.len() {
            match below(part) {
                Some(host) => part = host,
                None => return true,
            }
        }

        false
    };

    building
        .parts
        .iter()
        .filter(|part| !founded(part))
        .map(|part| part.id)
        .collect()
}
