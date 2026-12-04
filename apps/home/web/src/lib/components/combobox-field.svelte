<!-- Search a long list in the shared picker shell. -->
<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import ChevronsUpDown from "@lucide/svelte/icons/chevrons-up-down";
  import { ResponsiveSheet } from "@sunreye/builder/controls";
  import { Button } from "@sunreye/ui/button";
  import * as Command from "./ui/command/index.js";

  let {
    value = $bindable(),
    options,
    id,
    search,
    none,
  }: {
    value: string;
    options: readonly string[];
    /** A visible label points at it. */
    id: string;
    /** The search box's placeholder. */
    search: string;
    /** What the list says when nothing matches. */
    none: string;
  } = $props();

  let open = $state(false);
  const popup = $props.id();
</script>

<Button
  {id}
  role="combobox"
  aria-haspopup="dialog"
  aria-controls={open ? popup : undefined}
  aria-expanded={open}
  variant="outline"
  class="w-full justify-between font-normal touch:h-11"
  onclick={() => (open = true)}
>
  <span class="truncate">{value}</span>
  <ChevronsUpDown class="text-muted-foreground" />
</Button>

<ResponsiveSheet bind:open id={popup} label={search} titled picker>
  <div class="min-h-0 px-5 pb-2" data-vaul-no-drag>{@render list()}</div>
</ResponsiveSheet>

{#snippet list()}
  <Command.Root>
    <Command.Input placeholder={search} />
    <Command.List>
      <Command.Empty>{none}</Command.Empty>
      <Command.Group>
        {#each options as option (option)}
          <Command.Item
            value={option}
            onSelect={() => {
              value = option;
              open = false;
            }}
          >
            {option}
            <Check class={["ml-auto", option !== value && "invisible"]} />
          </Command.Item>
        {/each}
      </Command.Group>
    </Command.List>
  </Command.Root>
{/snippet}
