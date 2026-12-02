// Which series an inverter's power is read from (ADR 35 *Live dashboard*, #1004): its AC output
// where its profile maps `inverter.power`, else its PV power; the chip and the sheet alike. A
// profile not yet read counts as mapping it, so a missing value never brings the PV power in.

/** The series of an inverter whose profile publishes `published`; none read yet maps it. */
export const inverterPower = (
  published: readonly string[] | undefined,
): "inverter.power" | "pv.power" =>
  published === undefined || published.includes("inverter.power") ? "inverter.power" : "pv.power";
