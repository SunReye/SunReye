<!-- Whose data the region outlines Home ships are, on the About page: credited loaded site or not (ADR 33). -->
<script lang="ts">
  import type { Core } from "../api/core.ts";
  import * as Item from "@sunreye/ui/item";
  import { m } from "../paraglide/messages.js";

  let { core }: { core: Core } = $props();

  const outlines = $derived(core.outlineCredits());
</script>

{#await outlines then credits}
  {#if !("problem" in credits)}
    {#each credits as outline (outline.region)}
      <Item.Root class="rounded-none border-0">
        <Item.Content>
          <Item.Title class="text-[15px] font-normal">{m.about_outline()}</Item.Title>
          <Item.Description class="line-clamp-none [&_a]:underline [&_a]:underline-offset-2">
            {outline.credit}.
            <a href={outline.licenceUrl}>{outline.licence}</a>.
          </Item.Description>
        </Item.Content>
      </Item.Root>
    {/each}
  {/if}
{/await}
