// The editor's garage as Home answers it (#951, ADR 35 *Car places*): the plant's EVCC loadpoints,
// its devices of the EVCC profile, and the core's car-body upload (ADR 35 *Car body*), a refusal
// in the app's words, and each body's occlusion bake (ADR 35 *Cars*). Devices are the admin's to read: without them, or where they cannot be read,
// none is offered, and the editor opens all the same.
import type { Garage, Loadpoint } from "@sunreye/builder/editor";
import type { Core } from "../api/core.ts";
import { problemText } from "../i18n/problems.ts";

/** The profile EVCC's loadpoints are read with. */
const EVCC = "evcc";

/** The plant's devices of the EVCC profile; none where they cannot be read. */
async function loadpointsOf(core: Pick<Core, "devices">): Promise<Loadpoint[]> {
  try {
    const devices = await core.devices();

    return "problem" in devices
      ? []
      : // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the core's own answers.
        devices.flatMap(({ id, name, profile }) => (profile === EVCC ? [{ id, name }] : []));
  } catch {
    return [];
  }
}

export async function homeGarage(
  core: Pick<Core, "devices" | "uploadCarBody" | "bodyBake" | "uploadBodyBake">,
): Promise<Garage> {
  const loadpoints = await loadpointsOf(core);

  return {
    loadpoints,
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch sends a plain Blob.
    upload: async (glb) => {
      const uploaded = await core.uploadCarBody(glb);

      return "problem" in uploaded ? { why: problemText(uploaded.problem) } : { body: uploaded.id };
    },
    // Each body's own occlusion bake, beside it on the core (ADR 35 *Cars*).
    bakes: {
      has: async (id) => !("problem" in (await core.bodyBake(id))),
      put: async (id, png) => {
        const put = await core.uploadBodyBake(id, png);

        if (put !== undefined) throw new Error(put.problem);
      },
    },
  };
}
