<!--
  Home's editor (#908, #931): the editor on the geometry engine, opened on the stored document of
  the layout in force, its Save written through the core's layout route, its car places offered the
  plant's loadpoints and the core's car-body upload (#951), its Modules level the core's module
  types and its catalogue's (#957) and the catalogue's optimizer and micro-inverter types (#969,
  #971), its Strings level the plant's inverters (#959), its Equipment level the plant's devices
  with their kinds (#977). A plant without a layout opens on a new
  document, given its key here (ADR 34). The builder route and setup's layout step show it.
-->
<script lang="ts">
  import type { Core } from "../api/core.ts";
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
  import { BUILDER_SIZE, Editor, fetchWasm, keyed } from "@sunreye/builder/editor";
  import { problemText } from "../i18n/problems.ts";
  import { m } from "../paraglide/messages.js";
  import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
  import { invertersOf, plantOf } from "./inverters.ts";
  import { libraryOf, microInvertersOf, optimizersOf } from "./library.ts";
  import { homeGarage } from "./garage.ts";
  import { homeStore } from "./store.ts";

  let { core }: { core: Core } = $props();

  /** The engine's artifact and the stored document of the layout in force; none without one. */
  async function load(from: Core) {
    const [wasm, layout, garage, types, catalogue, devices, capabilities] = await Promise.all([
      fetchWasm(),
      from.layout(),
      homeGarage(from),
      from.moduleTypes(),
      from.moduleCatalogue(),
      from.devices(),
      from.capabilities(),
    ]);

    const sheets = "problem" in catalogue ? { sheets: [] } : catalogue;
    const listed = "problem" in devices ? [] : devices;
    const supports = "problem" in capabilities ? {} : capabilities.devices;

    return {
      wasm,
      garage,
      library: libraryOf("problem" in types ? [] : types, sheets),
      optimizers: optimizersOf(sheets),
      microInverters: microInvertersOf(sheets),
      store: homeStore(from),
      stored: keyed("problem" in layout ? undefined : (layout.document ?? undefined)),
      inverters: invertersOf(listed, supports),
      plant: plantOf(listed, supports),
    };
  }
</script>

{#await load(core)}
  <Skeleton class={["rounded-none", BUILDER_SIZE]} role="status" aria-label={m.builder_loading()} />
{:then { wasm, garage, library, optimizers, microInverters, store, stored, inverters, plant }}
  <Editor
    {wasm}
    {store}
    {garage}
    {library}
    {optimizers}
    {microInverters}
    devices={inverters}
    {plant}
    filters={HOME_FILTERS}
    levels={HOME_LEVELS}
    document={stored}
    refusal={problemText}
  />
{/await}
