use std::iter::Peekable;

use serde::Deserialize;
use sunreye_pv::{Unwired, cut_strings};

use super::lay_row::Target;
use crate::devices::{self, Kind};
use crate::draft::Draft;
use crate::modules::Side;
use crate::modules::held::{self, Holder, Holding};
use crate::modules::serpentine::serpentine;
use crate::roof::Roofs;
use crate::scene::Scene;
use crate::strings::{self, PvString};
use crate::{Code, Id, Refusal, modules};

/// Wires a roof face's unwired modules into new strings at once (ADR 31, ADR 35).
///
/// Each field on it apart, in a serpentine, cut by `pv` over the free inputs of the first inverter
/// that lists its inputs; without one, into one string on no input. It never changes a wired module
/// or one under a micro-inverter. An optimizer's modules follow its first in the serpentine and go
/// into one string whole: a string the cut leaves no room in for one ends short, and passes it to
/// the next (ADR 34).
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AutoString {
    /// A roof face; with `side`, a balcony.
    pub face: Id,
    /// The side of the balcony's railing wired.
    #[serde(default)]
    pub side: Option<Side>,
}

/// One field's unwired modules in wiring order, and the type they are of.
struct Run {
    module_type: Id,
    modules: Vec<Id>,
}

impl AutoString {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let target = Target::of(self.face, self.side);
        let runs = Self::runs(draft.scene, target)?;
        let refuse = |code| Refusal {
            code,
            ids: vec![target.element()],
        };

        if runs.is_empty() {
            return Err(refuse(Code::NoUnwiredModule));
        }

        let Some((device, limits)) = strings::first_inverter(draft.scene, draft.limits()) else {
            for run in runs {
                strung(draft, &run, None, run.modules.clone());
            }

            return Ok(());
        };
        let groups: Vec<Unwired> = runs
            .iter()
            .map(|run| Unwired {
                count: run.modules.len(),
                module: modules::datasheet(&draft.scene.module_types, run.module_type)
                    .map(sunreye_catalogue::modules::Datasheet::model),
            })
            .collect();
        let busy = strings::inputs_taken(draft.scene, device);
        let cuts = cut_strings(&groups, &limits, &busy);

        if cuts.iter().all(|cut| cut.strings.is_empty()) {
            return Err(refuse(Code::NoFreeInput));
        }

        for (run, cut) in runs.iter().zip(cuts) {
            let mut left = devices::units(draft.scene, &run.modules)
                .into_iter()
                .peekable();

            for made in &cut.strings {
                let modules = taken(&mut left, made.modules);

                strung(draft, run, Some((device, made.input)), modules);
            }

            left_over(draft, cut.strings.is_empty(), left.flatten().collect());
        }

        Ok(())
    }

    /// Each field on the target that holds unwired modules, as a run for each plane its modules
    /// stand on.
    fn runs(scene: &Scene, target: Target) -> Result<Vec<Run>, Refusal> {
        let runs = Self::holdings(scene, target)?
            .into_iter()
            .flat_map(|holding| {
                let unwired = unwired(scene, holding);

                by_plane(holding, unwired)
                    .into_iter()
                    .map(move |group| run(scene, holding, &group))
            });

        Ok(runs.filter(|run| !run.modules.is_empty()).collect())
    }

    /// What the target names holds: a rack field itself, else the fields on a roof face or a
    /// railing side.
    fn holdings(scene: &Scene, target: Target) -> Result<Vec<Holding<'_>>, Refusal> {
        if let Target::Face(id) = target {
            let rack = held::holdings(scene).find(
                |holding| matches!(holding.holder, Holder::Rack { id: own, .. } if own == id),
            );

            if let Some(rack) = rack {
                return Ok(vec![rack]);
            }
        }

        let (at, carrier) = target.located(scene)?;
        let building = scene
            .buildings
            .get(at)
            .ok_or(Refusal::of(Code::UnknownId))?;

        Ok(held::of(building, &scene.module_types)
            .filter(|holding| holding.lies_on(carrier))
            .collect())
    }
}

/// The modules of `holding` in no string or micro-inverter, in serpentine order.
fn unwired(scene: &Scene, holding: Holding<'_>) -> Vec<Id> {
    serpentine(holding, |module| {
        strings::of(scene, module).is_none()
            && devices::of(scene, Kind::MicroInverter, module).is_none()
    })
}

/// `unwired` split by the plane each lies on, in the order the planes first appear: no string
/// spans two planes (ADR 35), as a back to back rack field's two sides do.
fn by_plane(holding: Holding<'_>, unwired: Vec<Id>) -> Vec<Vec<Id>> {
    let Some(laid) = holding.laid(&mut Roofs::default()) else {
        return vec![unwired];
    };
    let planes: Vec<_> = holding
        .modules()
        .map(|module| (module.id, module.plane(laid.lay())))
        .collect();

    grouped(unwired, &planes)
}

/// `ids` in groups of one plane among `planes`, the first plane's first.
fn grouped(ids: Vec<Id>, planes: &[(Id, (f64, f64))]) -> Vec<Vec<Id>> {
    let mut groups: Vec<((f64, f64), Vec<Id>)> = Vec::new();

    for id in ids {
        let plane = planes
            .iter()
            .find(|(own, _)| *own == id)
            .map(|&(_, plane)| plane)
            .unwrap_or_default();

        match groups.iter_mut().find(|(own, _)| *own == plane) {
            Some((_, group)) => group.push(id),
            None => groups.push((plane, vec![id])),
        }
    }

    groups.into_iter().map(|(_, group)| group).collect()
}

/// The run of `holding`'s `group` of unwired modules, its optimizers' modules whole.
fn run(scene: &Scene, holding: Holding<'_>, group: &[Id]) -> Run {
    // An optimizer reaching past this group's modules is not this run's to wire.
    let whole = |module: &Id| {
        devices::of(scene, Kind::Optimizer, *module)
            .is_none_or(|held| held.modules.iter().all(|one| group.contains(one)))
    };

    Run {
        module_type: holding.module_type,
        modules: devices::together(scene, group)
            .into_iter()
            .filter(whole)
            .collect(),
    }
}

/// The modules of the next of `units` that `room` modules hold, each unit whole.
fn taken(units: &mut Peekable<impl Iterator<Item = Vec<Id>>>, room: usize) -> Vec<Id> {
    let mut modules: Vec<Id> = Vec::new();

    while let Some(unit) = units.next_if(|unit| modules.len() + unit.len() <= room) {
        modules.extend(unit);
    }

    modules
}

/// Warns of the modules `left` in no string: no input reached their field, where `unreached`,
/// else no cut of equal strings holds them.
fn left_over(draft: &mut Draft<'_>, unreached: bool, left: Vec<Id>) {
    let code = if unreached {
        Code::NoFreeInput
    } else {
        Code::NoEqualCut
    };

    if !left.is_empty() {
        draft.warn(code, left);
    }
}

/// A new string of `modules` of `run`'s type, on `input` of a device or on none.
fn strung(draft: &mut Draft<'_>, run: &Run, input: Option<(u32, u32)>, modules: Vec<Id>) {
    let id = draft.id();
    let name = strings::unused_name(draft.scene);

    draft.scene.strings.push(PvString {
        device: input.map(|(device, _)| device),
        input: input.map(|(_, input)| input),
        module_type: Some(run.module_type),
        modules,
        ..PvString::new(id, name)
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn modules_are_grouped_by_plane_each_keeping_its_order() {
        let planes = [
            (Id(1), (15.0, 0.0)),
            (Id(2), (15.0, 0.0)),
            (Id(3), (15.0, 180.0)),
            (Id(4), (15.0, 180.0)),
        ];

        assert_eq!(
            grouped(vec![Id(2), Id(1), Id(4), Id(3)], &planes),
            [vec![Id(2), Id(1)], vec![Id(4), Id(3)]]
        );
        assert_eq!(
            grouped(vec![Id(3), Id(1), Id(4)], &planes),
            [vec![Id(3), Id(4)], vec![Id(1)]]
        );
    }
}
