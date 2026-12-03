<!--
  What the inspector offers as the editor opens (#928): "Restore unsaved changes" where a crashed
  editor left a draft, else the templates where the scene is empty, on the Buildings list (ADR 35
  *Templates*), and with an aerial image the way to trace the house's outline from it. Neither
  covers the canvas.
-->
<script lang="ts">
  import type { Template } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";

  let {
    view,
    traceable = false,
    onact,
  }: { view: View; traceable?: boolean; onact: (action: Action) => void } = $props();

  const TEMPLATES = [
    ["detachedHouse", m.editor_template_detached_house],
    ["bungalow", m.editor_template_bungalow],
    ["hipRoofHouse", m.editor_template_hip_roof_house],
    ["lHouse", m.editor_template_l_house],
    ["terraceEnd", m.editor_template_terrace_end],
  ] as const satisfies readonly (readonly [Template, () => string])[];
</script>

{#if view.restore}
  <section
    aria-label={m.editor_restore_title()}
    class="flex flex-col gap-3 rounded-lg p-3 ring-1 ring-border/60"
  >
    <h3 class="text-sm font-medium">{m.editor_restore_title()}</h3>
    <p class="text-sm text-muted-foreground">{m.editor_restore_hint()}</p>
    <div class="flex justify-end gap-2">
      <Button
        variant="ghost"
        onclick={() => {
          onact("decline");
        }}
      >
        {m.editor_decline()}
      </Button>
      <Button
        onclick={() => {
          onact("restore");
        }}
      >
        {m.editor_restore()}
      </Button>
    </div>
  </section>
{:else if view.templates && view.level === "buildings"}
  <section aria-label={m.editor_templates()} class="flex flex-col gap-2">
    <h3 class="text-sm font-medium">{m.editor_templates()}</h3>
    <p class="text-sm text-muted-foreground">{m.editor_templates_hint()}</p>
    {#if traceable}
      <Button
        variant="outline"
        class="justify-start"
        onclick={() => {
          onact("rectangle");
        }}
      >
        {m.editor_trace_outline()}
      </Button>
    {/if}
    {#each TEMPLATES as [template, label] (template)}
      <Button
        variant="outline"
        class="justify-start"
        onclick={() => {
          onact(`template.${template}`);
        }}
      >
        {label()}
      </Button>
    {/each}
    <Button
      variant="ghost"
      onclick={() => {
        onact("empty");
      }}
    >
      {m.editor_template_empty()}
    </Button>
  </section>
{/if}
