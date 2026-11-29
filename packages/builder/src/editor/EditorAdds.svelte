<!--
  What is added on a wall (ADR 35 *Openings*, *Balconies*, #945, #947): a window, a French window,
  a front door, a garage door or a balcony, each in its usual size in the first free place on a
  wall of the selected building or part, else of the first building. The new item is picked.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import { ADD_ACTIONS } from "./adding.ts";
  import type { Action } from "./editor.ts";
  import { OPENING_WORDS } from "./row-words.ts";

  let { onact }: { onact: (action: Action) => void } = $props();

  const NAMES = {
    "add.window": OPENING_WORDS.window,
    "add.frenchWindow": OPENING_WORDS.frenchWindow,
    "add.frontDoor": OPENING_WORDS.frontDoor,
    "add.garageDoor": OPENING_WORDS.garageDoor,
    "add.balcony": m.editor_balcony,
  } satisfies Record<(typeof ADD_ACTIONS)[number], () => string>;
</script>

<section class="flex flex-col gap-1" aria-label={m.editor_add_on_wall()}>
  <h3 class="text-sm font-medium">{m.editor_add_on_wall()}</h3>
  {#each ADD_ACTIONS as item (item)}
    <Button
      variant="ghost"
      size="sm"
      class="justify-start"
      onclick={() => {
        onact(item);
      }}
    >
      {NAMES[item]()}
    </Button>
  {/each}
</section>
