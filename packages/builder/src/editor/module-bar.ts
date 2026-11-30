// The modes of placed modules as the rail offers them (ADR 35 *Zones*): Lay row and Wire.
import Cable from "@lucide/svelte/icons/cable";
import Rows3 from "@lucide/svelte/icons/rows-3";
import type { Component } from "svelte";
import { m } from "../paraglide/messages.js";
import type { Mode } from "./filter.ts";

export const MODULE_BAR = [
  ["layRow", m.editor_mode_lay_row, Rows3],
  ["wire", m.editor_mode_wire, Cable],
] as const satisfies readonly (readonly [Mode, () => string, Component])[];
