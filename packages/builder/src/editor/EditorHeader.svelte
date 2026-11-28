<!--
  The inspector's header (ADR 35 *Layout*, #928): Back, which drills out one step at a time, and
  the level's name. It stays in view when the inspector is a sheet pulled down.
-->
<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import { titleOf } from "./level-words.ts";
  import type { Level } from "./surfaces.ts";

  let {
    level,
    backable,
    onback,
  }: {
    level: Level | undefined;
    /** There is somewhere to go back to: the selection's level, or the root. */
    backable: boolean;
    onback: () => void;
  } = $props();
</script>

<header class="flex h-12 shrink-0 items-center gap-1 border-b border-border/60 px-2">
  {#if backable}
    <Button variant="ghost" size="icon-sm" aria-label={m.editor_back()} onclick={onback}>
      <ChevronLeft />
    </Button>
  {/if}
  <h2 class="px-1 text-sm font-semibold">{titleOf(level)}</h2>
</header>
