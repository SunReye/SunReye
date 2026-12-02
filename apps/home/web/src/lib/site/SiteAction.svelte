<!--
  "Load site from public data" (ADR 33): the button that opens the opt-in dialog, in the builder's
  Surroundings level and in the plant settings. Only an admin is offered it: a viewer's read of the
  site is refused, and nothing shows. The host may lend the status it follows, as the editor does
  to draw the image it loads.
-->
<script lang="ts">
  import type { Core } from "../api/core.ts";
  import SiteControl from "./SiteControl.svelte";
  import { SiteStatus, type After } from "./status.svelte.ts";

  let {
    core,
    status: lent,
    after,
  }: {
    core: Core;
    status?: SiteStatus;
    /** What waits between the status's reads: the page's timers unless a test lends its own. */
    after?: After;
  } = $props();

  // svelte-ignore state_referenced_locally
  const status = lent ?? new SiteStatus(core, after);
  const site = $derived(status.site);
</script>

{#if site !== undefined && !("problem" in site)}
  <SiteControl {core} {site} ended={status.ended} onchange={(next) => (status.site = next)} />
{/if}
