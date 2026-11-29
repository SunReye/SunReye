<!--
  Home's editor (#908, #931): the editor on the geometry engine, opened on the stored document of
  the layout in force, its Save written through the core's layout route, its car places offered
  the plant's loadpoints and the core's car-body upload (#951), its Modules level the core's
  module types and its catalogue's (#957). The builder route and setup's layout step show it.
-->
<script lang="ts">
  import type { Core } from "../api/core.ts";
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
  import { BUILDER_SIZE, Editor, fetchWasm } from "@sunreye/builder/editor";
  import { problemText } from "../i18n/problems.ts";
  import { m } from "../paraglide/messages.js";
  import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
  import { libraryOf } from "./library.ts";
  import { homeGarage } from "./garage.ts";
  import { homeStore } from "./store.ts";

  let { core }: { core: Core } = $props();

  /** The engine's artifact and the stored document of the layout in force; none without one. */
  async function load(from: Core) {
    const [wasm, layout, garage, types, catalogue] = await Promise.all([
      fetchWasm(),
      from.layout(),
      homeGarage(from),
      from.moduleTypes(),
      from.moduleCatalogue(),
    ]);

    return {
      wasm,
      garage,
      library: libraryOf(
        "problem" in types ? [] : types,
        "problem" in catalogue ? { sheets: [] } : catalogue,
      ),
      store: homeStore(from),
      stored: "problem" in layout ? undefined : (layout.document ?? undefined),
    };
  }
</script>

{#await load(core)}
  <Skeleton class={["rounded-none", BUILDER_SIZE]} role="status" aria-label={m.builder_loading()} />
{:then { wasm, garage, library, store, stored }}
  <Editor
    {wasm}
    {store}
    {garage}
    {library}
    filters={HOME_FILTERS}
    levels={HOME_LEVELS}
    document={stored}
    refusal={problemText}
  />
{/await}
