<!--
  Opted in (ADR 33): the exact position held, when the image was last loaded, the load on the
  admin's word (again, or at last for a restored Home), and the opt-out that rounds it again.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import type { Core, Problem } from "../api/core.ts";
  import type { Site } from "../api/site.ts";
  import type { Location } from "../api/setup.ts";
  import { confirmed } from "../feedback.ts";
  import { getLocale } from "../paraglide/runtime.js";
  import { m } from "../paraglide/messages.js";
  import Refusal, { answered } from "../setup/Refusal.svelte";

  let {
    core,
    site,
    position,
    onchange,
  }: {
    core: Core;
    site: Site;
    /** The exact position the core holds. */
    position: Location | undefined;
    onchange: (site: Site) => void;
  } = $props();

  let refused = $state.raw<Problem>();
  let busy = $state(false);

  const loadedAt = $derived(
    site.loadedAt === undefined || site.loadedAt === null
      ? undefined
      : new Intl.DateTimeFormat(getLocale(), { dateStyle: "long" }).format(new Date(site.loadedAt)),
  );

  async function reload(): Promise<void> {
    busy = true;

    const answer = await core.reloadSite();

    busy = false;

    if ("problem" in answer) {
      refused = answered(answer);

      return;
    }

    onchange(answer);
  }

  async function optOut(): Promise<void> {
    busy = true;

    const answer = await core.optOutSite();

    busy = false;

    if ("problem" in answer) {
      refused = answered(answer);

      return;
    }

    confirmed(m.site_opted_out());
    onchange(answer);
  }
</script>

<p class="text-sm text-muted-foreground">
  {m.site_on({
    latitude: String(position?.latitude ?? ""),
    longitude: String(position?.longitude ?? ""),
  })}
</p>
<p class="text-sm text-muted-foreground">
  {loadedAt === undefined ? m.site_not_loaded() : m.site_loaded_at({ date: loadedAt })}
</p>
<p class="text-sm text-muted-foreground">{m.site_off_note()}</p>
<Refusal {refused} />
<Button variant="outline" class="self-end" disabled={busy} onclick={reload}>
  {loadedAt === undefined ? m.site_confirm() : m.site_reload()}
</Button>
<Button variant="destructive" class="self-end" disabled={busy} onclick={optOut}>
  {m.site_off()}
</Button>
