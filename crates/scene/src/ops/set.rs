use serde::Deserialize;
use serde_json::Value;

use crate::draft::Draft;
use crate::ground::{self, FenceFinish, OnGround, SurfaceFinish};
use crate::items::Light;
use crate::micro_inverters::{self, MicroInverter};
use crate::modules::{ModuleField, Orientation, fit};
use crate::optimizers::{self, Optimizer};
use crate::scene::{self, Building, Covering, FaceNote, Item, Part, Scene, WallKind};
use crate::strings::{self, PvString};
use crate::{Code, Id, Refusal, modules};

/// Sets what no handle sizes (ADR 31): one property of every element named, or clears it where
/// no value is sent. A property an element's kind has not is refused.
#[derive(Clone, Debug, Deserialize)]
#[serde(try_from = "Sent")]
pub struct Set {
    pub ids: Vec<Id>,
    pub property: Property,
}

/// A property and its value; `None` clears it.
#[derive(Clone, Debug, PartialEq)]
pub enum Property {
    /// A building's, or a string's, which keeps one.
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
    /// A ground surface's or a fence's: one of its kind's.
    Finish(GroundFinish),
    /// A car place's loadpoint device, or a string's inverter: the engine checks neither.
    Device(Option<u32>),
    /// A car place's car's paint, `#rrggbb`.
    Colour(Option<String>),
    /// A car place's uploaded body: its SHA-256 in lowercase hex.
    Body(Option<String>),
    /// A glass opening's night light. Cleared, it is auto.
    Light(Option<Light>),
    /// A roof face's setback, metres; cleared, the usual 0.3 m (ADR 35).
    Setback(Option<f64>),
    /// A string's MPPT input, from 1, which the engine does not check against its inverter.
    Input(Option<u32>),
    /// A string's loss in %; cleared, none.
    Loss(Option<f64>),
    /// A field's, for all its modules at once; a typed string's, one the document carries,
    /// which only a string clears (ADR 34).
    ModuleType(Option<Id>),
    /// A typed string's module count (ADR 34).
    Count(Option<u32>),
    /// A typed string's tilt in degrees.
    Tilt(Option<f64>),
    /// A typed string's azimuth in degrees: 0 south, −90 east, 90 west.
    Azimuth(Option<f64>),
    /// A module's, turning it a quarter about its own centre; a field's, the one a new module
    /// takes (ADR 34).
    Orientation(Orientation),
    /// An optimizer's: a type the document carries serving as many modules (ADR 34).
    OptimizerType(Id),
    /// A micro-inverter's: a type the document carries serving as many modules (ADR 34).
    MicroInverterType(Id),
}

/// What an id names, as far as `set` tells kinds apart.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Target {
    Building,
    Part,
    Face,
    Surface,
    CarPlace,
    Fence,
    /// An opening with glass.
    Glazed,
    String,
    Module,
    Field,
    Optimizer,
    MicroInverter,
    AcCircuit,
    Other,
}

/// A finish of a ground surface or of a fence: their names are apart.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(untagged)]
pub enum GroundFinish {
    Surface(SurfaceFinish),
    Fence(FenceFinish),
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
    Finish,
    Device,
    Colour,
    Body,
    Light,
    Setback,
    Input,
    Loss,
    ModuleType,
    Count,
    Tilt,
    Azimuth,
    Orientation,
    OptimizerType,
    MicroInverterType,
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
            Named::Finish => Property::Finish(serde_json::from_value(value)?),
            Named::Device => Property::Device(serde_json::from_value(value)?),
            Named::Colour => Property::Colour(serde_json::from_value(value)?),
            Named::Body => Property::Body(serde_json::from_value(value)?),
            Named::Light => Property::Light(serde_json::from_value(value)?),
            Named::Setback => Property::Setback(serde_json::from_value(value)?),
            Named::Input => Property::Input(serde_json::from_value(value)?),
            Named::Loss => Property::Loss(serde_json::from_value(value)?),
            Named::ModuleType => Property::ModuleType(serde_json::from_value(value)?),
            Named::Count => Property::Count(serde_json::from_value(value)?),
            Named::Tilt => Property::Tilt(serde_json::from_value(value)?),
            Named::Azimuth => Property::Azimuth(serde_json::from_value(value)?),
            Named::Orientation => Property::Orientation(serde_json::from_value(value)?),
            Named::OptimizerType => Property::OptimizerType(serde_json::from_value(value)?),
            Named::MicroInverterType => Property::MicroInverterType(serde_json::from_value(value)?),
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
            Self::Name(_) => matches!(
                target,
                Target::Building | Target::String | Target::AcCircuit
            ),
            Self::RoofColour(_) | Self::WallColour(_) | Self::Open(_) => target == Target::Part,
            Self::Covering(_) | Self::PitchConfirmed(_) | Self::Setback(_) => {
                target == Target::Face
            }
            Self::Finish(GroundFinish::Surface(_)) => target == Target::Surface,
            Self::Finish(GroundFinish::Fence(_)) => target == Target::Fence,
            Self::Device(_) => matches!(target, Target::CarPlace | Target::String),
            Self::Colour(_) | Self::Body(_) => target == Target::CarPlace,
            Self::Light(_) => target == Target::Glazed,
            Self::Input(_) | Self::Loss(_) | Self::Count(_) | Self::Tilt(_) | Self::Azimuth(_) => {
                target == Target::String
            }
            Self::ModuleType(_) => matches!(target, Target::String | Target::Field),
            Self::Orientation(_) => matches!(target, Target::Module | Target::Field),
            Self::OptimizerType(_) => target == Target::Optimizer,
            Self::MicroInverterType(_) => target == Target::MicroInverter,
        }
    }

    /// Why its value is refused, where it is.
    fn refused(&self) -> Option<Code> {
        match self {
            Self::Name(Some(name)) if !scene::named(name) => Some(Code::InvalidName),
            Self::RoofColour(Some(colour))
            | Self::WallColour(Some(colour))
            | Self::Colour(Some(colour))
                if !scene::coloured(colour) =>
            {
                Some(Code::InvalidColour)
            }
            Self::Body(Some(body)) if !ground::digest(body) => Some(Code::InvalidBody),
            Self::Setback(Some(setback)) if !modules::setback(*setback) => {
                Some(Code::InvalidNumber)
            }
            Self::Input(Some(0)) => Some(Code::InvalidNumber),
            Self::Loss(Some(loss)) if !strings::ranges::loss(*loss) => Some(Code::InvalidNumber),
            Self::Count(Some(count)) if !strings::ranges::count(*count) => {
                Some(Code::InvalidNumber)
            }
            Self::Tilt(Some(tilt)) if !strings::ranges::tilt(*tilt) => Some(Code::InvalidNumber),
            Self::Azimuth(Some(azimuth)) if !strings::ranges::azimuth(*azimuth) => {
                Some(Code::InvalidNumber)
            }
            Self::Name(_)
            | Self::RoofColour(_)
            | Self::WallColour(_)
            | Self::Colour(_)
            | Self::Body(_)
            | Self::Open(_)
            | Self::Covering(_)
            | Self::PitchConfirmed(_)
            | Self::Finish(_)
            | Self::Device(_)
            | Self::Light(_)
            | Self::Setback(_)
            | Self::Input(_)
            | Self::Loss(_)
            | Self::ModuleType(_)
            | Self::Count(_)
            | Self::Tilt(_)
            | Self::Azimuth(_)
            | Self::Orientation(_)
            | Self::OptimizerType(_)
            | Self::MicroInverterType(_) => None,
        }
    }

    /// Whether it is a count, a plane or a type, which a scene-wired string's modules give.
    const fn placed(&self) -> bool {
        matches!(
            self,
            Self::ModuleType(_) | Self::Count(_) | Self::Tilt(_) | Self::Azimuth(_)
        )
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

        if self.property == Property::Name(None) {
            refuse(
                Code::InvalidName,
                offending(&|target| matches!(target, Some(Target::String | Target::AcCircuit))),
            )?;
        }

        if self.property == Property::ModuleType(None) {
            refuse(
                Code::NoModuleType,
                offending(&|target| target == Some(Target::Field)),
            )?;
        }

        self.stringed(draft.scene)?;
        self.devised(draft.scene)?;

        self.wirings(draft.scene);

        for building in &mut draft.scene.buildings {
            self.building(building);
            self.fields(building);
        }

        if let Property::Orientation(orientation) = self.property {
            modules::turned(draft.scene, &self.ids, |_| orientation);
        }

        self.settled(draft.scene)?;

        for on in &mut draft.scene.ground {
            if self.ids.contains(&on.id()) {
                self.grounded(on);
            }
        }

        Ok(())
    }

    /// Refuses a module type the document does not carry (`wrong_kind` naming an id of another
    /// kind, else `unknown_id`), and a count, plane or type of a string its placed modules give.
    fn stringed(&self, scene: &Scene) -> Result<(), Refusal> {
        if let Property::ModuleType(Some(id)) = self.property
            && modules::datasheet(&scene.module_types, id).is_none()
        {
            return Err(Refusal::missing(scene.ids().contains(&id), id));
        }

        if self.property.placed() {
            let wired = scene.strings.iter().filter(|string| string.wired());

            refuse(
                Code::SceneWired,
                wired
                    .map(|string| string.id)
                    .filter(|id| self.ids.contains(id))
                    .collect(),
            )?;
        }

        Ok(())
    }

    /// Gives the optimizers and micro-inverters named a type of their kind (ADR 34).
    fn devised(&self, scene: &mut Scene) -> Result<(), Refusal> {
        self.optimized(scene)?;
        self.micro_inverted(scene)
    }

    /// Gives the optimizers named an optimizer type the document carries (`wrong_kind` naming an
    /// id of another kind, else `unknown_id`), refused `modules_left_over` for one that serves
    /// another number of modules than an optimizer named has.
    fn optimized(&self, scene: &mut Scene) -> Result<(), Refusal> {
        let Property::OptimizerType(id) = self.property else {
            return Ok(());
        };
        let served = optimizers::datasheet(scene, id)
            .ok_or_else(|| Refusal::missing(scene.ids().contains(&id), id))?
            .modules_served;
        let named = scene
            .optimizers
            .iter_mut()
            .filter(|optimizer| self.ids.contains(&optimizer.id));
        let named: Vec<&mut Optimizer> = named.collect();

        refuse(
            Code::ModulesLeftOver,
            named
                .iter()
                .filter(|optimizer| optimizer.modules.len() != usize::from(served))
                .map(|optimizer| optimizer.id)
                .collect(),
        )?;

        for optimizer in named {
            optimizer.r#type = id;
        }

        Ok(())
    }

    /// Gives the micro-inverters named a micro-inverter type the document carries (`wrong_kind`
    /// naming an id of another kind, else `unknown_id`), refused `modules_left_over` for one that
    /// serves another number of modules than a micro-inverter named has.
    fn micro_inverted(&self, scene: &mut Scene) -> Result<(), Refusal> {
        let Property::MicroInverterType(id) = self.property else {
            return Ok(());
        };
        let served = micro_inverters::datasheet(scene, id)
            .ok_or_else(|| Refusal::missing(scene.ids().contains(&id), id))?
            .modules_served;
        let named = scene
            .micro_inverters
            .iter_mut()
            .filter(|micro| self.ids.contains(&micro.id));
        let named: Vec<&mut MicroInverter> = named.collect();

        refuse(
            Code::ModulesLeftOver,
            named
                .iter()
                .filter(|micro| micro.modules.len() != usize::from(served))
                .map(|micro| micro.id)
                .collect(),
        )?;

        for micro in named {
            micro.r#type = id;
        }

        Ok(())
    }

    /// Refuses a module the set leaves where it does not fit, and a field's module type where
    /// one of its strings also runs through a field of another; else its strings take it
    /// (ADR 34).
    fn settled(&self, scene: &mut Scene) -> Result<(), Refusal> {
        self.fitted(scene)?;

        if matches!(self.property, Property::ModuleType(_)) {
            strings::retyped(scene)?;
        }

        Ok(())
    }

    /// Sets the property on the strings it names, and renames the AC circuits it names.
    fn wirings(&self, scene: &mut Scene) {
        for string in &mut scene.strings {
            if self.ids.contains(&string.id) {
                self.string(string);
            }
        }

        let Property::Name(Some(name)) = &self.property else {
            return;
        };

        let named = scene.ac_circuits.iter_mut();

        for circuit in named.filter(|circuit| self.ids.contains(&circuit.id)) {
            circuit.name.clone_from(name);
        }
    }

    /// Sets the property on `string`.
    fn string(&self, string: &mut PvString) {
        match &self.property {
            Property::Name(Some(name)) => string.name.clone_from(name),
            Property::Device(device) => string.device = *device,
            Property::Input(input) => string.input = *input,
            Property::Loss(loss) => string.loss = loss.unwrap_or(0.0),
            Property::ModuleType(module_type) => string.module_type = *module_type,
            Property::Count(count) => string.count = *count,
            Property::Tilt(tilt) => string.tilt = *tilt,
            Property::Azimuth(azimuth) => string.azimuth = *azimuth,
            Property::Name(None)
            | Property::Orientation(_)
            | Property::OptimizerType(_)
            | Property::MicroInverterType(_)
            | Property::RoofColour(_)
            | Property::WallColour(_)
            | Property::Open(_)
            | Property::Covering(_)
            | Property::PitchConfirmed(_)
            | Property::Finish(_)
            | Property::Colour(_)
            | Property::Body(_)
            | Property::Light(_)
            | Property::Setback(_) => {}
        }
    }

    /// Sets the property on `on`, on the ground.
    fn grounded(&self, on: &mut OnGround) {
        match (on, &self.property) {
            (
                OnGround::GroundSurface { surface, .. },
                Property::Finish(GroundFinish::Surface(finish)),
            ) => surface.finish = *finish,
            (OnGround::Fence { fence, .. }, Property::Finish(GroundFinish::Fence(finish))) => {
                fence.finish = *finish;
            }
            (OnGround::CarPlace { place, .. }, Property::Device(device)) => place.device = *device,
            (OnGround::CarPlace { place, .. }, Property::Colour(colour)) => {
                place.colour.clone_from(colour);
            }
            (OnGround::CarPlace { place, .. }, Property::Body(body)) => {
                place.body.clone_from(body);
            }
            _ => {}
        }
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

    /// Sets the property on the fields of `building` and on their modules that are named.
    fn fields(&self, building: &mut Building) {
        let fields = building.fields.iter_mut();

        for field in fields.filter(|field| self.ids.contains(&field.id)) {
            if let Property::Orientation(orientation) = self.property {
                field.orientation = orientation;
            } else if let Property::ModuleType(Some(module_type)) = self.property {
                field.module_type = module_type;
            }
        }
    }

    /// Refuses the first module the set leaves where it does not fit.
    fn fitted(&self, scene: &Scene) -> Result<(), Refusal> {
        let named = |field: &ModuleField| {
            let ids = field.modules.iter().map(|module| module.id);

            ids.filter(|id| self.ids.contains(id) || self.ids.contains(&field.id))
                .collect::<Vec<Id>>()
        };

        if !matches!(
            self.property,
            Property::Orientation(_) | Property::ModuleType(_)
        ) {
            return Ok(());
        }

        scene.buildings.iter().try_for_each(|building| {
            let ids: Vec<Id> = building.fields.iter().flat_map(named).collect();

            fit::placed(building, &scene.module_types, &ids)
        })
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
            | Property::Finish(_)
            | Property::Device(_)
            | Property::Colour(_)
            | Property::Body(_)
            | Property::Light(_)
            | Property::Setback(_)
            | Property::Input(_)
            | Property::Loss(_)
            | Property::ModuleType(_)
            | Property::Count(_)
            | Property::Tilt(_)
            | Property::Azimuth(_)
            | Property::Orientation(_)
            | Property::OptimizerType(_)
            | Property::MicroInverterType(_) => {}
        }
    }

    /// Notes the property of `part`'s roof face `face`; a note that says nothing goes.
    fn face(&self, part: &mut Part, face: Id) {
        let mut note = part.note(face).cloned().unwrap_or(FaceNote {
            face,
            covering: None,
            pitch_confirmed: false,
            setback: None,
        });

        match &self.property {
            Property::Covering(covering) => note.covering = *covering,
            Property::PitchConfirmed(confirmed) => note.pitch_confirmed = *confirmed,
            Property::Setback(setback) => note.setback = *setback,
            Property::Name(_)
            | Property::RoofColour(_)
            | Property::WallColour(_)
            | Property::Open(_)
            | Property::Finish(_)
            | Property::Device(_)
            | Property::Colour(_)
            | Property::Body(_)
            | Property::Light(_)
            | Property::Input(_)
            | Property::Loss(_)
            | Property::ModuleType(_)
            | Property::Count(_)
            | Property::Tilt(_)
            | Property::Azimuth(_)
            | Property::Orientation(_)
            | Property::OptimizerType(_)
            | Property::MicroInverterType(_) => {}
        }

        part.face_notes.retain(|kept| kept.face != face);

        if note.covering.is_some() || note.pitch_confirmed || note.setback.is_some() {
            part.face_notes.push(note);
            part.face_notes.sort_by_key(|note| note.face);
        }
    }
}

/// What `id` names in `scene`; none where nothing.
fn target(scene: &Scene, id: Id) -> Option<Target> {
    if scene.strings.iter().any(|string| string.id == id) {
        return Some(Target::String);
    }

    if scene.optimizers.iter().any(|optimizer| optimizer.id == id) {
        return Some(Target::Optimizer);
    }

    if scene.micro_inverters.iter().any(|micro| micro.id == id) {
        return Some(Target::MicroInverter);
    }

    if scene.ac_circuits.iter().any(|circuit| circuit.id == id) {
        return Some(Target::AcCircuit);
    }

    if let Some(on) = scene.ground.iter().find(|on| on.id() == id) {
        return Some(match on {
            OnGround::GroundSurface { .. } => Target::Surface,
            OnGround::CarPlace { .. } => Target::CarPlace,
            OnGround::Fence { .. } => Target::Fence,
            OnGround::Obstacle { .. } => Target::Other,
        });
    }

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

        if building.fields.iter().any(|field| field.id == id) {
            return Some(Target::Field);
        }

        if building
            .fields
            .iter()
            .flat_map(|field| &field.modules)
            .any(|module| module.id == id)
        {
            return Some(Target::Module);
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
