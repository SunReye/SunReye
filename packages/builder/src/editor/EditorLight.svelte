<!--
  A glass opening's night light (#946, ADR 35 *Night light per opening*): Automatisch, Leuchtet or
  Dunkel, each one `set`; nothing for any other object, a garage door included.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import EditorChoice from "./EditorChoice.svelte";
  import type { Entry } from "./editor.ts";
  import type { Inspected } from "./picking.ts";
  import { LIGHTS, lit } from "./properties.ts";

  let { one, onenter }: { one: Inspected; onenter: (entry: Entry) => void } = $props();

  const light = $derived(one.values?.kind === "opening" ? one.values.light : undefined);
  const choices = LIGHTS().map(([value, label]) => ({ value, label }));
</script>

{#if light !== undefined}
  <EditorChoice
    title={m.editor_property_light()}
    {choices}
    current={light}
    onchoose={(chosen) => {
      const option = choices.find(({ value }) => value === chosen);

      if (option !== undefined) onenter(lit([one.id], option.value));
    }}
  />
{/if}
