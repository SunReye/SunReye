<!--
  A car place's own (#951, ADR 35 *Car places*, *Car body*): its loadpoint from the plant's, said
  missing while it names none of them; its car's colour from swatches or typed; its body, the
  default sedan or one uploaded through the host. Each choice is one `set`, one undo step.
-->
<script lang="ts">
  import Upload from "@lucide/svelte/icons/upload";
  import type { CarPlace, Id } from "@sunreye/scene";
  import { buttonVariants } from "@sunreye/ui/button";
  import { Input } from "@sunreye/ui/input";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import EditorChoice from "./EditorChoice.svelte";
  import EditorColours from "./EditorColours.svelte";
  import { garageOf, uploadBody } from "./garage.ts";
  import { CAR_SWATCHES, painted } from "./properties.ts";

  let { id, place, onenter }: { id: Id; place: CarPlace; onenter: (entry: Entry) => void } =
    $props();

  const garage = garageOf();
  const loadpoints = $derived(garage()?.loadpoints ?? []);
  const linked = $derived(loadpoints.some((loadpoint) => loadpoint.id === place.device));

  /** Why the last upload was refused, in the host's words. */
  let refused = $state<string>();

  async function upload(file: File): Promise<void> {
    const lent = garage();
    const answer = lent && (await uploadBody(lent, file));

    if (answer === undefined) return;

    if ("body" in answer) {
      refused = undefined;
      onenter({ ids: [id], property: "body", value: answer.body });
    } else refused = answer.why;
  }
</script>

<EditorChoice
  title={m.editor_property_loadpoint()}
  choices={loadpoints.map((loadpoint) => ({ value: String(loadpoint.id), label: loadpoint.name }))}
  current={linked ? String(place.device) : undefined}
  onchoose={(chosen) => {
    if (chosen !== "") onenter({ ids: [id], property: "device", value: Number(chosen) });
  }}
/>
{#if !linked}
  <p class="px-1 text-sm text-destructive">{m.editor_device_missing()}</p>
{/if}
<EditorColours
  title={m.editor_property_car_colour()}
  swatches={CAR_SWATCHES}
  plain={m.editor_swatch_default()}
  current={place.colour}
  onchoose={(chosen) => {
    const entry = painted([id], chosen);

    if (entry !== undefined) onenter(entry);
  }}
/>
<div class="flex flex-col gap-1.5">
  <h3 class="px-1 text-xs font-medium text-muted-foreground">{m.editor_property_body()}</h3>
  <p class="px-1 text-sm">
    {place.body === undefined ? m.editor_body_default() : m.editor_body_own()}
  </p>
  {#if garage() !== undefined}
    <label
      class={[
        buttonVariants({ variant: "outline", size: "sm" }),
        "self-start has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50",
      ]}
    >
      <Upload data-icon="inline-start" />
      {m.editor_body_upload()}
      <Input
        type="file"
        class="sr-only!"
        accept=".glb,model/gltf-binary"
        onchange={(event) => {
          const file = event.currentTarget.files?.[0];

          if (file !== undefined) void upload(file);
        }}
      />
    </label>
  {/if}
  {#if refused !== undefined}
    <p role="alert" class="px-1 text-sm text-destructive">{refused}</p>
  {/if}
</div>
