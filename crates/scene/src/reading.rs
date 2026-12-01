//! Meshes and derived values, worked out from the stored scene.

use crate::devices::{self, Kind};
use crate::flat::{self, Flat, NEAR};
use crate::ground;
use crate::items::lying::{self, Lying};
use crate::items::pane::FIELD;
use crate::items::{self, Against, Stood, Wall};
use crate::modules;
use crate::modules::fit::area;
use crate::modules::held::{self, Held, Holder, Holding, Lay, Stands};
use crate::modules::{Carrier, ModuleType, racked};
use crate::roof::Roofs;
use crate::roof::{self, Frame, Roof};
use crate::scene::{Building, Edge, FixedFace, Item, Part, Point, Scene};
use crate::{Code, Derived, Id, Mesh, Reading, Refusal};
use crate::{ac_circuits, strings};
use crate::{polygon, posts};
use sunreye_pv::{COLD, open_circuit_voltage};

/// The meshes and values of `ids` and of what they are made of.
pub fn of(scene: &Scene, ids: &[Id]) -> Result<Reading, Refusal> {
    let mut reading = Reading::default();
    let unknown: Vec<Id> = ids
        .iter()
        .filter(|&&id| {
            // What it holds reads it whole: a fence's point or line its fence.
            let on = scene.ground.iter().find(|on| on.ids().contains(&id));

            // A rack field's modules each name it: read it once.
            if let Some(on) = on.filter(|_| !reading.derived.contains_key(&id)) {
                ground_into(scene, on, &mut reading);
            }

            on.is_none()
                && !scene
                    .buildings
                    .iter()
                    .any(|building| reading.element(building, id, scene))
        })
        .copied()
        .collect();
    let unknown: Vec<Id> = unknown
        .into_iter()
        .filter(|&id| {
            let typed = scene.module_types.iter().find(|held| held.id == id);

            if let Some(typed) = typed {
                let datasheet = typed.datasheet.clone();

                reading
                    .derived
                    .insert(id, Derived::ModuleType { datasheet });
            }

            if let Some(string) = strung(scene, id)
                .or_else(|| devised(scene, id))
                .or_else(|| circuited(scene, id))
            {
                reading.derived.insert(id, string);

                return false;
            }

            typed.is_none()
        })
        .collect();

    if unknown.is_empty() {
        Ok(reading)
    } else {
        Err(Refusal {
            code: Code::UnknownId,
            ids: unknown,
        })
    }
}

/// `on`, on the ground, as it is drawn and read, its rack field's modules included.
fn ground_into(scene: &Scene, on: &crate::ground::OnGround, reading: &mut Reading) {
    ground_modules(scene, on.id(), reading);
    reading.meshes.insert(on.id(), on.drawn());
    reading
        .derived
        .extend(on.values().into_iter().map(|(id, mut value)| {
            crate::ground::placed(scene, id, &mut value);

            (id, value)
        }));
}

/// The modules of the rack field `id` of `scene`, where it stands on the ground, each where it
/// lies and whether it fits there, added to `reading`; nothing for any other id.
pub fn ground_modules(scene: &Scene, id: Id, reading: &mut Reading) {
    let holding = held::holdings(scene).find(|holding| {
        matches!(
            holding.holder,
            Holder::Rack { id: own, stands: Stands::Ground } if own == id
        )
    });

    if let Some(holding) = holding {
        reading.holding(holding, scene);
    }
}

/// Device or device type `id` of `scene` as it is stored; none where it is neither.
fn devised(scene: &Scene, id: Id) -> Option<Derived> {
    let optimizer = devices::datasheet(&scene.optimizer_types, id);
    let micro = devices::datasheet(&scene.micro_inverter_types, id);
    let typed = optimizer
        .map(|datasheet| Derived::OptimizerType {
            datasheet: datasheet.clone(),
        })
        .or_else(|| {
            micro.map(|datasheet| Derived::MicroInverterType {
                datasheet: datasheet.clone(),
            })
        });

    typed.or_else(|| {
        let (kind, device) = devices::find(scene, id)?;
        let (r#type, modules) = (device.r#type, device.modules.clone());

        Some(match kind {
            Kind::Optimizer => Derived::Optimizer { r#type, modules },
            Kind::MicroInverter => Derived::MicroInverter {
                r#type,
                modules,
                ac_circuit: ac_circuits::of(scene, id),
            },
        })
    })
}

/// AC circuit `id` of `scene` as it is stored; none where it is none.
fn circuited(scene: &Scene, id: Id) -> Option<Derived> {
    let circuit = scene.ac_circuits.iter().find(|held| held.id == id)?;

    Some(Derived::AcCircuit {
        name: circuit.name.clone(),
        micro_inverters: circuit.micro_inverters.clone(),
    })
}

/// String `id` of `scene` as it is stored; none where it is none.
fn strung(scene: &Scene, id: Id) -> Option<Derived> {
    let string = scene.strings.iter().find(|held| held.id == id)?;
    let read = strings::wired_string(scene, string);
    let cold_voltage = read
        .module_type
        .as_ref()
        .zip(u16::try_from(read.count).ok())
        .map(|(datasheet, count)| open_circuit_voltage(&datasheet.model(), count, COLD));

    Some(Derived::PvString {
        name: string.name.clone(),
        device: string.device,
        input: string.input,
        loss: string.loss,
        module_type: string.module_type,
        count: string.count,
        tilt: string.tilt,
        azimuth: string.azimuth,
        modules: string.modules.clone(),
        cold_voltage: cold_voltage.filter(|volts| *volts > 0.0),
    })
}

/// Everything of `building` of `scene`, as it is drawn: its modules of the scene's types, each
/// with its string.
pub fn whole(building: &Building, scene: &Scene) -> Reading {
    let mut reading = Reading::default();

    reading.building(building, scene);

    reading
}

/// Where a module lies, its lower left corner and its sides across and up, and whether it fits.
type Placed = ([f64; 3], [f64; 3], [f64; 3], bool);

impl Reading {
    /// Reads element `id` of `building`; false where it has none.
    fn element(&mut self, building: &Building, id: Id, scene: &Scene) -> bool {
        if building.id == id {
            self.building(building, scene);
        } else if let Some(part) = building.parts.iter().find(|part| part.id == id) {
            let _roof = self.part(building, part);
        } else if let Some(part) = roofed(building, id) {
            self.face(building, part, &roof::of(building, part), id);
        } else if let Some((part, face)) = fixed(building, id) {
            self.fixed(part, face);
        } else if let Some(edge) = building.edge(id) {
            self.edge(building, edge);
        } else if let Some(item) = building.items.iter().find(|item| item.id() == id) {
            let part = building.parts.iter().find(|part| part.id == item.part());
            let roof = part.map(|part| roof::of(building, part));

            self.item((building, &scene.module_types), item, roof.as_ref());
        } else if let Some(point) = building.points.iter().find(|point| point.id == id) {
            self.point(point);
        } else if let Some(holding) =
            held::of(building, &scene.module_types).find(|holding| holding.holds(id))
        {
            // A field reads whole: a module's place is judged against its neighbours.
            self.holding(holding, scene);
        } else {
            return false;
        }

        true
    }

    fn building(&mut self, building: &Building, scene: &Scene) {
        let roofs: Vec<(Id, Roof)> = building
            .parts
            .iter()
            .map(|part| (part.id, self.part(building, part)))
            .collect();

        for point in &building.points {
            self.point(point);
        }

        for edge in &building.edges {
            self.length(building, edge.id);
        }

        for item in &building.items {
            let roof = roofs.iter().find(|roof| roof.0 == item.part());

            self.item(
                (building, &scene.module_types),
                item,
                roof.map(|roof| &roof.1),
            );
        }

        for holding in held::of(building, &scene.module_types) {
            self.holding(holding, scene);
        }
    }

    /// A module field and its modules (ADR 34), or a rack field's modules: each where it lies,
    /// and whether it fits there.
    fn holding(&mut self, holding: Holding, scene: &Scene) {
        match holding.holder {
            Holder::Field { id, carrier } => self.field(holding, (id, carrier), scene),
            Holder::Rack { id, .. } => self.racked(holding, id, scene),
        }
    }

    /// A module field and its modules: each module where it lies on its sheet, and whether it
    /// fits there against the modules of lower ids.
    fn field(&mut self, holding: Holding, (id, carrier): (Id, Carrier), scene: &Scene) {
        let bed = holding.bed(&scene.module_types, |_| true);

        self.derived.insert(
            id,
            Derived::ModuleField {
                carrier,
                module_type: holding.module_type,
                orientation: holding.orientation,
                needs_new_place: bed.is_none(),
            },
        );

        for module in holding.modules() {
            let placed = bed.as_ref().zip(module.size()).and_then(|(bed, size)| {
                let earlier = |other: Id| other < module.id;
                let fits = bed
                    .judged(module.id, area(module.at, size), earlier)
                    .is_none();
                let lay = Lay::Sheet(&bed.sheet);
                let [across, up] = module.sides(lay)?;

                Some((module.corner(lay, FIELD), across, up, fits))
            });

            self.module(module, placed, scene);
        }
    }

    /// A rack field's modules: each where its rack stands it, needing a new place as its rack
    /// does. The rack field itself reads as the roof item or the ground item it is.
    fn racked(&mut self, holding: Holding, rack: Id, scene: &Scene) {
        let fits = Self::standing(holding, rack, scene);
        let laid = holding.laid(&mut Roofs::default());

        for module in holding.modules() {
            let placed = laid.as_ref().and_then(|laid| {
                let [across, up] = module.sides(laid.lay())?;

                Some((module.corner(laid.lay(), FIELD), across, up, fits))
            });

            self.module(module, placed, scene);
        }
    }

    /// Whether the rack field `rack`, held as `holding`, stands where it lies: on its face by
    /// its rule, or on the ground clear of every building.
    fn standing(holding: Holding, rack: Id, scene: &Scene) -> bool {
        if let Holder::Rack {
            stands: Stands::Ground,
            ..
        } = holding.holder
        {
            return !ground::rack_needs_new_place(scene, rack);
        }

        let building = scene
            .buildings
            .iter()
            .find(|own| own.id == holding.building);
        let lying = building.and_then(|building| {
            let item = building.items.iter().find(|item| item.id() == rack)?;

            Some((building, Lying::of(item)?))
        });

        lying.is_some_and(|(building, lying)| {
            let frame = lying::frame_of(building, lying.part, lying.face);

            frame.is_some_and(|frame| {
                racked::judged(building, &scene.module_types, &lying, &frame).is_none()
            })
        })
    }

    /// A module, `placed` at its corner with its sides and whether it fits, where it lies.
    fn module(&mut self, module: Held, placed: Option<Placed>, scene: &Scene) {
        self.derived.insert(
            module.id,
            Derived::Module {
                field: module.holding.holder.id(),
                at: module.at,
                orientation: module.orientation,
                string: strings::of(scene, module.id),
                micro_inverter: devices::of(scene, Kind::MicroInverter, module.id)
                    .map(|micro| micro.id),
                corner: placed.map(|placed| placed.0),
                across: placed.map(|placed| placed.1),
                up: placed.map(|placed| placed.2),
                needs_new_place: !placed.is_some_and(|placed| placed.3),
            },
        );
    }

    /// An item needs a new place where its part, edge or face is gone, or it reaches past its
    /// edge's end (ADR 30), or it breaks its kind's rule there (ADR 35): judged here alone, so
    /// no edit can leave it wrong. `roof` is its part's, where it has one.
    fn item(
        &mut self,
        (building, types): (&Building, &[ModuleType]),
        item: &Item,
        roof: Option<&Roof>,
    ) {
        if let Some(stood) = Stood::of(item) {
            self.stood(building, &stood, roof);
        } else if let Some(lying) = Lying::of(item) {
            self.lying((building, types), &lying, roof);
        } else {
            self.place(building, item);
        }
    }

    /// An item that is only a place.
    fn place(&mut self, building: &Building, item: &Item) {
        let own = |part: Id| building.parts.iter().find(|own| own.id == part);

        match *item {
            Item::Wall {
                id,
                part,
                edge,
                offset,
                width,
                ..
            } => {
                // An open part has no wall to stand in.
                let lined = own(part).is_some_and(|part| {
                    !part.open && part.wall_line.iter().any(|side| side.edge == edge)
                });
                let fits =
                    long(building, edge).is_some_and(|length| offset + width <= length + NEAR);

                self.derived.insert(
                    id,
                    Derived::WallItem {
                        part,
                        edge,
                        offset,
                        width,
                        needs_new_place: !(lined && fits),
                    },
                );
            }
            Item::Roof {
                id,
                part,
                face,
                centre,
                ..
            } => {
                let roofed = own(part).is_some_and(|part| part.roofed(face));

                self.derived.insert(
                    id,
                    Derived::RoofItem {
                        part,
                        face,
                        centre,
                        needs_new_place: !roofed,
                    },
                );
            }
        }
    }

    /// A wall item of a kind: its values, and its mesh where its wall is built.
    fn stood(&mut self, building: &Building, stood: &Stood, roof: Option<&Roof>) {
        let part = building.parts.iter().find(|part| part.id == stood.part);
        let wall = part
            .zip(roof)
            .and_then(|(part, roof)| Wall::of(building, part, roof, stood.edge));

        let held = wall
            .as_ref()
            .is_some_and(|wall| items::broken(building, wall, stood, Against::Earlier).is_none());

        // An open part's wall is not built: nothing is drawn in it.
        let built = wall.as_ref().filter(|wall| !wall.open);

        self.derived
            .insert(stood.id, items::derived(building, built, stood, !held));

        if let Some(wall) = built {
            self.meshes.insert(stood.id, items::drawn(wall, stood));
        }
    }

    /// A roof item of a kind: its values, and its mesh where its face still lies.
    fn lying(
        &mut self,
        (building, types): (&Building, &[ModuleType]),
        lying: &Lying,
        roof: Option<&Roof>,
    ) {
        let part = building.parts.iter().find(|part| part.id == lying.part);
        let frame = part
            .zip(roof)
            .and_then(|(part, roof)| Frame::on(part, roof, lying.face));
        let held = frame
            .as_ref()
            .is_some_and(|frame| racked::judged(building, types, lying, frame).is_none());

        self.derived
            .insert(lying.id, lying::derived(frame.as_ref(), lying, !held));

        if let Some(frame) = &frame {
            self.meshes.insert(lying.id, lying::drawn(frame, lying));
        }
    }

    /// Reads `part`, and answers its roof for what is read after it.
    fn part(&mut self, building: &Building, part: &Part) -> Roof {
        let roof = roof::of(building, part);
        let fixed = part.fixed_faces.iter().flat_map(|face| &face.polygon);

        self.derived.insert(
            part.id,
            Derived::Part {
                eave_height: part.eave_height,
                ridge_height: fixed
                    .map(|corner| corner[1])
                    .fold(roof.ridge_height, f64::max),
                roof_colour: part.roof_colour.clone(),
                wall_colour: part.wall_colour.clone(),
                open: part.open,
            },
        );

        for face in &part.faces {
            self.face(building, part, &roof, face.id);
        }

        for face in &part.fixed_faces {
            self.fixed(part, face);
        }

        for (id, wall) in &roof.walls {
            self.wall(building, part, *id, wall);
        }

        if part.open {
            for (id, post) in posts::of(building, part, &roof.walls) {
                self.meshes.insert(id, post);
            }
        }

        // Its wall line's points are part of it.
        for edge in part
            .wall_line
            .iter()
            .filter_map(|side| building.edge(side.edge))
        {
            let ends = building.points.iter().filter(|point| point.id == edge.from);

            ends.for_each(|point| self.point(point));
        }

        roof
    }

    fn face(&mut self, building: &Building, part: &Part, roof: &Roof, id: Id) {
        let pieces = roof.faces.iter().find(|face| face.0 == id);
        let pieces = pieces.map_or(&[][..], |face| &face.1);
        let mut mesh = Mesh::tinted(part.roof_colour.as_ref());

        for piece in pieces {
            mesh.add(piece, |&[x, _, z]| [x, z]);
        }

        if let Some(face) = part.faces.iter().find(|face| face.id == id) {
            let area = pieces.iter().map(|piece| polygon::area(piece)).sum::<f64>();

            self.derived.insert(
                id,
                Derived::Face {
                    pitch: face.pitch,
                    area,
                    module_area: area - roof::stood_on(building, id, pieces),
                    base_edge: face.base_edge,
                    level_line: face.level_line,
                    covering: part.note(id).and_then(|note| note.covering),
                    pitch_confirmed: part.note(id).is_some_and(|note| note.pitch_confirmed),
                    setback: setback(part, id),
                },
            );
        }

        self.meshes.insert(id, mesh);
    }

    /// A fixed face is its own polygon: no plane of its part's roof cuts it.
    fn fixed(&mut self, part: &Part, face: &FixedFace) {
        let mut mesh = Mesh::tinted(part.roof_colour.as_ref());
        let level = polygon::level(&face.polygon);

        mesh.add(&face.polygon, level);
        self.meshes.insert(face.id, mesh);
        self.derived.insert(
            face.id,
            Derived::Face {
                pitch: polygon::pitch(&face.polygon),
                area: polygon::area(&face.polygon),
                module_area: polygon::area(&face.polygon),
                base_edge: None,
                level_line: None,
                covering: part.note(face.id).and_then(|note| note.covering),
                pitch_confirmed: part.note(face.id).is_some_and(|note| note.pitch_confirmed),
                setback: setback(part, face.id),
            },
        );
    }

    /// An open part's wall is drawn as nothing: its edge stays a wall line's, not a drawing's.
    fn wall(&mut self, building: &Building, part: &Part, id: Id, wall: &[Vec<[f64; 3]>]) {
        let wall = if part.open { &[] } else { wall };
        let mut mesh = Mesh::tinted(part.wall_colour.as_ref());
        let first = wall.first().and_then(|piece| piece.first());
        let [foot_x, _, foot_z] = first.copied().unwrap_or_default();

        // Seen from outside a wall-line edge runs left to right, so this faces out.
        for piece in wall {
            mesh.add(piece, |&[x, y, z]| [(x - foot_x).hypot(z - foot_z), y]);
        }
        self.meshes.insert(id, mesh);
        self.length(building, id);
    }

    fn edge(&mut self, building: &Building, edge: &Edge) {
        self.length(building, edge.id);

        let over = |part: &&Part| part.wall_line.iter().any(|side| side.edge == edge.id);

        if let Some(part) = building.parts.iter().find(over) {
            let roof = roof::of(building, part);

            if let Some((id, wall)) = roof.walls.iter().find(|wall| wall.0 == edge.id) {
                self.wall(building, part, *id, wall);
            }
        }
    }

    fn length(&mut self, building: &Building, id: Id) {
        let edge = building.edge(id);

        if let Some((edge, length)) = edge.zip(long(building, id)) {
            let (from, to) = (edge.from, edge.to);

            self.derived.insert(id, Derived::Edge { from, to, length });
        }
    }

    fn point(&mut self, point: &Point) {
        let (x, z) = (point.x, point.z);

        self.derived.insert(point.id, Derived::Point { x, z });
    }
}

fn long(building: &Building, edge: Id) -> Option<f64> {
    let [from, to] = building.ends(building.edge(edge)?)?;

    Some(flat::length(from, to))
}

/// The part whose roof face `id` is.
fn roofed(building: &Building, id: Id) -> Option<&Part> {
    let has = |part: &&Part| part.faces.iter().any(|face| face.id == id);

    building.parts.iter().find(has)
}

/// The fixed face `id` of `building`, and its part.
fn fixed(building: &Building, id: Id) -> Option<(&Part, &FixedFace)> {
    building.parts.iter().find_map(|part| {
        let face = part.fixed_faces.iter().find(|face| face.id == id)?;

        Some((part, face))
    })
}

impl Mesh {
    /// An empty mesh drawn in `tint`, or in the clay without one.
    fn tinted(tint: Option<&String>) -> Self {
        Self {
            tint: tint.cloned(),
            ..Self::default()
        }
    }

    /// Adds the polygon `corners` as triangles wound as it is; `flat` lays a corner into the
    /// polygon's plane. Corners that fall together in single precision are one corner.
    fn add(&mut self, corners: &[[f64; 3]], flat: impl Fn(&[f64; 3]) -> Flat) {
        #[cfg(test)]
        crate::kept::build();

        #[expect(
            clippy::cast_possible_truncation,
            reason = "meshes are drawn in single precision"
        )]
        let drawn = |corner: &[f64; 3]| corner.map(|at| (at as f32 + 0.0).to_bits());
        let mut kept: Vec<&[f64; 3]> = Vec::new();

        for corner in corners {
            if kept.last().map(|last| drawn(last)) != Some(drawn(corner)) {
                kept.push(corner);
            }
        }

        if kept.len() > 1
            && kept.first().map(|first| drawn(first)) == kept.last().map(|last| drawn(last))
        {
            kept.pop();
        }

        let first = u32::try_from(self.positions.len() / 3).unwrap_or_default();
        let outline: Vec<Flat> = kept.iter().map(|corner| flat(corner)).collect();

        self.positions.extend(
            kept.iter()
                .flat_map(|corner| drawn(corner).map(f32::from_bits)),
        );
        self.indices.extend(
            flat::triangles(&outline)
                .iter()
                .flatten()
                .map(|&corner| first + u32::try_from(corner).unwrap_or_default()),
        );
    }
}

/// The setback of `part`'s roof face `face`: its own, else the usual one.
fn setback(part: &Part, face: Id) -> f64 {
    let own = part.note(face).and_then(|note| note.setback);

    own.unwrap_or(modules::SETBACK)
}
