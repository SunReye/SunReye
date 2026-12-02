<!-- Settings › Plant: the plant timezone and location, as set up on the first run. -->
<script lang="ts">
  import DrillCard from "../components/drill-in/drill-card.svelte";
  import type { Core } from "../api/core";
  import LoadingRows from "../components/loading-rows.svelte";
  import { confirmed } from "../feedback.ts";
  import { m } from "../paraglide/messages.js";
  import PlantStep from "../setup/PlantStep.svelte";
  import SiteAction from "../site/SiteAction.svelte";
  import { SiteStatus } from "../site/status.svelte.ts";

  let { core }: { core: Core } = $props();

  async function load() {
    const [zone, location] = await Promise.all([core.timezone(), core.location()]);

    return {
      zone: "problem" in zone ? Intl.DateTimeFormat().resolvedOptions().timeZone : zone.name,
      location: "problem" in location ? undefined : location,
    };
  }

  const current = $derived.by(() => load());

  // svelte-ignore state_referenced_locally
  const status = new SiteStatus(core);

  const siteOn = $derived(
    status.site !== undefined && !("problem" in status.site) && status.site.optedIn,
  );
</script>

<DrillCard class="flex flex-col">
  {#await current}
    <LoadingRows rows={3} />
  {:then plant}
    <PlantStep
      {core}
      current={plant}
      {siteOn}
      action={m.settings_save()}
      ondone={() => {
        confirmed(m.settings_saved());
      }}
    />
    <div class="flex flex-col px-4 pb-4">
      <SiteAction {core} {status} />
    </div>
  {/await}
</DrillCard>
