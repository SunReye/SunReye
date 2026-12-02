<!--
  A canvas's views (ADR 32, #927): at its top right, the 3D/2D switch beside the views' button,
  whose menu is closed until asked for: the preset views in 3D, "Norden oben" in the Plan camera.
  In the roof view, Back instead. The switch is left out where the host shows both cameras.
-->
<script lang="ts">
  import Rotate3d from "@lucide/svelte/icons/rotate-3d";
  import ImageIcon from "@lucide/svelte/icons/image";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import { Button } from "@sunreye/ui/button";
  import * as DropdownMenu from "@sunreye/ui/dropdown-menu";
  import { Segmented } from "@sunreye/ui/segmented";
  import { m } from "../paraglide/messages.js";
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
    /** Whether the canvas switches between its cameras: not where the host shows both. */
    switchable: boolean;
    /** The aerial image, where the host lends one: its toggle sits beside the views. */
    aerial?: Underlay | undefined;
    onlook: (asked: Asked) => void;
  } = $props();

  const PRESETS = [
    ["north", m.view_north],
    ["east", m.view_east],
    ["south", m.view_south],
    ["west", m.view_west],
    ["top", m.view_top],
    ["isometric", m.view_isometric],
  ] as const satisfies readonly (readonly [Asked, () => string])[];

  /** What the views' menu offers for the camera shown. */
  const offered = $derived(
    seen.kind === "plan" ? ([["northUp", m.editor_view_north_up]] as const) : PRESETS,
  );
</script>

<div class="absolute top-3 right-3 flex items-center gap-1.5">
  {#if seen.kind === "roof"}
    <Button
      variant="ghost"
      class="canvas-chip h-11 ring-1 ring-border/60 elevation-1"
      onclick={() => {
        onlook("back");
      }}
    >
      <ArrowLeft />
      {m.editor_view_back()}
    </Button>
  {:else}
    {#if switchable}
      <Segmented
        canvas
        options={[
          ["3d", m.editor_camera_3d()],
          ["plan", m.editor_camera_plan()],
        ]}
        value={seen.kind}
        onchange={onlook}
        label={m.editor_cameras()}
      />
    {/if}
    {#if aerial !== undefined}
      <Button
        variant="ghost"
        aria-label={m.editor_aerial()}
        aria-pressed={aerial.shown}
        class={[
          "canvas-chip size-11 ring-1 ring-border/60 elevation-1",
          aerial.shown && "bg-accent",
        ]}
        onclick={aerial.ontoggle}
      >
        <ImageIcon />
      </Button>
    {/if}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            aria-label={m.builder_views()}
            class="canvas-chip size-11 ring-1 ring-border/60 elevation-1"
          >
            <Rotate3d />
          </Button>
        {/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" class="w-44" variant="canvas-chip">
        {#each offered as [asked, label] (asked)}
          <DropdownMenu.Item
            class="min-h-10"
            onSelect={() => {
              onlook(asked);
            }}
          >
            {label()}
          </DropdownMenu.Item>
        {/each}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {/if}
</div>
