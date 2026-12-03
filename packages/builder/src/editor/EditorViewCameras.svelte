<!--
  The cameras in a phone's view drawer (ADR 35 *Three conditions*, #1029): 3D or Plan, the 3D
  camera's presets, and the aerial image's toggle where the host lends one, with the model's
  opacity over it while it shows. Each is one request to
  the controller, as the view bar's own are.
-->
<script lang="ts">
  import ImageIcon from "@lucide/svelte/icons/image";
  import { Button } from "@sunreye/ui/button";
  import { Segmented } from "@sunreye/ui/segmented";
  import { m } from "../paraglide/messages.js";
  import EditorAerialOpacity from "./EditorAerialOpacity.svelte";
  import EditorPresetButtons from "./EditorPresetButtons.svelte";
  import type { Underlay } from "./underlay.svelte.ts";
  import type { Asked, Seen } from "./views.ts";

  let {
    seen,
    switchable,
    aerial,
    onlook,
  }: {
    /** What the canvas shows. */
    seen: Seen;
    /** Whether the canvas switches between its cameras. */
    switchable: boolean;
    aerial?: Underlay | undefined;
    onlook: (asked: Asked) => void;
  } = $props();
</script>

{#if seen.kind !== "roof"}
  <section class="flex flex-col gap-1.5">
    <h3 class="px-1 text-xs font-medium text-muted-foreground">{m.editor_cameras()}</h3>
    {#if switchable}
      <Segmented
        canvas
        fill
        options={[
          ["3d", m.editor_camera_3d()],
          ["plan", m.editor_camera_plan()],
        ]}
        value={seen.kind}
        onchange={onlook}
        label={m.editor_cameras()}
      />
    {/if}
    {#if seen.kind === "3d"}
      <EditorPresetButtons {onlook} />
    {/if}
    {#if aerial !== undefined}
      <Button
        variant="outline"
        size="sm"
        class={["justify-start", aerial.shown && "bg-accent"]}
        aria-label={m.editor_aerial()}
        aria-pressed={aerial.shown}
        onclick={aerial.ontoggle}
      >
        <ImageIcon />
        {m.editor_aerial()}
      </Button>
      {#if aerial.shown}
        <div class="flex min-h-11 items-center px-1">
          <EditorAerialOpacity {aerial} />
        </div>
      {/if}
    {/if}
  </section>
{/if}
