<!-- The editor on the same house, the Plan and the 3D camera side by side, its saves kept in memory. -->
<script lang="ts">
  import { Editor, fetchWasm, type Filter, type Store } from "@sunreye/builder/editor";
  import { HOUSE } from "#lib/house.ts";

  const FILTERS: readonly [Filter] = [
    {
      name: "roof",
      pickable: ["building", "part", "face", "edge", "point"],
      modes: ["select", "move", "rotate", "resize", "editShape", "line", "rectangle"],
    },
  ];

  let saved = $state(0);

  const store: Store = {
    save: async ({ appliesFrom }) => {
      saved += 1;

      return { appliesFrom, warnings: [] };
    },
  };
</script>

<main>
  <p role="status">Saved {saved} times</p>
  {#await fetchWasm() then wasm}
    <Editor
      {wasm}
      {store}
      filters={FILTERS}
      document={HOUSE}
      refusal={(code) => code}
      cameras="both"
    />
  {/await}
</main>
