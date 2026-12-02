//! Wright's omega, ω(y): the w with w + ln w = y, through which a single-diode circuit's voltage
//! at a current has a closed form (Jain and Kapoor 2004), with its logarithm alongside.

/// Where the table's span lies and how many steps it takes.
const FROM: f64 = -4.0;
const TO: f64 = 20.0;
const STEPS: usize = 64;
const STEP: f64 = (TO - FROM) / 64.0;

/// ω at each of `FROM + k · STEP`, its nodes, to the double.
const NODES: [f64; STEPS + 1] = [
    1.798_910_282_853_102_5e-2,
    2.596_603_262_421_849_6e-2,
    3.735_260_569_084_816e-2,
    5.347_835_151_679_323_4e-2,
    7.607_221_340_790_257e-2,
    1.072_832_011_595_026_1e-1,
    1.496_247_546_788_188_3e-1,
    2.058_086_116_594_674_3e-1,
    2.784_645_427_610_738e-1,
    3.697_980_994_478_388_7e-1,
    4.812_884_663_975_864_3e-1,
    6.135_285_232_488_155e-1,
    7.662_486_081_617_502e-1,
    9.384_866_489_753_789e-1,
    1.128_823_796_992_623_4,
    1.335_611_077_169_401_6,
    1.557_145_598_997_611_3,
    1.791_786_713_830_694_2,
    2.038_020_839_691_593_5,
    2.294_489_584_493_550_5,
    2.559_994_780_412_122,
    2.833_490_615_396_221_4,
    3.114_069_581_957_467_8,
    3.400_946_287_305_823_4,
    3.693_441_358_960_649_6,
    3.990_966_554_259_337_8,
    4.293_011_525_939_495,
    4.599_132_336_743_473,
    4.908_941_634_486_259,
    5.222_100_319_057_767,
    5.538_310_508_174_652,
    5.857_309_612_354_322,
    6.178_865_346_308_128,
    6.502_771_525_446_01,
    6.828_844_518_158_609_5,
    7.156_920_244_948_436,
    7.486_851_633_496_901,
    7.818_506_454_195_833,
    8.151_765_473_670_272,
    8.486_520_874_637_245,
    8.822_674_899_385_971,
    9.160_138_681_524_181,
    9.498_831_236_679_937,
    9.838_678_587_810_213,
    1.017_961_300_484_170_4e1,
    1.052_157_234_171_826_9e1,
    1.086_449_945_668_676_9e1,
    1.120_834_170_392_756_8e1,
    1.155_305_048_651_673_9e1,
    1.189_858_086_226_577_4e1,
    1.224_489_119_528_009_2e1,
    1.259_194_284_715_696_8e1,
    1.293_969_990_264_551_3e1,
    1.328_812_892_534_693e1,
    1.363_719_873_966_825_7e1,
    1.398_688_023_577_772_6e1,
    1.433_714_619_476_185_2e1,
    1.468_797_113_156_720_6e1,
    1.503_933_115_363_506e1,
    1.539_120_383_341_408_9e1,
    1.574_356_809_317_279_9e1,
    1.609_640_410_073_579_6e1,
    1.644_969_317_494_179_3e1,
    1.680_341_769_977_062_3e1,
    1.715_756_104_621_555e1,
];

/// ω(y) and ln ω(y); `(0, y)` far enough below that ω rounds to nothing.
pub fn omega(y: f64) -> (f64, f64) {
    if y > TO {
        // ω ≈ y − ln y + ln y / y, the asymptotic series' first terms.
        let log = y.ln();
        let guess = y - log + log / y;
        return refined(y, guess, guess.ln());
    }
    if y >= FROM {
        let guess = interpolated(y);
        return refined(y, guess, guess.ln());
    }
    if y <= -745.0 {
        return (0.0, y);
    }
    // ω = e^y (1 − e^y + 3/2 e^2y − …) where e^y is small.
    let small = y.exp();
    let guess = small * (1.0 - small * (1.0 - 1.5 * small));
    refined(y, guess, y + (-small * (1.0 - 1.5 * small)).ln_1p())
}

/// The table's cubic Hermite interpolant at `y` in `[FROM, TO]`, by ω' = ω / (1 + ω).
fn interpolated(y: f64) -> f64 {
    let along = (y - FROM) / STEP;
    #[expect(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "`along` lies in [0, STEPS]"
    )]
    let k = (along as usize).min(STEPS - 1);
    #[expect(clippy::cast_precision_loss, reason = "k is at most 63")]
    let t = along - k as f64;
    let (Some(&low), Some(&high)) = (NODES.get(k), NODES.get(k + 1)) else {
        return 1.0;
    };
    let slope = |w: f64| w / (1.0 + w) * STEP;
    let (t2, t3) = (t * t, t * t * t);
    (2.0 * t3 - 3.0 * t2 + 1.0) * low
        + (t3 - 2.0 * t2 + t) * slope(low)
        + (3.0 * t2 - 2.0 * t3) * high
        + (t3 - t2) * slope(high)
}

/// One step of Fritsch, Shafer and Crowley's fourth-order iteration from `guess`, whose log is
/// `log`: to the double from a guess good to some 1e-4.
fn refined(y: f64, guess: f64, log: f64) -> (f64, f64) {
    let residual = y - guess - log;
    let above = 1.0 + guess;
    let q = 2.0 * above * (above + 2.0 / 3.0 * residual);
    let epsilon = residual / above * (q - residual) / (q - 2.0 * residual);
    (
        guess * (1.0 + epsilon),
        log + epsilon * (1.0 - epsilon * (0.5 - epsilon / 3.0)),
    )
}
