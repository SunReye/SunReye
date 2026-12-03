use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::mem::{self, Discriminant};

use sunreye_pv::{
    Horizon, InverterLimits, Location, MicroInverterInput, Plan, Share, TablePart, Weather,
    clear_weather,
};

use crate::bake_key;
use crate::checks;
use crate::draft::Draft;
use crate::instant::InstantResults;
use crate::kept::{self, Kept};
use crate::lines;
use crate::maps::{self, MapRun, Maps};
use crate::ops::selection;
use crate::parts::{self, YearPart};
use crate::rectangle::{self, Rectangle};
use crate::results::{Lifetime, Neighbour, YearResults, YearRun};
use crate::scene::Scene;
use crate::silhouette::{self, Silhouette};
use crate::strings::{self, DeviceTypes, Limits, Wired};
use crate::{
    Answer, Check, Code, Derived, Element, Hit, Id, Nearby, Operation, Ray, Reach, Reading,
    Refusal, Shading, Warning, ac_circuits, devices, document, elements, ground, modules, nearby,
    pick, plant, reading, shading,
};

/// The steps undo keeps (ADR 31).
const STEPS: usize = 200;

/// One scene, its id counter and its undo history. Every call either goes through whole or is
/// refused and leaves the scene as it was.
#[derive(Debug)]
pub struct Engine {
    scene: Scene,
    /// What the scene is drawn with, kept between calls.
    kept: Kept,
    /// Only rises, past every id an answer named; outside the scene so that no snapshot of the
    /// scene can take it back.
    next_id: u64,
    /// The document's random key, given by the host when it is first made (ADR 34); outside the
    /// scene, so that no undo takes it away.
    key: Option<String>,
    /// The limits of the inverters without a type, from their profiles, as the host handed
    /// them: never saved.
    profiles: BTreeMap<u32, Limits>,
    /// The buildings around the plant, as the host handed them (ADR 33): never saved.
    neighbours: Vec<Neighbour>,
    /// The plant last run, compiled, with its shading table and sky views (ADR 17): a run
    /// traces and lays them again only where what they read changed.
    plan: Option<Plan>,
    /// The scene before each step, the latest last.
    done: VecDeque<Scene>,
    /// The scene before each undo, the latest last.
    undone: Vec<Scene>,
    drag: Option<Drag>,
}

/// A running drag: what it began with, to run each preview on and to cancel to.
#[derive(Debug)]
struct Drag {
    operation: Discriminant<Operation>,
    scene: Scene,
    kept: Kept,
    /// Where each preview counts from, so that what a drag draws keeps its ids (ADR 31).
    next_id: u64,
    /// What the preview last shown moves, its ids and what they are made of, and what it drew or
    /// reshaped: what `pick` and `nearby` pass by.
    left_out: BTreeSet<Id>,
}

impl Default for Engine {
    fn default() -> Self {
        Self {
            scene: Scene::default(),
            kept: Kept::default(),
            next_id: 1,
            key: None,
            profiles: BTreeMap::new(),
            neighbours: Vec::new(),
            plan: None,
            done: VecDeque::new(),
            undone: Vec::new(),
            drag: None,
        }
    }
}

impl Engine {
    /// Replaces the scene and the id counter with a saved document's.
    ///
    /// # Errors
    /// A refusal where the document is of another format version, has an unknown field or does
    /// not hold together, or during a drag.
    pub fn load(&mut self, document: &str) -> Result<Answer, Refusal> {
        self.idle()?;

        let (mut scene, next_id, key) = document::load(document)?;

        // A document stores no grid object until it is moved: the engine stands one.
        ground::settled(None, &mut scene);
        let kept = Kept::of(&scene);
        let (mut created, mut deleted) = (scene.ids(), self.scene.ids());

        created.sort_unstable();
        deleted.sort_unstable();

        let answer = Answer {
            created,
            deleted,
            changed: kept.all(&scene),
            warnings: Vec::new(),
            lines: lines::anew(&lines::of(&self.scene), &lines::of(&scene)),
        };

        self.scene = scene;
        self.kept = kept;
        self.next_id = next_id;
        self.key = key;
        self.done.clear();
        self.undone.clear();

        Ok(answer)
    }

    /// Every flow line of the scene as it is shown (#984), by what each runs from: answered
    /// during a drag too.
    #[must_use]
    pub fn lines(&self) -> Vec<crate::Line> {
        lines::of(&self.scene)
    }

    /// The scene as one document.
    ///
    /// # Errors
    /// A refusal during a drag: what it shows is no step yet.
    pub fn save(&self) -> Result<String, Refusal> {
        self.idle()?;

        Ok(document::save(
            &self.scene,
            self.next_id,
            self.key.as_deref(),
        ))
    }

    /// The occlusion bake's key (ADR 35): a hash of the scene's meshes, its modules' places and the neighbours shown,
    /// the same on every build, never of the document's text.
    ///
    /// # Errors
    /// A refusal during a drag: what it shows is no step yet.
    pub fn bake_key(&self) -> Result<String, Refusal> {
        self.idle()?;

        Ok(bake_key::of(&self.kept.all(&self.scene), &self.neighbours))
    }

    /// The document's key; none in one made before keys, which the core gives one (ADR 34).
    #[must_use]
    pub fn key(&self) -> Option<&str> {
        self.key.as_deref()
    }

    /// Gives a document without a key its key; one with a key keeps it.
    ///
    /// # Errors
    /// A blank key, or one past 64 characters.
    pub fn give_key(&mut self, key: &str) -> Result<(), Refusal> {
        if !document::keyed(key) {
            return Err(Refusal::of(Code::InvalidKey));
        }

        self.key.get_or_insert_with(|| key.to_owned());

        Ok(())
    }

    /// Takes the profile limits of the inverters without a type, which the host hands at load
    /// (ADR 34), in place of those handed before. They are not saved.
    pub fn hand(&mut self, profiles: BTreeMap<u32, Limits>) {
        self.profiles = profiles;
    }

    /// How many MPPT inputs inverter `device` has, from its type or else its profile; none where
    /// neither lists them.
    #[must_use]
    pub fn inputs(&self, device: u32) -> Option<usize> {
        strings::inputs(&self.scene, &self.profiles, device)
    }

    /// Every string as the core reads it (ADR 34): its count and plane typed, or its placed
    /// modules'.
    #[must_use]
    pub fn strings(&self) -> Vec<Wired> {
        strings::wired(&self.scene)
    }

    /// Where the plant's strings are over a limit its inverter types or the profiles handed give
    /// (ADR 34), as one list. It edits nothing, is no step, and answers during a drag too, the
    /// scene as last previewed.
    #[must_use]
    pub fn check(&self) -> Vec<Check> {
        checks::of(&self.scene, &self.profiles)
    }

    /// The scene compiled into `pv`'s plant input (ADR 34): its modules, strings and inverters as
    /// primitives, and what shades them.
    #[must_use]
    pub fn plant(&self) -> sunreye_pv::Plant {
        plant::of(&self.scene, &self.profiles, &self.neighbours)
    }

    /// Takes the buildings around the plant (ADR 33), in place of those handed before. They are
    /// not saved; a hidden one still shades and a deleted one does not.
    pub fn surround(&mut self, neighbours: Vec<Neighbour>) {
        self.neighbours = neighbours;
    }

    /// The plant's electrical results at `location` under `weather` and the horizon profile, if
    /// any (ADR 37): an instant's results under the scene's ids, its shade read off the shading
    /// table the engine keeps.
    /// It edits nothing, and answers during a drag too, the scene as last previewed.
    pub fn results(
        &mut self,
        location: Location,
        weather: &Weather,
        horizon: Option<&Horizon>,
    ) -> InstantResults {
        let plant = self.plant();
        let results = self.compiled_from(&plant).at(location, weather, horizon);

        InstantResults::of(&self.scene, &plant, &results)
    }

    /// The time slider's clear sky at `unix` over `location` (ADR 35): Ineichen and Perez's at sea
    /// level, still air at 20 °C, with no MPPT input capped, a profile's or a type's, since the
    /// browser reads no inverter profile; an AC rating still clips. It edits nothing.
    pub fn clear_results(
        &mut self,
        location: Location,
        unix: i64,
        horizon: Option<&Horizon>,
    ) -> InstantResults {
        let mut plant = self.plant();
        for inverter in &mut plant.inverters {
            inverter.limits = InverterLimits {
                max_input_voltage: None,
                inputs: None,
            };
        }
        // A window from nothing to anything and no current limit: tracked as an input with none.
        for micro in &mut plant.micro_inverters {
            micro.kind.inputs.fill(MicroInverterInput {
                mppt_min_voltage: 0.0,
                mppt_max_voltage: f64::INFINITY,
                start_voltage: 0.0,
                max_voltage: f64::INFINITY,
                max_current: f64::INFINITY,
            });
        }
        let weather = clear_weather(unix, location);
        let results = self.compiled_from(&plant).at(location, &weather, horizon);

        InstantResults::of(&self.scene, &plant, &results)
    }

    /// One of `shares` shares of the scene's shading table (ADR 37, #1009), from 0: what a Web
    /// Worker traces of it, every `shares`th node of the sky. The share is read off the table
    /// the engine keeps where that is the scene's, and traced otherwise, keeping what the kept
    /// table holds of each module; the engine's own table stays as it was. The shares of one
    /// count, one after the other, are the table [`Self::keep`] takes. None once the share
    /// traced more than `at_most` cells.
    ///
    /// # Errors
    /// `invalid_number` for a share that is none of `shares`.
    pub fn trace_part(
        &mut self,
        share: usize,
        shares: usize,
        at_most: usize,
    ) -> Result<Option<TablePart>, Refusal> {
        let share = Share::new(share, shares).ok_or(Refusal::of(Code::InvalidNumber))?;
        let plant = self.plant();

        Ok(self.compiled_from(&plant).trace_part(share, at_most))
    }

    /// The shading table the engine keeps, as the browser stores it between sessions (ADR 37,
    /// #999); empty before a run.
    #[must_use]
    pub fn kept_table(&self) -> Vec<u8> {
        self.plan.as_ref().map(Plan::kept_table).unwrap_or_default()
    }

    /// Each unit's year of the engine's last runs, as the browser stores them; empty before a
    /// run.
    #[must_use]
    pub fn kept_years(&self) -> Vec<u8> {
        self.plan.as_ref().map(Plan::kept_years).unwrap_or_default()
    }

    /// Takes the table and years an engine of the same build kept on this scene, so a run with
    /// nothing changed computes nothing afresh: the table only where it was traced from what
    /// shading reads of this scene. Whether it took both.
    pub fn keep(&mut self, table: &[u8], years: &[u8]) -> bool {
        let plant = self.plant();
        self.compiled_from(&plant).keep(table, years)
    }

    /// The plant's year's run (ADR 37): a year's results under the scene's ids. It edits nothing,
    /// and answers during a drag too, the scene as last previewed.
    ///
    /// # Errors
    /// A refusal naming what the run is given that the scene lacks or that is no number.
    pub fn year(&mut self, run: &YearRun) -> Result<YearResults, Refusal> {
        let samples = run.samples()?;
        let plant = self.plant();
        let given = run.given(&self.scene, &plant)?;
        let plan = self.compiled_from(&plant);
        let year = plan.year(run.location(), &given, &samples, run.weather.step);

        Ok(YearResults::of(&self.scene, &plant, &year, run.warranty))
    }

    /// The plant's year's run over the UTC `months` of `run` alone (ADR 37, #999): what a Web
    /// Worker answers, to be merged with the others' by [`Self::merge_years`]. It keeps what it
    /// computed as a whole run does, each month's run under its own hash.
    ///
    /// # Errors
    /// As [`Self::year`], and `invalid_number` for a month past December.
    pub fn year_part(&mut self, run: &YearRun, months: &[u8]) -> Result<YearPart, Refusal> {
        let samples = parts::samples_in(run, months)?;
        let plant = self.plant();
        let given = run.given(&self.scene, &plant)?;
        let plan = self.compiled_from(&plant);
        let year = plan.year(run.location(), &given, &samples, run.weather.step);

        Ok(YearPart::new(months.to_vec(), year))
    }

    /// The year `parts` make together under the scene's ids, with each year's yield by
    /// `warranty`: the same to the bit as [`Self::year`] over all their months (ADR 37, #999).
    ///
    /// # Errors
    /// `invalid_number` without a part.
    pub fn merge_years(
        &self,
        parts: &[YearPart],
        warranty: Option<Lifetime>,
    ) -> Result<YearResults, Refusal> {
        parts::merged(&self.scene, &self.plant(), parts, warranty)
    }

    /// Every roof face's irradiance map (ADR 37) under the scene's shading and the neighbours
    /// handed. It edits nothing, needs no modules, and answers during a drag too, the scene as
    /// last previewed.
    ///
    /// # Errors
    /// `invalid_number` for weather or a horizon of another shape.
    pub fn maps(&self, run: &MapRun) -> Result<Maps, Refusal> {
        maps::of(&self.scene, &self.plant().occluders, run)
    }

    /// What the scene closes of the sky seen from the module or roof face `id` (ADR 37, #1002):
    /// the shading table's grid, node by node. It edits nothing, is no undo step, and answers
    /// during a drag too, the scene as last previewed.
    ///
    /// # Errors
    /// `unknown_id` for an id that is no element, `wrong_kind` for one that is no module or face.
    pub fn silhouette(&self, id: Id) -> Result<Silhouette, Refusal> {
        silhouette::of(&self.scene, &self.plant(), id)
    }

    /// The plan of `plant`, keeping the last one's shading table and sky views.
    fn compiled_from(&mut self, plant: &sunreye_pv::Plant) -> &mut Plan {
        let plan = self
            .plan
            .take()
            .map_or_else(|| Plan::compile(plant), |kept| kept.recompile(plant));

        self.plan.insert(plan)
    }

    /// The devices' inverter and battery types, as the document carries them.
    #[must_use]
    pub fn types(&self) -> DeviceTypes {
        DeviceTypes {
            inverter_types: self.scene.inverter_types.clone(),
            battery_types: self.scene.battery_types.clone(),
        }
    }

    /// Runs one operation as one step.
    ///
    /// # Errors
    /// A refusal, with the scene and the id counter as before.
    pub fn apply(&mut self, operation: &Operation) -> Result<Answer, Refusal> {
        self.idle()?;

        let (scene, next_id, warnings) = ran(
            operation,
            &self.scene,
            (self.next_id, &self.profiles),
            false,
        )?;
        let kept = Kept::after(&[(&self.scene, &self.kept)], &scene);
        let answer = Answer {
            warnings,
            ..kept::between((&self.scene, &self.kept), (&scene, &kept))
        };

        self.step(scene, kept);
        self.next_id = next_id;

        Ok(answer)
    }

    /// Begins a drag of `operation` and shows it, answering as the operation does.
    ///
    /// # Errors
    /// A refusal, with no drag begun.
    pub fn begin(&mut self, operation: &Operation) -> Result<Answer, Refusal> {
        self.idle()?;
        self.drag = Some(Drag {
            operation: mem::discriminant(operation),
            scene: self.scene.clone(),
            kept: self.kept.clone(),
            next_id: self.next_id,
            left_out: BTreeSet::new(),
        });

        let answer = self.preview(operation);

        if answer.is_err() {
            self.drag = None;
        }

        answer
    }

    /// Shows the drag's operation with new arguments, run on the scene from before the drag. The
    /// answer is what changed since the scene last shown.
    ///
    /// # Errors
    /// A refusal, with the last valid preview still shown and the drag still running.
    pub fn preview(&mut self, operation: &Operation) -> Result<Answer, Refusal> {
        let drag = self.drag.as_ref().ok_or(Refusal::of(Code::NoDrag))?;

        if mem::discriminant(operation) != drag.operation {
            return Err(Refusal::of(Code::OtherOperation));
        }

        let (scene, next_id, warnings) =
            ran(operation, &drag.scene, (drag.next_id, &self.profiles), true)?;
        let sources = [(&self.scene, &self.kept), (&drag.scene, &drag.kept)];
        let kept = Kept::after(&sources, &scene);
        let answer = Answer {
            warnings,
            ..kept::between((&self.scene, &self.kept), (&scene, &kept))
        };
        let left_out = left_out(
            (&drag.scene, &drag.kept),
            (&scene, &kept),
            &operation.moves(),
        );

        self.scene = scene;
        self.kept = kept;
        // A larger preview before this one showed ids this one may not reach.
        self.next_id = self.next_id.max(next_id);

        if let Some(drag) = self.drag.as_mut() {
            drag.left_out = left_out;
        }

        Ok(answer)
    }

    /// Ends the drag with the scene as last previewed, as one step. Nothing changes, so the
    /// answer is empty.
    ///
    /// # Errors
    /// A refusal where no drag is running.
    pub fn commit(&mut self) -> Result<Answer, Refusal> {
        let drag = self.drag.take().ok_or(Refusal::of(Code::NoDrag))?;
        let scene = mem::replace(&mut self.scene, drag.scene);
        let kept = mem::take(&mut self.kept);

        self.step(scene, kept);

        Ok(Answer::default())
    }

    /// Ends the drag with the scene as before it began. The id counter stays: a host was shown
    /// the drag's ids.
    ///
    /// # Errors
    /// A refusal where no drag is running.
    pub fn cancel(&mut self) -> Result<Answer, Refusal> {
        let drag = self.drag.take().ok_or(Refusal::of(Code::NoDrag))?;
        let answer = kept::between((&self.scene, &self.kept), (&drag.scene, &drag.kept));

        self.scene = drag.scene;
        self.kept = drag.kept;

        Ok(answer)
    }

    /// Takes back the last step; the id counter stays.
    ///
    /// # Errors
    /// A refusal where no step is left, or during a drag.
    pub fn undo(&mut self) -> Result<Answer, Refusal> {
        self.idle()?;

        let scene = self
            .done
            .pop_back()
            .ok_or(Refusal::of(Code::NothingToUndo))?;
        let answer = self.restore(&scene);

        self.undone.push(mem::replace(&mut self.scene, scene));

        Ok(answer)
    }

    /// Gives the last step taken back again.
    ///
    /// # Errors
    /// A refusal where no step is left, or during a drag.
    pub fn redo(&mut self) -> Result<Answer, Refusal> {
        self.idle()?;

        let scene = self.undone.pop().ok_or(Refusal::of(Code::NothingToRedo))?;
        let answer = self.restore(&scene);

        self.done.push_back(mem::replace(&mut self.scene, scene));

        Ok(answer)
    }

    /// Keeps the meshes of `scene`, about to be made current again, and answers what changes.
    fn restore(&mut self, scene: &Scene) -> Answer {
        let kept = Kept::after(&[(&self.scene, &self.kept)], scene);
        let answer = kept::between((&self.scene, &self.kept), (scene, &kept));

        self.kept = kept;

        answer
    }

    /// Makes `scene`, drawn as `kept`, current as one step.
    fn step(&mut self, scene: Scene, kept: Kept) {
        self.kept = kept;
        self.done.push_back(mem::replace(&mut self.scene, scene));
        self.undone.clear();

        if self.done.len() > STEPS {
            self.done.pop_front();
        }
    }

    /// The current meshes and derived values of `ids` and of what they are made of.
    ///
    /// # Errors
    /// A refusal naming every id the scene does not have, or during a drag.
    pub fn read(&self, ids: &[Id]) -> Result<Reading, Refusal> {
        self.idle()?;

        reading::of(&self.scene, ids)
    }

    /// The smallest rectangle around the points of `ids`, buildings, parts or points, to place
    /// a ready roof on (ADR 35). It changes nothing.
    ///
    /// # Errors
    /// Refused during a drag, for an id that is none of those, and where they bound no area.
    pub fn rectangle(&self, ids: &[Id]) -> Result<Rectangle, Refusal> {
        self.idle()?;

        let places = selection::places(&self.scene, ids)?;

        rectangle::around(&places).ok_or_else(|| Refusal {
            code: Code::NoOutline,
            ids: ids.to_vec(),
        })
    }

    /// The nearest roof face or wall `ray` strikes, and where; on a wall the wall spot. What
    /// lies in front blocks. It edits nothing and is no step, and answers during a drag too.
    ///
    /// # Errors
    /// A ray with a number that is not finite, or with no direction.
    pub fn pick(&self, ray: &Ray) -> Result<Option<Hit>, Refusal> {
        pick::struck(&self.scene, &self.kept, ray, self.left_out())
    }

    /// The points and edges within `reach` of a place on a level, the snap candidates, each
    /// nearest first. It edits nothing and is no step, and answers during a drag too.
    ///
    /// # Errors
    /// A number that is not finite, a radius under zero, or a level on no roof face.
    pub fn nearby(&self, reach: &Reach) -> Result<Nearby, Refusal> {
        nearby::around(&self.scene, reach, self.left_out())
    }

    /// Every element of the scene by id: its kind, building and part, and each part's standing.
    /// It edits nothing and is no step, and answers during a drag too, the scene as last
    /// previewed, leaving nothing out.
    #[must_use]
    pub fn elements(&self) -> Vec<Element> {
        elements::listed(&self.scene)
    }

    /// The roof of the roof face `face` no module may lie on (ADR 35), as triangles, each
    /// corner x, y, z: outside its setback, round the wall lines of the parts on it, and under
    /// its roof items. It edits nothing and is no step.
    ///
    /// # Errors
    /// Refused during a drag, and for an id that is no roof face.
    pub fn kept_free(&self, face: Id) -> Result<Vec<[[f64; 3]; 3]>, Refusal> {
        self.idle()?;

        modules::kept_free(&self.scene, face)
    }

    /// Where a tap in Lay row at `landing` would lay its module (ADR 31, #966), by Lay row's own
    /// snap, and why it would not fit there. It edits nothing and is no step.
    ///
    /// # Errors
    /// Refused during a drag, for a number that is not finite, an id that is no roof face, and a
    /// face that lays no module type.
    pub fn landing(&self, landing: &crate::Landing) -> Result<crate::Landed, Refusal> {
        self.idle()?;

        crate::landing::landed(&self.scene, landing)
    }

    /// How many of the modules or micro-inverters a Wire drag crossed fit what they would be
    /// wired into (ADR 31 *The chip*, #1024), with their count, cold voltage and limit. It edits
    /// nothing and is no step.
    ///
    /// # Errors
    /// Refused during a drag.
    pub fn fit(&self, fitting: &crate::Fitting) -> Result<crate::Fit, Refusal> {
        self.idle()?;

        Ok(crate::fit::fitted(
            &self.scene,
            Some(&self.profiles),
            fitting,
        ))
    }

    /// The modules and rack fields that need a new place (ADR 31, 35): off their face, across
    /// its setback, or over a roof item or a module of a lower id; a rack field's modules are
    /// named by it. A Save is refused while any does. It edits nothing
    /// and is no step.
    ///
    /// # Errors
    /// Refused during a drag.
    pub fn unplaced(&self) -> Result<Vec<Id>, Refusal> {
        self.idle()?;

        let placed: Vec<Id> = elements::listed(&self.scene)
            .into_iter()
            .filter(|element| matches!(element.kind, crate::Kind::Module | crate::Kind::RackField))
            .map(|element| element.id)
            .collect();
        let reading = reading::of(&self.scene, &placed)?;
        let racks: Vec<Id> = placed
            .iter()
            .copied()
            .filter(|id| matches!(reading.derived.get(id), Some(Derived::RackField { .. })))
            .collect();

        // A rack field is named, not its modules, which stand by it.
        Ok(placed
            .into_iter()
            .filter(|id| match reading.derived.get(id) {
                Some(Derived::Module {
                    needs_new_place,
                    field,
                    ..
                }) => *needs_new_place && !racks.contains(field),
                Some(Derived::RackField {
                    needs_new_place, ..
                }) => *needs_new_place,
                _ => false,
            })
            .collect())
    }

    /// What the scene shades with (ADR 35): the faces and solids handed to the `pv` crate.
    ///
    /// # Errors
    /// A refusal during a drag: what it shows is no step yet.
    pub fn shading(&self) -> Result<Shading, Refusal> {
        self.idle()?;

        Ok(shading::of(&self.scene))
    }

    /// What a drag leaves out of `pick` and `nearby`; none without a drag.
    fn left_out(&self) -> &BTreeSet<Id> {
        static NONE: BTreeSet<Id> = BTreeSet::new();

        self.drag.as_ref().map_or(&NONE, |drag| &drag.left_out)
    }

    /// The kept meshes, and a fresh build of the same scene's.
    #[cfg(test)]
    pub(crate) fn kept(&self) -> Reading {
        self.kept.all(&self.scene)
    }

    #[cfg(test)]
    pub(crate) fn fresh(&self) -> Reading {
        Kept::of(&self.scene).all(&self.scene)
    }

    /// Refuses during a drag: only its preview, commit and cancel are taken then, and the reads
    /// `pick`, `nearby` and `elements`.
    const fn idle(&self) -> Result<(), Refusal> {
        if self.drag.is_some() {
            Err(Refusal::of(Code::DragRunning))
        } else {
            Ok(())
        }
    }
}

/// `scene` and its id counter after `operation`, and what it warned of; `dragged` where it is a
/// drag's preview. `profiles` are the limits the host handed.
fn ran(
    operation: &Operation,
    before: &Scene,
    (next_id, profiles): (u64, &BTreeMap<u32, Limits>),
    dragged: bool,
) -> Result<(Scene, u64, Vec<Warning>), Refusal> {
    let (mut scene, mut next_id) = (before.clone(), next_id);
    let mut draft = Draft::new(&mut scene, &mut next_id)
        .dragged(dragged)
        .handed(profiles);

    operation.run(&mut draft)?;

    let warnings = draft.warnings();

    modules::settle::settled(before, &mut scene);
    scene.forget_lost_notes();
    strings::forget_lost_modules(&mut scene);
    devices::forget_lost_modules(&mut scene);
    ac_circuits::forget_lost_micro_inverters(&mut scene);
    ground::settled(Some(before), &mut scene);

    Ok((scene, next_id, warnings))
}

/// What a drag from `began` to `shown` moves, as `moves` names them, its ids and what they are
/// made of, so that nothing snaps to it; and what it drew, and what it moved or reshaped beyond
/// what it names: a moved point's edges. Not what only a value changed of, as the face a dormer
/// stands on.
fn left_out(began: (&Scene, &Kept), shown: (&Scene, &Kept), moves: &[Id]) -> BTreeSet<Id> {
    let (scene, kept) = shown;
    let held = scene.ids();
    let named = moves.iter().filter(|id| held.contains(id));
    let mut out = BTreeSet::new();

    for &id in named {
        // A building is read as it is kept; anything else afresh, once per preview.
        let made_of = kept.drawn(id).map_or_else(
            || reading::of(scene, &[id]).unwrap_or_default(),
            |drawn| drawn.reading.clone(),
        );

        out.extend(made_of.meshes.keys().chain(made_of.derived.keys()));
    }

    let since = kept::between(began, shown);
    let placed = since
        .changed
        .derived
        .iter()
        .filter(|(_, value)| matches!(value, Derived::Point { .. } | Derived::Edge { .. }));

    out.extend(
        since
            .created
            .iter()
            .chain(since.changed.meshes.keys())
            .chain(placed.map(|(id, _)| id)),
    );

    out
}
