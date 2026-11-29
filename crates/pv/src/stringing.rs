//! String cutting (ADR 34): ordered groups of unwired modules, each with its module type, cut
//! into as few new strings on an inverter's free MPPT inputs as the inverter's limits allow.
//! Serpentine ordering and face ordering belong to the scene engine; this module takes plain data.

use crate::{InverterLimits, ModuleType, longest_string};

/// One group of unwired modules to cut into strings: how many, and their module type where known.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Unwired {
    pub count: usize,
    pub module: Option<ModuleType>,
}

/// One string produced by cutting: its MPPT input from 1 and how many modules it holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CutString {
    pub input: u32,
    pub modules: usize,
}

/// One group's cut: its new strings in order, and how many modules stayed unwired.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cut {
    pub strings: Vec<CutString>,
    pub left: usize,
}

/// An MPPT input that carries no string, and what it takes: the most modules in series and how
/// many strings in parallel, `usize::MAX` for no limit.
#[derive(Debug, Clone, Copy)]
struct Free {
    input: u32,
    most: usize,
    parallel: usize,
}

/// One string on each of the fewest inputs that hold `count` between them, each no longer than its
/// own input takes and as even as that allows; none where the inputs do not hold them.
fn alone(count: usize, free: &[Free]) -> Option<Vec<CutString>> {
    // The roomiest inputs first: the fewest strings.
    let mut roomy: Vec<usize> = (0..free.len()).collect();
    roomy.sort_by_key(|at| std::cmp::Reverse(free.get(*at).map_or(0, |f| f.most)));
    let mut held = 0_usize;
    let enough = roomy.iter().position(|at| {
        held = held.saturating_add(free.get(*at).map_or(0, |f| f.most));
        held >= count
    })?;
    let used = roomy.get(..=enough).unwrap_or_default();
    // The tightest input first: what it cannot take, the roomier ones share.
    let mut tightest: Vec<usize> = (0..free.len()).filter(|at| used.contains(at)).collect();
    tightest.sort_by_key(|at| free.get(*at).map_or(0, |f| f.most));
    let mut lengths = vec![0; free.len()];
    let mut rest = count;
    for (i, at) in tightest.iter().enumerate() {
        let most = free.get(*at).map_or(0, |f| f.most);
        let length = most.min(rest.div_ceil(used.len() - i));
        if let Some(slot) = lengths.get_mut(*at) {
            *slot = length;
        }
        rest -= length;
    }
    Some(
        free.iter()
            .zip(lengths)
            .enumerate()
            .filter(|(at, _)| used.contains(at))
            .map(|(_, (input, modules))| CutString {
                input: input.input,
                modules,
            })
            .collect(),
    )
}

/// `strings` strings of `length` shared out over the inputs that take that length, none carrying
/// more than its current allows; none where they do not carry that many.
fn shared(strings: usize, length: usize, free: &[Free]) -> Option<Vec<CutString>> {
    let fit: Vec<&Free> = free.iter().filter(|input| input.most >= length).collect();
    let mut carried = vec![0_usize; fit.len()];
    let mut left = strings;
    // In turn, an input at a time, until each is full.
    while left > 0 {
        let open: Vec<usize> = (0..fit.len())
            .filter(|at| {
                let parallel = fit.get(*at).map_or(0, |input| input.parallel);
                carried.get(*at).is_some_and(|carries| *carries < parallel)
            })
            .collect();
        if open.is_empty() {
            return None;
        }
        for at in open.iter().take(left) {
            if let Some(carries) = carried.get_mut(*at) {
                *carries += 1;
            }
        }
        left -= left.min(open.len());
    }
    Some(
        fit.iter()
            .zip(carried)
            .flat_map(|(input, carries)| {
                std::iter::repeat_n(
                    CutString {
                        input: input.input,
                        modules: length,
                    },
                    carries,
                )
            })
            .collect(),
    )
}

/// `count` modules cut into strings no longer than each input takes, never unequal in parallel:
/// one on each free input where the inputs suffice; else all of one length, the fewest that leave
/// none over, shared out over the inputs; else the fewest of the longest equal length, the rest
/// left over.
fn cut(count: usize, free: &[Free]) -> Vec<CutString> {
    if let Some(single) = alone(count, free) {
        return single;
    }
    let roomiest = free.iter().map(|input| input.most).max().unwrap_or(1);
    let fewest = count.div_ceil(roomiest.max(1));
    let even = (fewest..=fewest.saturating_mul(2))
        .filter(|strings| *strings > 0 && count.is_multiple_of(*strings))
        .find_map(|strings| shared(strings, count / strings, free));
    if let Some(even) = even {
        return even;
    }
    // No longer than the tightest input takes, on as many strings as the inputs carry.
    let carried = free
        .iter()
        .fold(0_usize, |sum, input| sum.saturating_add(input.parallel));
    let strings = fewest.min(carried);
    let tightest = free.iter().map(|input| input.most).min().unwrap_or(0);
    let length = tightest.min(count.checked_div(strings).unwrap_or(usize::MAX));
    shared(strings, length, free).unwrap_or_default()
}

/// The inputs of `inverter` not in `taken`, each with what it takes of `module`.
fn free_inputs(module: Option<&ModuleType>, inverter: &InverterLimits, taken: &[u32]) -> Vec<Free> {
    // An inverter that lists no inputs has as many as its strings name, and one more.
    let count = inverter.inputs.as_ref().map_or_else(
        || taken.iter().max().map_or(1, |most| most.saturating_add(1)),
        |inputs| u32::try_from(inputs.len()).unwrap_or(u32::MAX),
    );
    (1..=count)
        .filter(|input| !taken.contains(input))
        .map(|input| {
            let own = inverter.inputs.as_ref().and_then(|inputs| {
                usize::try_from(input - 1)
                    .ok()
                    .and_then(|at| inputs.get(at))
            });
            let Some(module) = module else {
                return Free {
                    input,
                    most: usize::MAX,
                    parallel: usize::MAX,
                };
            };
            let longest = longest_string(module, inverter.max_input_voltage, own);
            Free {
                input,
                // None, or under one, is no limit.
                most: longest
                    .filter(|longest| *longest >= 1)
                    .map_or(usize::MAX, usize::from),
                parallel: own.map_or(usize::MAX, |own| parallel(own.max_current, module.isc)),
            }
        })
        .collect()
}

/// How many strings of a module with short-circuit current `isc` a current of `max_current`
/// carries in parallel: at least one.
fn parallel(max_current: f64, isc: f64) -> usize {
    let carried = (max_current / isc).floor();
    #[expect(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "a float cast saturates; one at least is kept below"
    )]
    let carried = carried as usize;
    carried.max(1)
}

/// Cut each group of unwired modules, in order, into new strings on `inverter`'s MPPT inputs
/// that carry none of `taken` (1-based input numbers).
///
/// Each string is no longer than keeps its open-circuit voltage at −10 °C within the inverter's
/// maximum DC input voltage and its maximum-power voltage there within its input's window; an
/// input carries no more in parallel than its maximum current and never unequal lengths. Earlier
/// groups' inputs are taken before later groups are cut.
#[must_use]
pub fn cut_strings(groups: &[Unwired], inverter: &InverterLimits, taken: &[u32]) -> Vec<Cut> {
    let mut occupied = taken.to_vec();
    groups
        .iter()
        .map(|group| {
            if group.count == 0 {
                return Cut {
                    strings: Vec::new(),
                    left: 0,
                };
            }
            let free = free_inputs(group.module.as_ref(), inverter, &occupied);
            if free.is_empty() {
                return Cut {
                    strings: Vec::new(),
                    left: group.count,
                };
            }
            let strings = cut(group.count, &free);
            let mut wired = 0_usize;
            for made in &strings {
                wired = wired.saturating_add(made.modules);
                if !occupied.contains(&made.input) {
                    occupied.push(made.input);
                }
            }
            Cut {
                strings,
                left: group.count.saturating_sub(wired),
            }
        })
        .collect()
}
