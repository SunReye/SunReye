<!--
  Not opted in (ADR 33): what is fetched and from whom, and the exact position as a latitude and
  longitude, typed. No geocoding and no browser geolocation, which may ask a third party. Nothing
  is stored or fetched until the admin confirms.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import type { Core, Problem } from "../api/core.ts";
  import type { Site } from "../api/site.ts";
  import type { Location } from "../api/setup.ts";
  import { confirmed } from "../feedback.ts";
  import { m } from "../paraglide/messages.js";
  import CoordinateFields from "../setup/CoordinateFields.svelte";
  import Refusal, { answered } from "../setup/Refusal.svelte";
  import { coordinate } from "../setup/coordinate.ts";

  let {
    core,
    site,
    position,
    onchange,
  }: {
    core: Core;
    site: Site;
    /** The stored, rounded location: where the fields start. */
    position: Location | undefined;
    onchange: (site: Site) => void;
  } = $props();

  // The fields start from the stored location as text; the admin's edits own them after.
  // svelte-ignore state_referenced_locally
  let latitudeText = $state(String(position?.latitude ?? ""));

  // svelte-ignore state_referenced_locally
  let longitudeText = $state(String(position?.longitude ?? ""));

  let refused = $state.raw<Problem>();
  let busy = $state(false);

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();

    const latitude = coordinate(latitudeText);
    const longitude = coordinate(longitudeText);

    if (latitude === undefined || longitude === undefined) return;

    busy = true;

    const answer = await core.optInSite({ latitude, longitude });

    busy = false;

    if ("problem" in answer) {
      refused = answered(answer);

      return;
    }

    confirmed(m.site_opted_in());
    onchange(answer);
  }
</script>

<p class="text-sm">{m.site_what({ regions: site.regions.join(", ") })}</p>
<p class="text-sm text-muted-foreground">{m.site_whom()}</p>
<form class="flex flex-col gap-3" onsubmit={submit}>
  <CoordinateFields bind:latitude={latitudeText} bind:longitude={longitudeText} />
  <Refusal {refused} />
  <Button type="submit" class="self-end" disabled={busy}>{m.site_confirm()}</Button>
</form>
