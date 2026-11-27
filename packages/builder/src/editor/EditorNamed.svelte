<!--
  What caught or what a tap made, named beside the pointer (ADR 31 *Snapping*, *Roof from
  lines*): the snap a drawing tool or the ring caught, or an outer line made a gable end, an eave
  or a step.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { Pixel } from "./camera.ts";
  import type { SnapName } from "./snap.ts";

  let { at, name }: { at: Pixel; name: SnapName | "gable" | "step" } = $props();

  const WORDS = {
    point: m.editor_snap_point,
    midpoint: m.editor_snap_midpoint,
    edge: m.editor_snap_edge,
    eave: m.editor_snap_eave,
    angle: m.editor_snap_angle,
    parallel: m.editor_snap_parallel,
    perpendicular: m.editor_snap_perpendicular,
    gable: m.editor_line_gable,
    step: m.editor_line_step,
  } satisfies Record<SnapName | "gable" | "step", () => string>;
</script>

<!-- Above the value box, which sits 16 px right of the pointer. -->
<div
  role="status"
  class="canvas-chip pointer-events-none absolute rounded px-1.5 py-0.5 text-xs ring-1 ring-border/60"
  style:left="{at[0] + 16}px"
  style:top="{at[1] - 28}px"
>
  {WORDS[name]()}
</div>
