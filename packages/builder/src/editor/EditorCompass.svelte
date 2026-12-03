<!--
  The view bar's compass (ADR 32 *A compass*, #1020, #1040): its needle shows where north lies on
  the screen as the camera turns, and a click flies the camera north up. The roof view faces its
  face and does not roll, so there it only shows north: greyed, its tooltip says why.
-->
<script lang="ts">
  import Navigation2 from "@lucide/svelte/icons/navigation-2";
  import { Button } from "@sunreye/ui/button";
  import * as Tooltip from "@sunreye/ui/tooltip";
  import { m } from "../paraglide/messages.js";
  import { needleOf } from "./compass.ts";
  import type { Asked, Seen } from "./views.ts";

  let { seen, onlook }: { seen: Seen; onlook: (asked: Asked) => void } = $props();

  /** Where north lies on the screen, in whole degrees clockwise from up. */
  const needle = $derived(Math.round(needleOf(seen.camera)));

  // Greyed, not disabled: a disabled button takes no pointer, so its tooltip would never show.
  const still = $derived(seen.kind === "roof");
</script>

<Tooltip.Provider>
  <Tooltip.Root>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          aria-label={m.editor_compass()}
          aria-disabled={still}
          class={{ "opacity-50": still }}
          onclick={() => {
            if (!still) onlook("northUp");
          }}
        >
          <Navigation2 style="rotate: {needle}deg" />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content side="top" sideOffset={8} variant="canvas-chip">
      {still ? m.editor_compass_roof() : m.editor_compass()}
    </Tooltip.Content>
  </Tooltip.Root>
</Tooltip.Provider>
