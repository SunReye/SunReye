<!--
  What several car places, openings, ground surfaces or fences share (ADR 35 *The inspector*,
  #1026): a car's colour, a night light, a finish. Each is one `set` of every id, one undo step;
  "gemischt" where they differ.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import EditorChoice from "./EditorChoice.svelte";
  import EditorColours from "./EditorColours.svelte";
  import {
    CAR_SWATCHES,
    FENCE_FINISHES,
    finished,
    LIGHTS,
    lit,
    painted,
    SURFACE_FINISHES,
  } from "./properties.ts";
  import type { Shared } from "./shared.ts";

  let {
    shared,
    onenter,
  }: {
    shared: Extract<Shared, { readonly kind: "carPlace" | "opening" | "groundSurface" | "fence" }>;
    onenter: (entry: Entry) => void;
  } = $props();

  const { ids } = $derived(shared);

  function send(entry: Entry | undefined): void {
    if (entry !== undefined) onenter(entry);
  }

  /** Each of `words` as a choice. */
  const choices = (words: Readonly<Record<string, () => string>>) =>
    Object.entries(words).map(([value, label]) => ({ value, label: label() }));
</script>

{#if shared.kind === "carPlace"}
  <EditorColours
    title={m.editor_property_car_colour()}
    swatches={CAR_SWATCHES}
    plain={m.editor_swatch_default()}
    current={shared.colour.value}
    mixed={shared.colour.mixed}
    onchoose={(chosen) => {
      send(painted(ids, chosen));
    }}
  />
{:else if shared.kind === "opening"}
  <EditorChoice
    title={m.editor_property_light()}
    choices={LIGHTS().map(([value, label]) => ({ value, label }))}
    current={shared.light.value}
    mixed={shared.light.mixed}
    onchoose={(chosen) => {
      const light = LIGHTS().find(([value]) => value === chosen)?.[0];

      if (light !== undefined) send(lit(ids, light));
    }}
  />
{:else}
  <EditorChoice
    title={shared.kind === "fence"
      ? m.editor_property_fence_finish()
      : m.editor_property_surface_finish()}
    choices={choices(shared.kind === "fence" ? FENCE_FINISHES : SURFACE_FINISHES)}
    current={shared.finish.value}
    mixed={shared.finish.mixed}
    onchoose={(chosen) => {
      send(finished(ids, chosen));
    }}
  />
{/if}
