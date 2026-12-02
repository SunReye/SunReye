<!-- The plant timezone and location: setup's second step, and Settings › Plant later. -->
<script lang="ts">
  import LocateFixed from "@lucide/svelte/icons/locate-fixed";
  import type { Core, Problem } from "../api/core.ts";
  import type { Location } from "../api/setup.ts";
  import { Button } from "@sunreye/ui/button";
  import ComboboxField from "../components/combobox-field.svelte";
  import FormField from "../components/form-field.svelte";
  import { m } from "../paraglide/messages.js";
  import { coordinate } from "./coordinate.ts";
  import CoordinateFields from "./CoordinateFields.svelte";
  import Refusal, { answered, refusedInline } from "./Refusal.svelte";

  let {
    core,
    ondone,
    current,
    action = m.setup_next(),
    siteOn = false,
  }: {
    core: Core;
    ondone: () => void;
    /** What the plant holds already, when it is changed later in the settings. */
    current?: { readonly zone: string; readonly location: Location | undefined };
    /** The submit button's label. */
    action?: string;
    /** Public site data is on: the position is the site context's, shown and not edited here. */
    siteOn?: boolean;
  } = $props();

  // Only a secure page may ask; a core reached over plain HTTP on the LAN is not one.
  const locatable = $derived(!siteOn && isSecureContext && "geolocation" in navigator);

  // The browser's zone is most often the plant's. The field starts from it or the stored zone, and
  // the admin's pick owns it after.
  // svelte-ignore state_referenced_locally
  let zone = $state(current?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);

  const id = $props.id();

  // The fields start from the stored plant as text, typed with the locale's decimal key; the
  // admin's edits own them after.
  // svelte-ignore state_referenced_locally
  let latitudeText = $state(String(current?.location?.latitude ?? ""));

  // As the latitude.
  // svelte-ignore state_referenced_locally
  let longitudeText = $state(String(current?.location?.longitude ?? ""));

  // The zone held or guessed is listed even where the browser's list leaves it out, such as UTC.
  // svelte-ignore state_referenced_locally
  const zones = [...new Set([zone, ...Intl.supportedValuesOf("timeZone")])];

  let refused = $state.raw<Problem>();

  let kept = $state.raw<string>();

  /** Four decimals: about ten metres, plenty for the sun. */
  const round = (degrees: number) => Math.round(degrees * 1e4) / 1e4;

  function locate(): void {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        kept = undefined;
        latitudeText = String(round(coords.latitude));
        longitudeText = String(round(coords.longitude));
      },
      () => {
        kept = m.plant_here_refused();
        refusedInline();
      },
    );
  }

  /** The typed place, or none while either coordinate is not a number. */
  function placeOf(north: string, east: string): Location | undefined {
    const latitude = coordinate(north);
    const longitude = coordinate(east);

    return latitude === undefined || longitude === undefined ? undefined : { latitude, longitude };
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();

    const location = siteOn ? undefined : placeOf(latitudeText, longitudeText);

    if (!siteOn && location === undefined) return;

    const set = await core.setTimezone(zone);
    const placed = set ?? (location === undefined ? undefined : await core.setLocation(location));

    refused = placed !== undefined && "problem" in placed ? answered(placed) : undefined;

    if (refused === undefined) ondone();
  }
</script>

<form onsubmit={submit} class="flex flex-col gap-4 p-4">
  {#if current === undefined}<p class="text-sm text-muted-foreground">{m.plant_hint()}</p>{/if}
  <FormField label={m.plant_timezone()}>
    {#snippet children({ id })}
      <ComboboxField
        {id}
        bind:value={zone}
        options={zones}
        search={m.plant_timezone_search()}
        none={m.plant_timezone_none()}
      />
    {/snippet}
  </FormField>
  <CoordinateFields bind:latitude={latitudeText} bind:longitude={longitudeText} readonly={siteOn} />
  {#if siteOn}<p class="text-sm text-muted-foreground">{m.plant_location_site()}</p>{/if}
  {#if locatable}
    <Button variant="outline" class="self-start" onclick={locate}>
      <LocateFixed data-icon="inline-start" />
      {m.plant_here()}
    </Button>
  {/if}
  <Refusal {refused} text={kept} />
  <Button type="submit" class="w-full sm:w-auto sm:self-end">{action}</Button>
</form>
