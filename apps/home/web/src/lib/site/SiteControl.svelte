<!-- The site button for an admin, and the dialog it opens; the status is the core's say. -->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { ResponsiveSheet } from "@sunreye/builder/controls";
  import type { Core } from "../api/core.ts";
  import type { Site } from "../api/site.ts";
  import { m } from "../paraglide/messages.js";
  import SiteForm from "./SiteForm.svelte";

  let { core, site, onchange }: { core: Core; site: Site; onchange: (site: Site) => void } =
    $props();

  let open = $state(false);

  /** Whether a load ran when the status was last looked at: its end closes the dialog. */
  let ran = false;

  $effect(() => {
    const running = site.load.state === "running";

    if (ran && !running && site.load.state === "idle") open = false;

    ran = running;
  });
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
        onchange(next);

        // A load that started shows its progress here; any other answer is the end of it.
        if (next.load.state !== "running") open = false;
      }}
    />
  {/if}
</ResponsiveSheet>
