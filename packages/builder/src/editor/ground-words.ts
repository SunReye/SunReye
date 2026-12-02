// What stands on the ground by its names (#950, #951): in the ground's menu and the add list.
import { m } from "../paraglide/messages.js";
import type { Grounding } from "./ground-adding.ts";

/** Each obstacle as the add list names it. */
export const GROUND_WORDS = {
  "add.box": m.editor_obstacle_box,
  "add.cylinder": m.editor_obstacle_cylinder,
  "add.broadleaf": m.editor_obstacle_broadleaf,
  "add.conifer": m.editor_obstacle_conifer,
  "add.hedge": m.editor_obstacle_hedge,
  "add.groundSurface": m.editor_ground_surface,
  "add.fence": m.editor_fence,
  "add.carPlace": m.editor_car_place,
  "add.groundRackField": m.editor_rack_field,
} satisfies Record<Grounding, () => string>;
