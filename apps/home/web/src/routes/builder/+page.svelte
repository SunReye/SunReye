<script lang="ts">
  import { useCore } from "../../lib/shell/core.ts";
  import { Button } from "@sunreye/ui/button";
  import HomeEditor from "../../lib/editor/HomeEditor.svelte";
  import { m } from "../../lib/paraglide/messages.js";

  const core = useCore();

  const webgl2 = document.createElement("canvas").getContext("webgl2") !== null;
</script>

<main>
  {#if webgl2}
    <HomeEditor {core} />
  {:else}
    <div class="flex flex-col items-start gap-3 p-6">
      <p>{m.builder_no_webgl()}</p>
      <Button variant="outline" href="#/">{m.builder_form()}</Button>
    </div>
  {/if}
</main>
