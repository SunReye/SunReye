<!--
  The Buildings level's ready roofs to add (ADR 35 *Ready shapes*, #928): each placed in the first
  free place at its default size and selected.
-->
<script lang="ts">
  import type { ReadyRoof } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import { READY_ROOFS } from "./ready.ts";

  let { onact }: { onact: (action: Action) => void } = $props();

  const ROOFS = {
    satteldach: m.editor_roof_satteldach,
    pultdach: m.editor_roof_pultdach,
    flachdach: m.editor_roof_flachdach,
    walmdach: m.editor_roof_walmdach,
    zeltdach: m.editor_roof_zeltdach,
    mansarddach: m.editor_roof_mansarddach,
    mansardwalmdach: m.editor_roof_mansardwalmdach,
    tonnendach: m.editor_roof_tonnendach,
    versetztesPultdach: m.editor_roof_versetztes_pultdach,
    sheddach: m.editor_roof_sheddach,
    schmetterlingsdach: m.editor_roof_schmetterlingsdach,
    schleppdach: m.editor_roof_schleppdach,
    flachdachMitAttika: m.editor_roof_flachdach_mit_attika,
    krueppelwalmdach: m.editor_roof_krueppelwalmdach,
  } satisfies Record<ReadyRoof, () => string>;
</script>

<section class="flex flex-col gap-1" aria-label={m.editor_add_roof()}>
  <h3 class="text-sm font-medium">{m.editor_add_roof()}</h3>
  {#each READY_ROOFS as roof (roof)}
    <Button
      variant="ghost"
      size="sm"
      class="justify-start"
      onclick={() => {
        onact(`roof.${roof}`);
      }}
    >
      {ROOFS[roof]()}
    </Button>
  {/each}
</section>
