//! A year's run split by UTC month and merged (ADR 37, #999): each part runs some months alone,
//! as a Web Worker does, and their merge is the same to the bit as one run over all of them.
//!
//! A month's energies sum only that month's samples, in their order, so a part that runs a month
//! holds it as one run would. The merge takes each month from the part that ran it rather than
//! adding the parts, which would lose a negative zero's sign, and derives every total and the
//! plant's chain as one run does.

use crate::chain::{Chain, Step};
use crate::plant::{MicroInverterYear, PlantInputYear, PlantInverterYear, PlantYear, Recomputed};
use crate::year::{AcYear, Energy};

/// Which part ran each UTC month, by its place among the parts.
type Owners = [Option<usize>; 12];

/// The parts and which of them ran each month.
struct Merge<'a> {
    parts: Vec<&'a PlantYear>,
    owners: Owners,
}

impl PlantYear {
    /// The year `parts` make together, each with the UTC months it ran, 0 for January: each
    /// month taken from the part that ran it, nothing for a month none ran. None without a part.
    #[must_use]
    pub fn merged(parts: &[(&[u8], &Self)]) -> Option<Self> {
        let mut owners: Owners = [None; 12];
        let ran = parts
            .iter()
            .enumerate()
            .flat_map(|(k, (months, _))| months.iter().map(move |&month| (k, month)));
        for (k, month) in ran {
            if let Some(owner) = owners.get_mut(usize::from(month)) {
                *owner = Some(k);
            }
        }
        let merge = Merge {
            parts: parts.iter().map(|(_, year)| *year).collect(),
            owners,
        };
        merge.year()
    }
}

impl Merge<'_> {
    fn year(&self) -> Option<PlantYear> {
        let first = self.parts.first()?;
        let inverters: Vec<PlantInverterYear> = (0..first.inverters.len())
            .map(|k| self.inverter(k))
            .collect();
        let micro_inverters: Vec<MicroInverterYear> = (0..first.micro_inverters.len())
            .map(|k| self.micro_inverter(k))
            .collect();
        let chains = inverters.iter().map(|inverter| &inverter.chain).chain(
            micro_inverters
                .iter()
                .filter_map(|micro| micro.chain.as_ref()),
        );
        Some(PlantYear {
            strings: (0..first.strings.len())
                .map(|k| self.energy(|year| year.strings.get(k)))
                .collect(),
            inputs: first
                .inputs
                .iter()
                .enumerate()
                .map(|(k, input)| PlantInputYear {
                    energy: self.energy(|year| year.inputs.get(k).map(|input| &input.energy)),
                    ..*input
                })
                .collect(),
            chain: Chain::sum(chains),
            inverters,
            micro_inverters,
            ac_circuits: (0..first.ac_circuits.len())
                .map(|k| self.energy(|year| year.ac_circuits.get(k)))
                .collect(),
            modules: (0..first.modules.len())
                .map(|k| self.chain(|year| year.modules.get(k)?.as_ref()))
                .collect(),
            traced: self.parts.iter().any(|year| year.traced),
            ran: self.ran(),
        })
    }

    fn inverter(&self, k: usize) -> PlantInverterYear {
        PlantInverterYear {
            dc: self.energy(|year| inverter_at(year, k).map(|inverter| &inverter.dc)),
            ac: self
                .parts
                .first()
                .and_then(|first| inverter_at(first, k)?.ac)
                .map(|_| self.ac(|year| inverter_at(year, k)?.ac.as_ref())),
            chain: self
                .chain(|year| inverter_at(year, k).map(|inverter| &inverter.chain))
                .unwrap_or_default(),
        }
    }

    fn micro_inverter(&self, k: usize) -> MicroInverterYear {
        MicroInverterYear {
            dc: self.energy(|year| micro_at(year, k).map(|micro| &micro.dc)),
            ac: self.ac(|year| micro_at(year, k).map(|micro| &micro.ac)),
            chain: self.chain(|year| micro_at(year, k)?.chain.as_ref()),
        }
    }

    fn ac(&self, of: impl Fn(&PlantYear) -> Option<&AcYear>) -> AcYear {
        AcYear {
            energy: self.energy(|year| of(year).map(|ac| &ac.energy)),
            clipped: self.energy(|year| of(year).map(|ac| &ac.clipped)),
        }
    }

    /// The chain `of` reads, as the first part has its steps; none where the first part has none.
    fn chain(&self, of: impl Fn(&PlantYear) -> Option<&Chain>) -> Option<Chain> {
        let template = of(self.parts.first()?)?;
        Some(Chain {
            planes: self.energy(|year| of(year).map(|chain| &chain.planes)),
            steps: template
                .steps
                .iter()
                .enumerate()
                .map(|(k, step)| Step {
                    loss: step.loss,
                    after: self.energy(|year| of(year)?.steps.get(k).map(|step| &step.after)),
                })
                .collect(),
        })
    }

    /// The energy `of` reads, each month from the part that ran it, totalled as one run's.
    fn energy(&self, of: impl Fn(&PlantYear) -> Option<&Energy>) -> Energy {
        let months = std::array::from_fn(|m| {
            let owner = self.owners.get(m).copied().flatten();
            let part = owner.and_then(|k| self.parts.get(k).copied());
            part.and_then(&of)
                .and_then(|energy| energy.months.get(m).copied())
                .unwrap_or(0.0)
        });
        Energy { months, total: 0.0 }.totalled()
    }

    /// What any part computed afresh, each once and in order.
    fn ran(&self) -> Recomputed {
        let union = |of: fn(&Recomputed) -> &Vec<usize>| {
            let mut all: Vec<usize> = self
                .parts
                .iter()
                .flat_map(|year| of(&year.ran).iter().copied())
                .collect();
            all.sort_unstable();
            all.dedup();
            all
        };
        Recomputed {
            inputs: union(|ran| &ran.inputs),
            micro_inverters: union(|ran| &ran.micro_inverters),
            traced: union(|ran| &ran.traced),
        }
    }
}

fn inverter_at(year: &PlantYear, k: usize) -> Option<&PlantInverterYear> {
    year.inverters.get(k)
}

fn micro_at(year: &PlantYear, k: usize) -> Option<&MicroInverterYear> {
    year.micro_inverters.get(k)
}
