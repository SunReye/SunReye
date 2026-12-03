// The 3D camera's preset views, by name: the views' menu and a phone's view drawer offer them.
import { m } from "../paraglide/messages.js";
import type { Asked } from "./views.ts";

export const PRESETS = [
  ["north", m.view_north],
  ["east", m.view_east],
  ["south", m.view_south],
  ["west", m.view_west],
  ["top", m.view_top],
  ["isometric", m.view_isometric],
] as const satisfies readonly (readonly [Asked, () => string])[];
