<!--
  What to add on the ground (ADR 35 *Obstacles*, *Surroundings*, *Car places*, #950, #951): a
  box, a cylinder, a broadleaf, a conifer or a hedge, and a ground surface, a fence or a car place,
  each in its usual size on the ground under the screen's middle. The new one is picked.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import { OBSTACLE_ACTIONS, SURROUNDING_ACTIONS, type Grounding } from "./ground-adding.ts";
  import { surroundingsOf } from "./surroundings.ts";
  import { GROUND_WORDS } from "./ground-words.ts";

  let {
    onact,
    host = false,
  }: {
    onact: (action: Action) => void;
    /** The inspector's page shows what the host put on the level, not the phone's add menu. */
    host?: boolean;
  } = $props();

  /** What the host shows before the adds: Home's site action (ADR 33). */
  const lent = surroundingsOf();
  const hosted = $derived(lent());

  const SECTIONS = [
    { title: m.editor_add_obstacle, items: OBSTACLE_ACTIONS },
    { title: m.editor_add_surroundings, items: SURROUNDING_ACTIONS },
  ] satisfies { title: () => string; items: readonly Grounding[] }[];
</script>

{#if host && hosted}
  {@render hosted()}
{/if}

{#each SECTIONS as { title, items } (title)}
  <section class="flex flex-col gap-1" aria-label={title()}>
    <h3 class="text-sm font-medium">{title()}</h3>
    {#each items as item (item)}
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
{/each}
