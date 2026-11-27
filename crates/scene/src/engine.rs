use std::collections::VecDeque;
use std::mem::{self, Discriminant};

use crate::draft::Draft;
use crate::ops::selection;
use crate::rectangle::{self, Rectangle};
use crate::scene::Scene;
use crate::{Answer, Code, Id, Operation, Reading, Refusal, Warning, document, reading};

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

    /// Refuses during a drag: only its preview, commit and cancel are taken then.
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
