<!--
  A string's modules in order on its page (#1027): a row for each roof face, railing side or rack
  field they lie on in turn, numbered from 1.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { Run } from "./string-page.ts";
  import { placeWords } from "./words.ts";

  let { runs }: { runs: readonly Run[] } = $props();
</script>

{#if runs.length > 0}
  <div class="flex flex-col" role="group" aria-label={m.editor_string_order()}>
    <h3 class="px-1 pt-1 pb-1 text-xs font-medium text-muted-foreground">
      {m.editor_string_order()}
    </h3>
    {#each runs as run (run.from)}
      <p class="flex min-h-9 items-center gap-3 px-1 text-sm touch:min-h-11">
        <span class="w-16 shrink-0 tabular-nums">
          {m.editor_string_run({ from: run.from, to: run.to })}
        </span>
        <span class="min-w-0 flex-1 truncate text-muted-foreground">{placeWords(run)}</span>
      </p>
    {/each}
  </div>
{/if}
