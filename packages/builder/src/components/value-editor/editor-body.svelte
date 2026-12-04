<!-- The selected value lives in the wheel (ADR 21). -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { haptics } from "@sunreye/ui/haptics";
  import ApplyBar from "./apply-bar.svelte";
  import {
    fits,
    wheel,
    type Editable,
    type Outcome,
    type Refusal,
    type Refused,
  } from "./editable.ts";
  import NumberWheel from "./number-wheel.svelte";
  import TimeWheels from "./time-wheels.svelte";
  import Wheel from "./wheel.svelte";

  let {
    edit,
    current,
    onapply,
    refusal,
    item,
    note,
  }: {
    edit: Editable;
    /** The device's value; `null` when unknown. */
    current: number | null;
    onapply: (value: number) => Promise<Outcome>;
    refusal?: Refusal | undefined;
    item?: Snippet<[number]> | undefined;
    note?: string | undefined;
  } = $props();

  // The editor is keyed by its setting; it edits the one it opened with.
  // svelte-ignore state_referenced_locally
  const orig = edit;

  // The value at open is the one Apply replaces; a tick while editing must not move it.
  // svelte-ignore state_referenced_locally
  const now = current;

  haptics.nudge();

  const numeric = orig.kind === "number" ? { edit: orig, rows: wheel(orig) } : undefined;
  const options = orig.kind === "enum" ? orig.options : undefined;
  const choices = options?.length ? { count: options.length, at: (at: number) => at } : undefined;
  const choiceLabel = (index: number) => options?.[index]?.text ?? "";

  const start = numeric
    ? numeric.rows.index(now ?? numeric.edit.min)
    : Math.max(0, options?.findIndex(({ value }) => value === now) ?? 0);

  const marker = options?.findIndex(({ value }) => value === now) ?? start;
  const currentRow = now === null || marker < 0 ? undefined : marker;
  let index = $state(start);

  // Times: an hour row and a minute row at the step.
  const step = orig.kind === "time" ? orig.step : 1;
  const opened = orig.kind === "time" ? (now ?? orig.min) : 0;
  const firstHour = Math.floor(opened / 60);
  const firstMinute = Math.round((opened % 60) / step);

  let hour = $state(firstHour);
  let minute = $state(firstMinute);

  const next = $derived(
    options?.[index]?.value ?? numeric?.rows.at(index) ?? hour * 60 + minute * step,
  );

  const changed = $derived(next !== now);
  const allowed = $derived(fits(orig, next));

  let pending = $state(false);
  let done = $state(false);

  /** A refusal or a mismatch stays beside its cause until the value changes (never a toast). */
  let problem = $state.raw<{ at: number; outcome: Refused }>();
  const shownProblem = $derived(problem?.at === next ? problem.outcome : undefined);

  async function apply(): Promise<void> {
    haptics.light();
    pending = true;
    const at = next;
    const outcome = await onapply(at);
    pending = false;

    if (outcome.kind === "confirmed") done = true;
    else problem = { at, outcome };
  }
</script>

<div class="flex flex-col gap-4">
  <div data-vaul-no-drag>
    {#if numeric}
      <NumberWheel edit={numeric.edit} rows={numeric.rows} bind:index current={currentRow} />
    {:else if choices}
      <Wheel
        rows={choices}
        bind:index
        current={currentRow}
        format={choiceLabel}
        {item}
        ariaLabel={orig.name}
      />
    {:else if orig.kind === "time"}
      <TimeWheels {step} {now} bind:hour bind:minute />
    {/if}
  </div>

  {#if note}<p class="text-center text-xs text-muted-foreground">{note}</p>{/if}

  <ApplyBar {changed} {pending} {done} problem={shownProblem} {refusal} {allowed} onapply={apply} />
</div>
