<script lang="ts">
  import { useCore } from "../../lib/shell/core.ts";
  import { Button } from "@sunreye/ui/button";
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
  import { BUILDER_SIZE, Editor, fetchWasm } from "@sunreye/builder/editor";
  import { HOME_FILTERS, HOME_LEVELS } from "../../lib/editor/filters.ts";
  import { homeStore } from "../../lib/editor/store.ts";
  import { problemText } from "../../lib/i18n/problems.ts";
  import { m } from "../../lib/paraglide/messages.js";

  const core = useCore();

  const store = homeStore(core);

  const webgl2 = document.createElement("canvas").getContext("webgl2") !== null;

  /** The engine's artifact and the stored document of the layout in force; none without one. */
  async function load() {
    const [wasm, layout] = await Promise.all([fetchWasm(), core.layout()]);

    return { wasm, stored: "problem" in layout ? undefined : (layout.document ?? undefined) };
  }
</script>

<main>
  {#if webgl2}
    {#await load()}
      <Skeleton
        class={["rounded-none", BUILDER_SIZE]}
        role="status"
        aria-label={m.builder_loading()}
      />
    {:then { wasm, stored }}
      <Editor
        {wasm}
        {store}
        filters={HOME_FILTERS}
        levels={HOME_LEVELS}
        document={stored}
        refusal={problemText}
      />
    {/await}
  {:else}
    <div class="flex flex-col items-start gap-3 p-6">
      <p>{m.builder_no_webgl()}</p>
      <Button variant="outline" href="#/">{m.builder_form()}</Button>
    </div>
  {/if}
</main>
