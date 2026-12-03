<!--
  An AC circuit's page (ADR 35 *The Strings level*, #1027), as a string's: its name, one undo step.
  Its deletion is in its menu.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import { Input } from "@sunreye/ui/input";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";

  let { id, name, onenter }: { id: Id; name: string; onenter: (entry: Entry) => void } = $props();
</script>

<Input
  aria-label={m.editor_string_name()}
  maxlength={80}
  value={name}
  onchange={(event) => {
    onenter({ ids: [id], property: "name", value: event.currentTarget.value });
  }}
/>
