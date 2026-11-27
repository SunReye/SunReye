use std::collections::{BTreeSet, VecDeque};
use std::mem::{self, Discriminant};

use crate::draft::Draft;
use crate::ops::selection;
use crate::rectangle::{self, Rectangle};
use crate::scene::Scene;
use crate::{
    Answer, Code, Derived, Hit, Id, Nearby, Operation, Ray, Reach, Reading, Refusal, Warning,
    document, nearby, pick, reading,
};

/// The steps undo keeps (ADR 31).
const STEPS: usize = 200;

/// One scene, its id counter and its undo history. Every call either goes through whole or is refused and leaves
/// the scene as it was.
#[derive(Debug)]
pub struct Engine {
    scene: Scene,
    /// Only rises, past every id an answer named; outside the scene so that no snapshot of the
    /// scene can take it back.
    next_id: u64,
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
    /// Where each preview counts from, so that what a drag draws keeps its ids (ADR 31).
    next_id: u64,
    /// What the operation last shown moves, as it names them.
    moves: Vec<Id>,
}

impl Default for Engine {
    fn default() -> Self {
        Self {
            scene: Scene::default(),
            next_id: 1,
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

        let (scene, next_id) = document::load(document)?;
        let (mut created, mut deleted) = (scene.ids(), self.scene.ids());

        created.sort_unstable();
        deleted.sort_unstable();

        let answer = Answer {
            created,
            deleted,
            changed: reading::all(&scene),
            warnings: Vec::new(),
        };

        self.scene = scene;
        self.next_id = next_id;
        self.done.clear();
        self.undone.clear();

        Ok(answer)
    }

    /// The scene as one document.
    ///
    /// # Errors
    /// A refusal during a drag: what it shows is no step yet.
    pub fn save(&self) -> Result<String, Refusal> {
        self.idle()?;

        Ok(document::save(&self.scene, self.next_id))
    }

    /// Runs one operation as one step.
    ///
    /// # Errors
    /// A refusal, with the scene and the id counter as before.
    pub fn apply(&mut self, operation: &Operation) -> Result<Answer, Refusal> {
        self.idle()?;

        let (scene, next_id, warnings) = ran(operation, &self.scene, self.next_id)?;
        let answer = Answer {
            warnings,
            ..reading::between(&self.scene, &scene)
        };

        self.step(scene);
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
            next_id: self.next_id,
            moves: Vec::new(),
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

        let (scene, next_id, warnings) = ran(operation, &drag.scene, drag.next_id)?;
        let answer = Answer {
            warnings,
            ..reading::between(&self.scene, &scene)
        };

        self.scene = scene;
        // A larger preview before this one showed ids this one may not reach.
        self.next_id = self.next_id.max(next_id);

        if let Some(drag) = self.drag.as_mut() {
            drag.moves = operation.moves();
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

        self.step(scene);

        Ok(Answer::default())
    }

    /// Ends the drag with the scene as before it began. The id counter stays: a host was shown
    /// the drag's ids.
    ///
    /// # Errors
    /// A refusal where no drag is running.
    pub fn cancel(&mut self) -> Result<Answer, Refusal> {
        let drag = self.drag.take().ok_or(Refusal::of(Code::NoDrag))?;
        let answer = reading::between(&self.scene, &drag.scene);

        self.scene = drag.scene;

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
        let answer = reading::between(&self.scene, &scene);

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
        let answer = reading::between(&self.scene, &scene);

        self.done.push_back(mem::replace(&mut self.scene, scene));

        Ok(answer)
    }

    /// Makes `scene` current as one step.
    fn step(&mut self, scene: Scene) {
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
        pick::struck(&self.scene, ray, &self.left_out())
    }

    /// The points and edges within `reach` of a place on a level, the snap candidates, each
    /// nearest first. It edits nothing and is no step, and answers during a drag too.
    ///
    /// # Errors
    /// A number that is not finite, a radius under zero, or a level on no roof face.
    pub fn nearby(&self, reach: &Reach) -> Result<Nearby, Refusal> {
        nearby::around(&self.scene, reach, &self.left_out())
    }

    /// What a drag moves, its ids and what they are made of, so that nothing snaps to it; none
    /// without a drag.
    fn left_out(&self) -> BTreeSet<Id> {
        let Some(drag) = &self.drag else {
            return BTreeSet::new();
        };
        let held = self.scene.ids();
        let named: Vec<Id> = drag
            .moves
            .iter()
            .filter(|id| held.contains(id))
            .copied()
            .collect();
        let made_of = reading::of(&self.scene, &named).unwrap_or_default();
        // What the drag drew, and what it moved or reshaped beyond what it names: a moved
        // point's edges. Not what only a value changed of, as the face a dormer stands on.
        let since = reading::between(&drag.scene, &self.scene);
        let placed = since
            .changed
            .derived
            .iter()
            .filter(|(_, value)| matches!(value, Derived::Point { .. } | Derived::Edge { .. }));

        made_of
            .meshes
            .keys()
            .chain(made_of.derived.keys())
            .chain(&since.created)
            .chain(since.changed.meshes.keys())
            .chain(placed.map(|(id, _)| id))
            .copied()
            .collect()
    }

    /// Refuses during a drag: only its preview, commit and cancel are taken then, and the reads
    /// `pick` and `nearby`.
    const fn idle(&self) -> Result<(), Refusal> {
        if self.drag.is_some() {
            Err(Refusal::of(Code::DragRunning))
        } else {
            Ok(())
        }
    }
}

/// `scene` and its id counter after `operation`, and what it warned of.
fn ran(
    operation: &Operation,
    scene: &Scene,
    next_id: u64,
) -> Result<(Scene, u64, Vec<Warning>), Refusal> {
    let (mut scene, mut next_id) = (scene.clone(), next_id);
    let mut draft = Draft::new(&mut scene, &mut next_id);

    operation.run(&mut draft)?;

    let warnings = draft.warnings();

    Ok((scene, next_id, warnings))
}
