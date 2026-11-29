<!--
  The obstacles to add (ADR 35 *Obstacles*, #950): a box, a cylinder, a broadleaf, a conifer or a
  hedge, each in its usual size on the ground under the screen's middle. The new one is picked.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import { GROUND_ACTIONS } from "./ground-adding.ts";
  import { GROUND_WORDS } from "./ground-words.ts";

  let { onact }: { onact: (action: Action) => void } = $props();
</script>

<section class="flex flex-col gap-1" aria-label={m.editor_add_obstacle()}>
  <h3 class="text-sm font-medium">{m.editor_add_obstacle()}</h3>
  {#each GROUND_ACTIONS as item (item)}
    <Button
      variant="ghost"
      size="sm"
      class="justify-start"
      onclick={() => {
        onact(item);
      }}
    >
      {GROUND_WORDS[item]()}
    </Button>
  {/each}
</section>
