<!--
  The irradiance map's legend (ADR 37 *Colour scale*, ADR 21, #1001): its scale where there are
  samples to read, a note where the maps are not there yet, and nothing for a scene with no roof.
-->
<script lang="ts">
  import type { MapNote, Sighted } from "../maps/sight.ts";
  import EditorMapNote from "./EditorMapNote.svelte";
  import EditorMapScale from "./EditorMapScale.svelte";

  let { sighted, note }: { sighted: Sighted; note?: MapNote | undefined } = $props();
</script>

{#if sighted.maps === undefined}
  <EditorMapNote {note} />
{:else if sighted.scale.max > 0}
  <EditorMapScale {sighted} />
{/if}
