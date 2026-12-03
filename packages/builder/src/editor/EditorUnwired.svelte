<!--
  The foot of the Strings level (ADR 35 *The Strings level*, *Auto-stringing*, #960, #1027): under
  "Ohne String" a row that counts the unwired modules and selects them, each roof face, railing
  side or rack field that holds some with how many, and under them auto-stringing, one undo step
  for each; then a row counting the optimizers on such modules, with the limits they are over
  beneath (ADR 34).
-->
<script lang="ts">
  import Cable from "@lucide/svelte/icons/cable";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import EditorChecks from "./EditorChecks.svelte";
  import type { FaceCount } from "./face-counts.ts";
  import type { Wiring } from "./strings.ts";
  import { wireAuto } from "./wire-actions.ts";
  import { placeWords } from "./words.ts";

  let { wiring, onact }: { wiring: Wiring; onact: (action: Action) => void } = $props();

  /** One place auto-strung says only the verb; several each say which. */
  const autoWords = (face: FaceCount): string =>
    wiring.unwiredFaces.length === 1
      ? m.editor_wire_auto()
      : (face.rackField ? m.editor_wire_auto_rack : m.editor_wire_auto_face)({
          number: face.number,
          count: face.modules,
        });
</script>

{#if wiring.unwired.length > 0}
  <div class="flex flex-col gap-0.5" role="group" aria-label={m.editor_strings_unwired()}>
    <h3 class="px-3 pt-1 pb-1 text-xs font-medium text-muted-foreground">
      {m.editor_strings_unwired()}
    </h3>
    <Button
      variant="ghost"
      size="sm"
      class="justify-start gap-3"
      onclick={() => {
        onact("wire.unwired");
      }}
    >
      <span class="size-2.5 shrink-0 rounded-full bg-muted-foreground"></span>
      {m.editor_wire_unwired({ count: wiring.unwired.length })}
    </Button>
    {#each wiring.unwiredFaces as face (face.on)}
      <p class="flex min-h-9 items-center gap-3 px-3 text-sm touch:min-h-11">
        <span class="min-w-0 flex-1 truncate">{placeWords(face)}</span>
        <span class="text-muted-foreground tabular-nums">
          {m.editor_string_modules({ count: face.modules })}
        </span>
      </p>
    {/each}
    {#each wiring.unwiredFaces as face (face.on)}
      <Button
        variant="outline"
        size="sm"
        class="justify-start"
        onclick={() => {
          onact(wireAuto(face.on));
        }}
      >
        <Cable />
        {autoWords(face)}
      </Button>
    {/each}
  </div>
{/if}
{#if wiring.unstrungOptimizers.length > 0}
  <div class="flex flex-col">
    <p class="flex h-8 items-center gap-2 px-3 text-sm">
      <span class="size-2.5 shrink-0 rounded-full bg-muted-foreground"></span>
      {m.editor_strings_unstrung_optimizers({ count: wiring.unstrungOptimizers.length })}
    </p>
    <EditorChecks checks={wiring.unstrungOptimizerChecks} {wiring} />
  </div>
{/if}
