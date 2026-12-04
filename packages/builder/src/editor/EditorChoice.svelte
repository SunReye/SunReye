<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { Button } from "@sunreye/ui/button";
  import ChoicePicker from "../components/choice-picker.svelte";
  import { m } from "../paraglide/messages.js";

  let {
    title,
    choices,
    current,
    mixed = false,
    onchoose,
  }: {
    title: string;
    choices: readonly { readonly value: string; readonly label: string }[];
    current: string | undefined;
    mixed?: boolean;
    onchoose: (chosen: string) => void;
  } = $props();

  let open = $state(false);
  const selected = $derived(mixed ? undefined : current);
  const active = $derived(choices.find((choice) => choice.value === selected));
  const placeholder = $derived(mixed ? m.editor_mixed() : m.editor_mode_select());
</script>

<div class="flex flex-col gap-1.5">
  <h3 class="px-1 text-xs font-medium text-muted-foreground">{title}</h3>
  <Button
    variant="outline"
    aria-label={title}
    aria-haspopup="dialog"
    aria-expanded={open}
    disabled={choices.length === 0}
    class="w-full min-w-0 justify-between"
    onclick={() => (open = true)}
  >
    <span class="truncate">{active?.label ?? placeholder}</span>
    <ChevronDown class="shrink-0 text-muted-foreground" />
  </Button>
</div>

<ChoicePicker label={title} options={choices} value={selected} bind:open {onchoose} />
