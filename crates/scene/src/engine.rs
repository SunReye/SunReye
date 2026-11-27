use crate::draft::Draft;
use crate::scene::Scene;
use crate::{Answer, Id, Operation, Reading, Refusal, document, reading};

/// One scene and its id counter. Every call either goes through whole or is refused and leaves
/// the scene as it was.
#[derive(Debug)]
pub struct Engine {
    scene: Scene,
    /// Only rises; outside the scene so that no snapshot of the scene can take it back.
    next_id: u64,
}

impl Default for Engine {
    fn default() -> Self {
        Self {
            scene: Scene::default(),
            next_id: 1,
        }
    }
}

impl Engine {
    /// Replaces the scene and the id counter with a saved document's.
    ///
    /// # Errors
    /// A refusal where the document is of another format version, has an unknown field or does
    /// not hold together.
    pub fn load(&mut self, document: &str) -> Result<Answer, Refusal> {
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

        Ok(answer)
    }

    /// The scene as one document.
    #[must_use]
    pub fn save(&self) -> String {
        document::save(&self.scene, self.next_id)
    }

    /// Runs one operation.
    ///
    /// # Errors
    /// A refusal, with the scene and the id counter as before.
    pub fn apply(&mut self, operation: &Operation) -> Result<Answer, Refusal> {
        let mut scene = self.scene.clone();
        let mut next_id = self.next_id;

        operation.run(&mut Draft::new(&mut scene, &mut next_id))?;

        let answer = reading::between(&self.scene, &scene);

        self.scene = scene;
        self.next_id = next_id;

        Ok(answer)
    }

    /// The current meshes and derived values of `ids` and of what they are made of.
    ///
    /// # Errors
    /// A refusal naming every id the scene does not have.
    pub fn read(&self, ids: &[Id]) -> Result<Reading, Refusal> {
        reading::of(&self.scene, ids)
    }
}
