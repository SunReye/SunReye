<!--
  A building's name (#944, ADR 35 *Name*), on its own page and on its parts', since a click in
  Dach picks a part: blank clears it, and the building is numbered again.
-->
<script lang="ts">
  import { tick } from "svelte";
  import type { Id } from "@sunreye/scene";
  import { Input } from "@sunreye/ui/input";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import { renamed } from "./properties.ts";

  let {
    building,
    name,
    shown,
    onenter,
  }: {
    building: Id;
    name: string | undefined;
    /** What it is called without a name: the field's placeholder. */
    shown: string;
    onenter: (entry: Entry) => void;
  } = $props();

  /** Sends the name typed, then shows the name in force: a refused one as before. */
  async function rename(event: Event & { currentTarget: HTMLInputElement }): Promise<void> {
    const input = event.currentTarget;

    if (input.value !== (name ?? "")) onenter(renamed(building, input.value));

    await tick();
    input.value = name ?? "";
  }
</script>

<Input
  aria-label={m.editor_property_name()}
  placeholder={shown}
  maxlength={80}
  value={name ?? ""}
  onchange={(event) => {
    void rename(event);
  }}
/>
