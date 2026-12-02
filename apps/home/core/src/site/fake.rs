//! The state's service for tests: it answers the recorded samples and reports each request.

use std::sync::mpsc;
use std::sync::{Mutex, MutexGuard, PoisonError};

use crate::profiles::Fetch;

pub const SCHLOSSPLATZ: &[u8] =
    include_bytes!("../../../../../crates/site/samples/dop20/schlossplatz.jpg");
pub const OUTSIDE: &[u8] = include_bytes!("../../../../../crates/site/samples/dop20/outside.jpg");
pub const SERVICE_ERROR: &[u8] =
    include_bytes!("../../../../../crates/site/samples/dop20/service-error.xml");

fn held<T>(lock: &Mutex<T>) -> MutexGuard<'_, T> {
    lock.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Answers the 100 m sample unless told otherwise, and keeps every URL it was asked for.
#[derive(Debug)]
pub struct Fake {
    urls: Mutex<Vec<String>>,
    answer: Mutex<Result<Vec<u8>, String>>,
    /// While set, a request waits here for the test to let it go.
    gate: Mutex<Option<mpsc::Receiver<()>>>,
}

impl Fake {
    #[must_use]
    pub fn new() -> Self {
        Self {
            urls: Mutex::default(),
            answer: Mutex::new(Ok(SCHLOSSPLATZ.to_vec())),
            gate: Mutex::default(),
        }
    }

    /// Every URL asked for, oldest first.
    pub fn urls(&self) -> Vec<String> {
        held(&self.urls).clone()
    }

    /// Answers every request from now on with `answer`.
    pub fn answer(&self, answer: Result<Vec<u8>, String>) {
        *held(&self.answer) = answer;
    }

    /// Holds the next request until the returned sender sends.
    pub fn hold(&self) -> mpsc::Sender<()> {
        let (release, gate) = mpsc::channel();
        *held(&self.gate) = Some(gate);
        release
    }
}

impl Fetch for Fake {
    fn get(&self, url: &str) -> Result<Vec<u8>, String> {
        held(&self.urls).push(url.to_owned());
        let gate = held(&self.gate).take();
        if let Some(gate) = gate {
            gate.recv().ok();
        }
        held(&self.answer).clone()
    }
}
