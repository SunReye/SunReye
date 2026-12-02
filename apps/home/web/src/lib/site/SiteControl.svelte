<!-- The site button for an admin, and the dialog it opens; the status is the core's say. -->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { ResponsiveSheet } from "@sunreye/builder/controls";
  import type { Core } from "../api/core.ts";
  import type { Site } from "../api/site.ts";
  import { m } from "../paraglide/messages.js";
  import SiteForm from "./SiteForm.svelte";

  let {
    core,
    site,
    ended,
    onchange,
  }: {
    core: Core;
    site: Site;
    /** How many loads have ended: the dialog closes at the next one after it opened. */
    ended: number;
    onchange: (site: Site) => void;
  } = $props();

  let openedAt = $state<number>();

  const open = $derived(openedAt === ended);
</script>

<Button variant="outline" class="self-start" onclick={() => (openedAt = ended)}>
  {site.optedIn ? m.site_action_loaded() : m.site_action()}
</Button>

<ResponsiveSheet
  bind:open={() => open, (next) => (openedAt = next ? ended : undefined)}
  label={m.site_action()}
  titled
>
  {#if open}
    <SiteForm
      {core}
      {site}
      onchange={(next) => {
        onchange(next);

        // A load that started shows its progress here; any other answer is the end of it.
        if (next.load.state !== "running") openedAt = undefined;
      }}
    />
  {/if}
</ResponsiveSheet>
