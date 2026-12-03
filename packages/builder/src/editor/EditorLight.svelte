<!--
  A glass opening's night light (#946, ADR 35 *Night light per opening*): Automatisch, Leuchtet or
  Dunkel, each one `set`; nothing for any other object, a garage door included.
-->
<script lang="ts">
  import { Segmented } from "@sunreye/ui/segmented";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import type { Inspected } from "./picking.ts";
  import { LIGHTS, lit } from "./properties.ts";

  let { one, onenter }: { one: Inspected; onenter: (entry: Entry) => void } = $props();

  const light = $derived(one.values?.kind === "opening" ? one.values.light : undefined);
</script>

{#if light !== undefined}
  <div class="flex flex-col gap-1.5">
    <h3 class="px-1 text-xs font-medium text-muted-foreground">{m.editor_property_light()}</h3>
    <Segmented
      fill
      options={LIGHTS()}
      value={light}
      onchange={(chosen) => {
        onenter(lit([one.id], chosen));
      }}
      label={m.editor_property_light()}
    />
  </div>
{/if}
