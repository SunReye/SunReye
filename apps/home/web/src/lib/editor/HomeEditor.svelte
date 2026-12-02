<!--
  Home's editor (#908, #931): the editor on the geometry engine, opened on the stored document of
  the layout in force, its Save written through the core's layout route, its car places offered the
  plant's loadpoints and the core's car-body upload (#951), its Modules level the core's module
  types and its catalogue's (#957) and the catalogue's optimizer and micro-inverter types (#969,
  #971), its Strings level the plant's inverters (#959), its Equipment level the plant's devices
  with their kinds (#977), its time slider the plant's place, zone and production per string and
  its Strings level each MPPT input's correction (#1003). A plant without a layout opens on a new
  document, given its key here (ADR 34). The builder route and setup's layout step show it.
-->
<script lang="ts">
  import type { Core } from "../api/core.ts";
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
  import { BUILDER_SIZE, Editor } from "@sunreye/builder/editor";
  import { problemText } from "../i18n/problems.ts";
  import SiteAction from "../site/SiteAction.svelte";
  import { m } from "../paraglide/messages.js";
  import { FollowedAerial } from "./aerial.svelte.ts";
  import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
  import { CLOCK, loaded } from "./loaded.ts";
  import { Followed } from "./typical-year.ts";

  let { core }: { core: Core } = $props();

  const opening = $derived(loaded(core));

  /** The year's run the Ertrag level and the map take, or why there is none, asked again while
   * the core makes it. */
  const followed = $derived.by(() => {
    const [opened, from] = [opening, core];

    return new Followed(
      async () => (await opened).ertrag,
      () => from.typicalYear(),
      CLOCK.after,
    );
  });

  const ertrag = $derived(followed.current);

  const run = $derived(ertrag !== undefined && "run" in ertrag ? ertrag.run : undefined);
  const note = $derived(ertrag !== undefined && "note" in ertrag ? ertrag.note : undefined);

  /** The image the site context holds, and where the site stands. */
  // svelte-ignore state_referenced_locally
  const aerial = new FollowedAerial(core);

  const mapNote = $derived(ertrag !== undefined && "map" in ertrag ? ertrag.map : undefined);
</script>

{#await opening}
  <Skeleton class={["rounded-none", BUILDER_SIZE]} role="status" aria-label={m.builder_loading()} />
{:then opened}
  {@const { wasm, results, garage, library, optimizers, microInverters, store, stored } = opened}
  <Editor
    {wasm}
    {results}
    {run}
    {note}
    {mapNote}
    {store}
    {garage}
    {library}
    {optimizers}
    {microInverters}
    devices={opened.inverters}
    plant={opened.plant}
    timed={opened.timed}
    filters={HOME_FILTERS}
    levels={HOME_LEVELS}
    document={stored}
    refusal={problemText}
    aerial={aerial.current}
    onhere={aerial.here}
  >
    {#snippet surroundings()}
      <SiteAction {core} status={aerial.status} />
    {/snippet}
  </Editor>
{/await}
