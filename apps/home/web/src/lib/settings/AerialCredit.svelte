<!-- The credit of the site data loaded on the About page (ADR 26, 33): none while none is, which the core says. -->
<script lang="ts">
  import type { Core } from "../api/core.ts";
  import * as Item from "@sunreye/ui/item";
  import { m } from "../paraglide/messages.js";

  let { core }: { core: Core } = $props();

  const loaded = $derived(core.aerialFrame());
</script>

{#await loaded then frame}
  {#if !("problem" in frame)}
    <Item.Root class="rounded-none border-0">
      <Item.Content>
        <Item.Title class="text-[15px] font-normal">{m.about_site()}</Item.Title>
        <Item.Description class="line-clamp-none [&_a]:underline [&_a]:underline-offset-2">
          {frame.credit}.
          <a href={frame.licenceUrl}>{frame.licence}</a>.
        </Item.Description>
      </Item.Content>
    </Item.Root>
  {/if}
{/await}
