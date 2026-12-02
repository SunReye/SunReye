<!--
  The opt-in dialog's content (ADR 33): the opt-in with what is fetched and from whom, or, once the
  admin opted in, the position held and the opt-out. It reads the stored location once.
-->
<script lang="ts">
  import type { Core } from "../api/core.ts";
  import type { Site } from "../api/site.ts";
  import SiteLoad from "./SiteLoad.svelte";
  import SiteOff from "./SiteOff.svelte";
  import SiteOn from "./SiteOn.svelte";

  let { core, site, onchange }: { core: Core; site: Site; onchange: (site: Site) => void } =
    $props();
</script>

{#await core.location() then read}
  {@const position = "problem" in read ? undefined : read}
  <div class="flex flex-col gap-3 px-4 pb-1">
    <SiteLoad load={site.load} />
    {#if site.optedIn}
      <SiteOn {core} {site} {position} {onchange} />
    {:else}
      <SiteOff {core} {site} {position} {onchange} />
    {/if}
  </div>
{/await}
