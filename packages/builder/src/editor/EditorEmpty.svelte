<!--
  A level's list with nothing in it (ADR 35 *An empty list*, #1028): what goes there and its one way
  to add. The templates are the Buildings list's own empty state.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import type { Action } from "./editor.ts";
  import type { Empty } from "./empty-list.ts";

  let { empty, onact }: { empty: Empty; onact: (action: Action) => void } = $props();
</script>

<div class="flex flex-col items-start gap-3 px-1">
  <p class="text-sm text-muted-foreground">{empty.text}</p>
  {#if empty.add !== undefined}
    {@const { action, label } = empty.add}
    <Button
      variant="outline"
      onclick={() => {
        onact(action);
      }}
    >
      {label}
    </Button>
  {/if}
</div>
