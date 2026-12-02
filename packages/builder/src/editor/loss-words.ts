// The losses by their names (ADR 17's stable ids, #1000): one record, so a module's losses and
// the loss chain name each alike, in the language spoken.
import type { LossId } from "@sunreye/scene";
import { m } from "../paraglide/messages.js";

const LOSS_NAMES: Readonly<Record<LossId, () => string>> = {
  horizon: m.editor_loss_horizon,
  beam_shading: m.editor_loss_beam_shading,
  diffuse_shading: m.editor_loss_diffuse_shading,
  incidence: m.editor_loss_incidence,
  soiling: m.editor_loss_soiling,
  irradiance_level: m.editor_loss_irradiance_level,
  temperature: m.editor_loss_temperature,
  string: m.editor_loss_string,
  mismatch: m.editor_loss_mismatch,
  mppt_limits: m.editor_loss_mppt_limits,
  dc_cable: m.editor_loss_dc_cable,
  inverter: m.editor_loss_inverter,
  clipping: m.editor_loss_clipping,
  ac_cable: m.editor_loss_ac_cable,
};

/** The loss ids in the order a chain applies them. */
export const LOSS_ORDER: readonly LossId[] = Object.keys(LOSS_NAMES).filter((id) => isLossId(id));

export function isLossId(id: string): id is LossId {
  return Object.hasOwn(LOSS_NAMES, id);
}

/** The name of the loss `id`; an id this build does not know reads as itself. */
export const lossName = (id: string): string => (isLossId(id) ? LOSS_NAMES[id]() : id);
