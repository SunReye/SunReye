<!--
  The view bar's compass (ADR 32 *A compass*, #1020): its needle shows where north lies on the
  screen as the camera turns, and a click flies the camera north up; the roof view faces its face,
  so there it only shows north.
-->
<script lang="ts">
  import Navigation2 from "@lucide/svelte/icons/navigation-2";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import { needleOf } from "./compass.ts";
  import type { Asked, Seen } from "./views.ts";

  let { seen, onlook }: { seen: Seen; onlook: (asked: Asked) => void } = $props();

  /** Where north lies on the screen, in whole degrees clockwise from up. */
  const needle = $derived(Math.round(needleOf(seen.camera)));
</script>

<Button
  variant="ghost"
  aria-label={m.editor_compass()}
  title={m.editor_compass()}
  class="canvas-chip size-11 rounded-full ring-1 ring-border/60 elevation-1"
  disabled={seen.kind === "roof"}
  onclick={() => {
    onlook("northUp");
  }}
>
  <Navigation2 style="rotate: {needle}deg" />
</Button>
