<!--
  One row of the context menu (ADR 31 *The menu*, #1016): an icon, a word and its key, or a tick
  where it is the mode in force or a ticked choice, lit where Enter takes it; the reason under it
  where it cannot be done here. Chosen, it asks the editor, which closes the menu where the step is taken.
-->
<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import * as ContextMenu from "@sunreye/ui/context-menu";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import type { Item } from "./menu.ts";
  import { iconOf } from "./menu-icons.ts";
  import { keyOf } from "./menu-shape.ts";
  import { worded } from "./words.ts";

  let {
    item,
    label,
    current = false,
    plain = false,
    onact,
  }: {
    item: Item;
    /** What the row says. */
    label: string;
    /** It is the mode in force: ticked in place of its key. */
    current?: boolean;
    /** A row of a submenu names the thing alone: no icon. */
    plain?: boolean;
    onact: (action: Action, chosen: "menu") => void;
  } = $props();

  const { action, why } = $derived(item);
  const Icon = $derived(iconOf(action));
  const key = $derived(item.enter === true ? m.editor_key_enter() : keyOf(action));
  const ticked = $derived(current || item.ticked === true);
  const lit = $derived(item.enter === true);
  const destructive = $derived(action === "delete" || action === "clearFace");
</script>

{#snippet leading()}
  <span class="flex size-4 shrink-0 items-center justify-center">
    {#if Icon !== undefined}
      <Icon class="size-[15px] opacity-75" />
    {/if}
  </span>
{/snippet}

{#snippet trailing()}
  {#if ticked}
    <Check data-slot="tick" class="size-3.5" aria-label={m.editor_menu_current()} />
  {:else if key !== undefined}
    <ContextMenu.Shortcut class="font-mono text-[10.5px] tracking-normal">
      {key}
    </ContextMenu.Shortcut>
  {/if}
{/snippet}

<ContextMenu.Item
  variant={destructive ? "destructive" : "default"}
  disabled={why !== undefined}
  aria-current={ticked ? "true" : undefined}
  data-enter={lit ? "" : undefined}
  class={[
    "min-h-7 flex-wrap gap-x-2 gap-y-0 px-2 py-0.5 text-[12.5px] touch:min-h-10.5",
    // The action Enter takes, in a mode's own menu.
    lit && "bg-accent",
  ]}
  onSelect={(event) => {
    // The controller closes the menu where the step is taken; a refused one leaves it open.
    event.preventDefault();
    onact(action, "menu");
  }}
>
  {#if !plain}
    {@render leading()}
  {/if}
  <span class={["flex-1", ticked && "font-semibold"]}>{label}</span>
  {@render trailing()}
  {#if why !== undefined}
    <!-- Cannot be done here: it says why instead of being chosen. -->
    <span class="basis-full pl-6 text-[10.5px] leading-tight text-muted-foreground">
      {worded(why)}
    </span>
  {/if}
</ContextMenu.Item>
