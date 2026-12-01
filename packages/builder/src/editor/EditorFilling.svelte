<!--
  What a roof face's or railing side's modules are laid by, and Fill face and Clear face, in the
  inspector (ADR 31, ADR 35, #958, #992). Each is one undo step.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorFill from "./EditorFill.svelte";

  let {
    fill,
    laying,
    onenter,
    onact,
  }: {
    /** What the face or side selected offers. */
    fill: NonNullable<View["fill"]>;
    /** What new modules are laid by. */
    laying: View["laying"];
    onenter: (entry: Entry) => void;
    onact: (action: Action) => void;
  } = $props();
</script>

{#snippet button(label: string, action: Action)}
  <Button
    variant="outline"
    size="sm"
    class="justify-start"
    onclick={() => {
      onact(action);
    }}
  >
    {label}
  </Button>
{/snippet}

<EditorFill {laying} {fill} {onenter} />
{@render button(
  fill.railing ? m.editor_menu_fill_railing() : m.editor_menu_fill_face(),
  "fillFace",
)}
{#if fill.clear}
  {@render button(m.editor_menu_clear_face(), "clearFace")}
{/if}
