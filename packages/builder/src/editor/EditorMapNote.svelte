<!--
  Why a roof has no irradiance map yet (ADR 37, #1001), in the legend's place: no location, with a
  link to where it is set, the typical year still being made, or the archive lacking years.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { MapNote } from "../maps/sight.ts";

  let { note }: { note?: MapNote | undefined } = $props();
</script>

<div
  role="status"
  class="canvas-chip w-60 max-w-full rounded-md px-2.5 py-2 text-xs ring-1 ring-border/60"
>
  {#if note?.kind === "location"}
    {m.editor_map_location()}
    <a class="font-medium underline underline-offset-2" href={note.href}>
      {m.editor_map_location_link()}
    </a>
  {:else if note?.kind === "archive"}
    {m.editor_map_archive()}
  {:else}
    {m.editor_map_pending()}
  {/if}
</div>
