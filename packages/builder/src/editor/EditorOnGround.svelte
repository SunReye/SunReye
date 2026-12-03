<!--
  What one thing on the ground carries that no handle sizes (#951, ADR 35): a ground surface's and
  a fence's finish, and a car place's own. Each choice is one `set`, one undo step.
-->
<script lang="ts">
  import type { Derived, Id } from "@sunreye/scene";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import EditorCarPlace from "./EditorCarPlace.svelte";
  import EditorChoice from "./EditorChoice.svelte";
  import { FENCE_FINISHES, finished, SURFACE_FINISHES } from "./properties.ts";

  let {
    id,
    values,
    onenter,
  }: { id: Id; values: Derived | undefined; onenter: (entry: Entry) => void } = $props();

  function send(entry: Entry | undefined): void {
    if (entry !== undefined) onenter(entry);
  }

  /** Each of `finishes` as a choice. */
  const choices = (finishes: Readonly<Record<string, () => string>>) =>
    Object.entries(finishes).map(([value, label]) => ({ value, label: label() }));
</script>

{#if values?.kind === "groundSurface"}
  <EditorChoice
    title={m.editor_property_surface_finish()}
    choices={choices(SURFACE_FINISHES)}
    current={values.surface.finish}
    onchoose={(chosen) => send(finished([id], chosen))}
  />
{:else if values?.kind === "fence"}
  <EditorChoice
    title={m.editor_property_fence_finish()}
    choices={choices(FENCE_FINISHES)}
    current={values.fence.finish}
    onchoose={(chosen) => send(finished([id], chosen))}
  />
{:else if values?.kind === "carPlace"}
  <EditorCarPlace {id} place={values.place} {onenter} />
{/if}
