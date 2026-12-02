<!--
  How the site's load stands (ADR 33), in the dialog: its progress while it runs, and why the last
  one failed, which changed nothing.
-->
<script lang="ts">
  import type { Site } from "../api/site.ts";
  import { m } from "../paraglide/messages.js";
  import Refusal from "../setup/Refusal.svelte";

  let { load }: { load: Site["load"] } = $props();

  const REASONS = {
    network: m.site_reason_network,
    service: m.site_reason_service,
    malformed: m.site_reason_malformed,
    size: m.site_reason_size,
    blank: m.site_reason_blank,
    storage: m.site_reason_storage,
  } as const;

  const known = (reason: string): reason is keyof typeof REASONS => reason in REASONS;

  /** A reason in words; one this page does not know is told as the core gave it. */
  const said = (reason: string): string => (known(reason) ? REASONS[reason]() : reason);

  const failure = $derived(
    load.state === "failed" ? m.site_failed({ reason: said(load.reason ?? "") }) : undefined,
  );
</script>

{#if load.state === "running"}
  <p role="status" class="text-sm">{m.site_loading()}</p>
{/if}
<Refusal text={failure} />
