<!--
  A "＋" (ADR 35 *The inspector*, #1025): the one way a list or a page adds what it holds. It opens
  the runs of adds the level, building or roof face offers; none offered, it is not there.
-->
<script lang="ts">
  import Plus from "@lucide/svelte/icons/plus";
  import { Button } from "@sunreye/ui/button";
  import * as DropdownMenu from "@sunreye/ui/dropdown-menu";
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry } from "./editor.ts";
  import type { Plus as Adds } from "./plus.ts";

  let {
    groups,
    onact,
    onenter,
  }: {
    groups: readonly Adds[];
    onact: (action: Action) => void;
    /** An add with a value: a string without modules; none where nothing adds with one. */
    onenter?: (entry: Entry) => void;
  } = $props();
</script>

{#if groups.length > 0}
  <DropdownMenu.Root>
    <DropdownMenu.Trigger>
      {#snippet child({ props })}
        <Button {...props} variant="ghost" size="icon-sm" aria-label={m.editor_add()}>
          <Plus />
        </Button>
      {/snippet}
    </DropdownMenu.Trigger>
    <DropdownMenu.Content
      align="end"
      class="max-h-[min(24rem,var(--bits-dropdown-menu-content-available-height))] w-52 overflow-y-auto"
    >
      {#each groups as { title, items } (title ?? "all")}
        <DropdownMenu.Group>
          {#if title !== undefined}
            <DropdownMenu.Label>{title}</DropdownMenu.Label>
          {/if}
          {#each items as add (add.label)}
            <DropdownMenu.Item
              class="min-h-9 touch:min-h-11"
              onSelect={() => {
                if ("entry" in add) onenter?.(add.entry);
                else onact(add.action);
              }}
            >
              {add.label}
            </DropdownMenu.Item>
          {/each}
        </DropdownMenu.Group>
      {/each}
    </DropdownMenu.Content>
  </DropdownMenu.Root>
{/if}
