<!--
  Home's editor (#908, #931): the editor on the geometry engine, opened on the stored document of
  the layout in force, its Save written through the core's layout route, its car places offered
  the plant's loadpoints and the core's car-body upload (#951). The builder route and setup's
  layout step show it.
-->
<script lang="ts">
  import type { Core } from "../api/core.ts";
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
  import { BUILDER_SIZE, Editor, fetchWasm } from "@sunreye/builder/editor";
  import { problemText } from "../i18n/problems.ts";
  import { m } from "../paraglide/messages.js";
  import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
  import { homeGarage } from "./garage.ts";
  import { homeStore } from "./store.ts";

  let { core }: { core: Core } = $props();

  /** The engine's artifact and the stored document of the layout in force; none without one.
   * A garage that cannot be read holds nothing back: no loadpoint is offered, no body uploaded. */
  async function load(from: Core) {
    const [wasm, layout, garage] = await Promise.all([
      fetchWasm(),
      from.layout(),
      homeGarage(from).catch(() => null),
    ]);

    return {
      wasm,
      garage,
      store: homeStore(from),
      stored: "problem" in layout ? undefined : (layout.document ?? undefined),
    };
  }
</script>

{#await load(core)}
  <Skeleton class={["rounded-none", BUILDER_SIZE]} role="status" aria-label={m.builder_loading()} />
{:then { wasm, garage, store, stored }}
  <Editor
    {wasm}
    {store}
    garage={garage ?? undefined}
    filters={HOME_FILTERS}
    levels={HOME_LEVELS}
    document={stored}
    refusal={problemText}
  />
{/await}
