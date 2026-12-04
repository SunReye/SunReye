<!-- A roof face's covering is a note (ADR 35). -->
<script lang="ts">
  import type { Covering } from "@sunreye/scene";
  import { m } from "../paraglide/messages.js";
  import EditorChoice from "./EditorChoice.svelte";
  import { COVERINGS, UNKNOWN } from "./properties.ts";

  let {
    current,
    mixed = false,
    onchoose,
  }: {
    current: Covering | undefined;
    mixed?: boolean;
    onchoose: (chosen: string) => void;
  } = $props();

  const choices = [
    { value: UNKNOWN, label: m.editor_covering_unknown() },
    ...Object.entries(COVERINGS).map(([value, name]) => ({ value, label: name() })),
  ];
</script>

<EditorChoice
  title={m.editor_property_covering()}
  current={current ?? UNKNOWN}
  {choices}
  {mixed}
  {onchoose}
/>
