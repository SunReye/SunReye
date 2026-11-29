<!-- A stored scene, shown and never edited. -->
<script lang="ts">
  import { SceneView } from "@sunreye/builder";
  import { fetchWasm } from "@sunreye/builder/canvas";
  import { HOUSE } from "#lib/house.ts";

  let drawn = $state(false);
</script>

{#await fetchWasm() then wasm}
  <main class="flex h-screen flex-col gap-4 p-4">
    <p role="status">{drawn ? "Scene drawn" : "Drawing"}</p>
    <div class="min-h-0 flex-1">
      <SceneView
        {wasm}
        document={HOUSE}
        kept="consumer.view"
        onready={() => {
          drawn = true;
        }}
      />
    </div>
  </main>
{/await}
