<!--
  "Load site from public data" (ADR 33): the button that opens the opt-in dialog, in the builder's
  Surroundings level and in the plant settings. Only an admin is offered it: a viewer's read of the
  site is refused, and nothing shows.
-->
<script lang="ts">
  import type { Core } from "../api/core.ts";
  import SiteControl from "./SiteControl.svelte";

  let { core }: { core: Core } = $props();

  const asked = $derived(core.site());
</script>

{#await asked then site}
  {#if !("problem" in site)}
    <SiteControl {core} {site} />
  {/if}
{/await}
