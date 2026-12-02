<!-- The site button for an admin, and the dialog it opens; it keeps what the core last said. -->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { ResponsiveSheet } from "@sunreye/builder/controls";
  import type { Core } from "../api/core.ts";
  import type { Site } from "../api/site.ts";
  import { m } from "../paraglide/messages.js";
  import SiteForm from "./SiteForm.svelte";

  let { core, site: first }: { core: Core; site: Site } = $props();

  // The core's answer to each opt-in and opt-out owns it after.
  // svelte-ignore state_referenced_locally
  let site = $state.raw(first);

  let open = $state(false);
</script>

<Button variant="outline" class="self-start" onclick={() => (open = true)}>
  {site.optedIn ? m.site_action_loaded() : m.site_action()}
</Button>

<ResponsiveSheet bind:open label={m.site_action()} titled>
  {#if open}
    <SiteForm
      {core}
      {site}
      onchange={(next) => {
        site = next;
        open = false;
      }}
    />
  {/if}
</ResponsiveSheet>
