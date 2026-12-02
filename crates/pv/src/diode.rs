//! De Soto's single-diode model, as pvlib's `fit_desoto`, `calcparams_desoto` and `v_from_i`.

use crate::ModuleType;
use crate::omega::omega;

/// Boltzmann's constant in eV/K, as scipy's.
const BOLTZMANN: f64 = 8.617_333_262_145_179e-5;
/// Silicon's band gap in eV and its change per kelvin, pvlib's defaults.
const BAND_GAP: f64 = 1.121;
const BAND_GAP_DRIFT: f64 = -0.000_267_7;
/// Standard test conditions.
const STC_IRRADIANCE: f64 = 1000.0;
const STC_KELVIN: f64 = 298.15;
const KELVIN: f64 = 273.15;
/// A conducting bypass diode's forward drop, as pvlib's partial-shading example.
pub const BYPASS_DROP: f64 = 0.5;
/// About 0.68 V per cell; only seeds the fit.
const CELL_VOC: f64 = 0.68;
const IDEALITY_SEED: f64 = 1.2;

/// One single-diode circuit: photocurrent, saturation current, series and shunt resistance in
/// amperes and ohms, and the modified ideality factor in volts.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Diode {
    pub photocurrent: f64,
    pub saturation_current: f64,
    pub series_resistance: f64,
    pub shunt_resistance: f64,
    pub ideality: f64,
    /// Rsh / a, and ln(I0 · Rsh / a): what its voltage's closed form takes of it.
    shunt_over_ideality: f64,
    log_term: f64,
}

/// A module type's circuit at standard test conditions, or `None` when its datasheet has none.
#[must_use]
pub fn fit(module: &ModuleType) -> Option<Diode> {
    let datasheet = Datasheet::from(module);
    let seed = IDEALITY_SEED * BOLTZMANN * STC_KELVIN * module.voc / CELL_VOC;
    let saturation = module.isc * (-module.voc / seed).exp();
    let series =
        (seed * ((module.isc - module.imp) / saturation).ln_1p() - module.vmp) / module.imp;
    let mut x = [series, 100.0f64.ln(), seed];
    let mut error = norm(datasheet.residuals(x)?);
    for _ in 0..200 {
        if error < 1e-13 {
            return datasheet.diode(x);
        }
        let step = newton_step(&datasheet, x)?;
        let mut scale = 1.0f64;
        loop {
            let next = [
                scale * -step[0] + x[0],
                scale * -step[1] + x[1],
                scale * -step[2] + x[2],
            ];
            match datasheet.residuals(next) {
                Some(r) if norm(r) < error => {
                    x = next;
                    error = norm(r);
                    break;
                }
                _ if scale < 1e-9 => return (error < 1e-9).then(|| datasheet.diode(x)).flatten(),
                _ => scale /= 2.0,
            }
        }
    }
    None
}

/// The datasheet in the fit's units: amperes, volts and their changes per kelvin.
struct Datasheet {
    isc: f64,
    voc: f64,
    imp: f64,
    vmp: f64,
    beta_voc: f64,
    alpha_sc: f64,
}

impl From<&ModuleType> for Datasheet {
    fn from(m: &ModuleType) -> Self {
        Self {
            isc: m.isc,
            voc: m.voc,
            imp: m.imp,
            vmp: m.vmp,
            beta_voc: m.voltage_coefficient / 100.0 * m.voc,
            alpha_sc: m.current_coefficient / 100.0 * m.isc,
        }
    }
}

impl Datasheet {
    /// The circuit for series resistance, log shunt resistance and ideality: short and open
    /// circuit fix the photocurrent and the saturation current.
    fn diode(&self, [series, log_shunt, ideality]: [f64; 3]) -> Option<Diode> {
        let shunt = log_shunt.exp();
        let saturation = (self.isc * (1.0 + series / shunt) - self.voc / shunt)
            / ((self.voc / ideality).exp_m1() - (self.isc * series / ideality).exp_m1());
        let diode = Diode::new(
            saturation * (self.voc / ideality).exp_m1() + self.voc / shunt,
            saturation,
            series,
            shunt,
            ideality,
        );
        let physical = series >= 0.0 && ideality > 0.0 && saturation > 0.0;
        (physical && diode.photocurrent.is_finite()).then_some(diode)
    }

    /// De Soto's maximum power point, its zero slope, and open circuit 2 K warmer.
    fn residuals(&self, x: [f64; 3]) -> Option<[f64; 3]> {
        let d = self.diode(x)?;
        let (il, io, rs, rsh, a) = (
            d.photocurrent,
            d.saturation_current,
            d.series_resistance,
            d.shunt_resistance,
            d.ideality,
        );
        let mp = self.imp * rs + self.vmp;
        let at_mp = (io * -(mp / a).exp_m1() + il) - mp / rsh - self.imp;
        let growth = (mp / a).exp();
        let slope = self.imp
            - self.vmp * ((io / a) * growth + 1.0 / rsh)
                / ((io * rs / a) * growth + (1.0 + rs / rsh));
        let warm = STC_KELVIN + 2.0;
        let voc = 2.0f64 * self.beta_voc + self.voc;
        let a2 = a * warm / STC_KELVIN;
        let il2 = 2.0f64 * self.alpha_sc + il;
        let io2 = io * saturation_drift(warm);
        let open = (io2 * (voc / a2).exp_m1() + voc / rsh) - il2;
        let r = [at_mp, slope, open];
        r.iter().all(|v| v.is_finite()).then_some(r)
    }
}

fn norm(r: [f64; 3]) -> f64 {
    r.iter().map(|v| v * v).sum::<f64>().sqrt()
}

/// Newton's step from a forward-difference Jacobian.
fn newton_step(datasheet: &Datasheet, x: [f64; 3]) -> Option<[f64; 3]> {
    let r = datasheet.residuals(x)?;
    let mut jacobian = [[0.0; 3]; 3];
    for column in 0..3 {
        let mut probe = x;
        let value = probe.get_mut(column)?;
        let h = 1e-7 * value.abs().max(1e-6);
        *value += h;
        let shifted = datasheet.residuals(probe)?;
        for (row, (s, base)) in jacobian.iter_mut().zip(shifted.iter().zip(r)) {
            *row.get_mut(column)? = (s - base) / h;
        }
    }
    solve(jacobian, r)
}

/// Cramer's rule for three unknowns.
fn solve(matrix: [[f64; 3]; 3], rhs: [f64; 3]) -> Option<[f64; 3]> {
    let whole = determinant(matrix);
    if whole.abs() < f64::MIN_POSITIVE {
        return None;
    }
    let replaced = |column: usize| {
        let mut swapped = matrix;
        for (row, value) in swapped.iter_mut().zip(rhs) {
            if let Some(cell) = row.get_mut(column) {
                *cell = value;
            }
        }
        determinant(swapped) / whole
    };
    Some([replaced(0), replaced(1), replaced(2)])
}

#[expect(
    clippy::many_single_char_names,
    reason = "a matrix's cells, as textbooks name them"
)]
fn determinant([[a, b, c], [d, e, f], [g, h, i]]: [[f64; 3]; 3]) -> f64 {
    c * (d * h - e * g) + (a * (e * i - f * h) - b * (d * i - f * g))
}

/// How the saturation current grows from standard test conditions to `kelvin`.
pub fn saturation_drift(kelvin: f64) -> f64 {
    let gap = BAND_GAP * (BAND_GAP_DRIFT * (kelvin - STC_KELVIN) + 1.0);
    // Not `powi`: an optimised build folds a constant's through a correctly rounded `pow`, a
    // run-time one multiplies, and the fit's Newton solve carries the ulp into the year.
    let ratio = kelvin / STC_KELVIN;
    ratio * ratio * ratio * (BAND_GAP / (BOLTZMANN * STC_KELVIN) - gap / (BOLTZMANN * kelvin)).exp()
}

impl Diode {
    /// One of `substrings` equal parts of the module this circuit fits, at an effective
    /// irradiance in W/m² and a cell temperature in °C; `None` in the dark.
    #[must_use]
    pub fn substring(
        &self,
        module: &ModuleType,
        substrings: u8,
        effective: f64,
        cell: f64,
    ) -> Option<Self> {
        if effective <= 0.0 {
            return None;
        }
        let kelvin = cell + KELVIN;
        let alpha_sc = module.current_coefficient / 100.0 * module.isc;
        let parts = f64::from(substrings);
        Some(Self::new(
            effective / STC_IRRADIANCE * (alpha_sc * (kelvin - STC_KELVIN) + self.photocurrent),
            self.saturation_current * saturation_drift(kelvin),
            self.series_resistance / parts,
            self.shunt_resistance * STC_IRRADIANCE / effective / parts,
            self.ideality * kelvin / STC_KELVIN / parts,
        ))
    }

    /// The circuit of photocurrent `il`, saturation current `io`, series and shunt resistance
    /// `rs` and `rsh`, and modified ideality factor `a`.
    fn new(il: f64, io: f64, rs: f64, rsh: f64, a: f64) -> Self {
        Self {
            photocurrent: il,
            saturation_current: io,
            series_resistance: rs,
            shunt_resistance: rsh,
            ideality: a,
            shunt_over_ideality: rsh / a,
            log_term: (io * rsh / a).ln(),
        }
    }

    /// The voltage at `current`, held at the bypass diode's drop below zero.
    ///
    /// Across the diode x = V + I·Rs solves I0·e^(x/a) + x/Rsh = IL + I0 − I in closed form:
    /// x = a (c − ω(ln(I0·Rsh/a) + c)) with c = Rsh (IL + I0 − I) / a, which is a (ln ω − ln(I0·Rsh/a))
    /// where ω is large and c − ω would cancel.
    #[must_use]
    pub fn voltage(&self, current: f64) -> f64 {
        self.voltage_and_slope(current).0
    }

    /// The voltage at `current` and its slope there, dV/dI = −Rs − Rsh / (1 + ω): none where
    /// the bypass diode holds it.
    #[must_use]
    pub fn voltage_and_slope(&self, current: f64) -> (f64, f64) {
        let (voltage, slope, _) = self.unheld(current);
        if voltage > -BYPASS_DROP {
            (voltage, slope)
        } else {
            (-BYPASS_DROP, 0.0)
        }
    }

    /// The voltage at `current` and its first two derivatives by the current, the bypass diode
    /// holding it flat.
    #[must_use]
    pub fn bends(&self, current: f64) -> (f64, f64, f64) {
        let bends = self.unheld(current);
        if bends.0 > -BYPASS_DROP {
            bends
        } else {
            (-BYPASS_DROP, 0.0, 0.0)
        }
    }

    /// The voltage at `current` and its first two derivatives by the current, before the bypass
    /// diode holds it: dV/dI = −Rs − Rsh / (1 + ω) and d²V/dI² = −Rsh² ω / (a (1 + ω)³).
    fn unheld(&self, current: f64) -> (f64, f64, f64) {
        let c = self.shunt_over_ideality * (self.photocurrent + self.saturation_current - current);
        let (w, log) = omega(self.log_term + c);
        let across = if w > 1.0 {
            self.ideality * (log - self.log_term)
        } else {
            self.ideality * (c - w)
        };
        let above = 1.0 + w;
        (
            across - current * self.series_resistance,
            -self.series_resistance - self.shunt_resistance / above,
            -self.shunt_resistance * self.shunt_over_ideality * w / (above * above * above),
        )
    }

    /// The current at its own maximum power, by Newton's method on the power's slope, the
    /// voltage plus the current times its slope, which falls from the open circuit to the
    /// photocurrent: to the double.
    #[must_use]
    pub fn peak(&self) -> f64 {
        let slope = |i: f64| {
            let (voltage, dv, d2v) = self.unheld(i);
            (voltage + i * dv, 2.0 * dv + i * d2v)
        };
        let (mut low, mut high) = (0.0, self.photocurrent);
        let mut i = 0.9 * high;
        for _ in 0..100 {
            let (value, falling) = slope(i);
            if value > 0.0 {
                low = i;
            } else {
                high = i;
            }
            let step = i - value / falling;
            let next = if step > low && step < high {
                step
            } else {
                f64::midpoint(low, high)
            };
            if (next - i).abs() <= 1e-15 * high || high - low <= 1e-15 * self.photocurrent {
                return next;
            }
            i = next;
        }
        i
    }

    /// The current past its photocurrent at which its voltage falls to the bypass diode's
    /// drop, where the bypass diode takes over, by Newton's method: where its curve bends hard.
    #[must_use]
    pub fn bypassed(&self) -> f64 {
        let mut i = self.photocurrent;
        for _ in 0..50 {
            let (voltage, slope, _) = self.unheld(i);
            let next = i - (voltage + BYPASS_DROP) / slope;
            if !next.is_finite() || (next - i).abs() <= 1e-14 * i.abs().max(1.0) {
                break;
            }
            i = next;
        }
        i
    }

    /// The same by Newton's method on the current balance: what the closed form is held to.
    #[cfg(test)]
    #[must_use]
    pub fn voltage_iterated(&self, current: f64) -> f64 {
        let (il, io, a) = (self.photocurrent, self.saturation_current, self.ideality);
        let conductance = 1.0 / self.shunt_resistance;
        // Across the diode: x = V + I·Rs, and the current balance falls as x rises. With it, the
        // exponential its slope shares.
        let balance = |x: f64| {
            let growth = (x / a).exp();
            (il - io * (growth - 1.0) - x * conductance - current, growth)
        };
        let mut low = current * self.series_resistance - BYPASS_DROP;
        if balance(low).0 <= 0.0 {
            return -BYPASS_DROP;
        }
        let mut high = a * ((il - current).max(0.0) / io).ln_1p() + f64::EPSILON;
        let mut x = high;
        for _ in 0..200 {
            let (value, growth) = balance(x);
            if value > 0.0 {
                low = x;
            } else {
                high = x;
            }
            let slope = -io / a * growth - conductance;
            let newton = x - value / slope;
            let precision = 1e-14 * x.abs().max(1.0);
            if (newton - x).abs() <= precision {
                x = newton;
                break;
            }
            x = if newton > low && newton < high {
                newton
            } else {
                low.midpoint(high)
            };
            if high - low <= precision {
                break;
            }
        }
        x - current * self.series_resistance
    }
}
