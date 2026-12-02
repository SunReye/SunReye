<!--
  An MPPT input's learned correction now and its last 30 days measured against the uncorrected
  model, as the core stores them (ADR 17, #1003); beside the input's strings. Nothing where the
  core stores none.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { Correction } from "./corrected.ts";
  import { shownNumber } from "./numbers.ts";

  let { correction }: { correction: Correction | undefined } = $props();

  const deviation = $derived.by(() => {
    const recent = correction?.recent;

    if (recent === undefined || recent.modelled <= 0) return null;

    const percent = (recent.measured / recent.modelled - 1) * 100;

    return `${percent < 0 ? "−" : "+"}${shownNumber(Math.abs(percent), 1)} %`;
  });
</script>

{#if correction !== undefined}
  <p class="px-1 text-xs text-muted-foreground tabular-nums">
    {m.editor_strings_correction({ factor: shownNumber(correction.factor, 2) })}
  </p>
  {#if correction.recent !== undefined}
    <p class="px-1 text-xs text-muted-foreground tabular-nums">
      {m.editor_strings_recent({
        measured: shownNumber(correction.recent.measured, 0),
        modelled: shownNumber(correction.recent.modelled, 0),
      })}{deviation === null ? "" : ` (${deviation})`}
    </p>
  {/if}
{/if}
