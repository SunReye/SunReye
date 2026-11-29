// What stands on the ground by its names (#950): in the ground's menu and the add list.
import { m } from "../paraglide/messages.js";
import type { Grounding } from "./ground-adding.ts";

/** Each obstacle as the menu offers it. */
export const GROUND_MENU_WORDS = {
  "add.box": m.editor_menu_add_box,
  "add.cylinder": m.editor_menu_add_cylinder,
  "add.broadleaf": m.editor_menu_add_broadleaf,
  "add.conifer": m.editor_menu_add_conifer,
  "add.hedge": m.editor_menu_add_hedge,
} satisfies Record<Grounding, () => string>;

/** Each obstacle as the add list names it. */
export const GROUND_WORDS = {
  "add.box": m.editor_obstacle_box,
  "add.cylinder": m.editor_obstacle_cylinder,
  "add.broadleaf": m.editor_obstacle_broadleaf,
  "add.conifer": m.editor_obstacle_conifer,
  "add.hedge": m.editor_obstacle_hedge,
} satisfies Record<Grounding, () => string>;
