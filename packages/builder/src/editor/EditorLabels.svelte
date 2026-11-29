<!--
  The label layer over one canvas (#908 *Labels*, ADR 32 *Labels*): canvas chips over the model,
  so readable through walls and outside its shadows, in rows round the labelled objects that never
  overlap (`label-rows.ts`), each with a leader from a ring at its object to its edge. The places
  are the controller's: a row moves only once its objects moved past about 16 px.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { Pixel } from "./camera.ts";
  import { arrange, type Box } from "./label-rows.ts";
  import type { Labelled, Said } from "./labels.ts";
  import { shownNumber } from "./numbers.ts";

  let { labelled }: { labelled: Labelled } = $props();

  /** A label's size until it is measured. */
  const GUESS = { w: 120, h: 24 };

  /** Pixels from a chip's end to where a leader may meet its edge. */
  const INSET = 10;

  const NO_ZONES = { top: 0, right: 0, bottom: 0, left: 0 } as const;

  /** Each label's measured size, by id. */
  let sizes = $state<Record<number, { w: number; h: number }>>({});

  function measured(
    id: number,
    size: { w?: number | null | undefined; h?: number | null | undefined },
  ): void {
    const { w, h } = sizes[id] ?? GUESS;

    sizes[id] = { w: size.w ?? w, h: size.h ?? h };
  }

  const placed = $derived.by(() => {
    const { canvas, around, labels } = labelled;

    const boxes = arrange(
      labels.map(({ id, x }) => ({ ...(sizes[id] ?? GUESS), x })),
      { width: canvas.width, height: canvas.height, zones: canvas.zones ?? NO_ZONES, around },
    );

    return labels.flatMap((label, i) => {
      const box = boxes[i];

      return box === undefined ? [] : [{ label, box, tip: tipOf(box, label.at) }];
    });
  });

  /** Where a leader from `at` meets the chip: on the edge facing it, as near as it gets. */
  function tipOf(box: Box, [x, y]: Pixel): Pixel {
    const reach = Math.max(box.w / 2 - INSET, 0);

    return [
      Math.max(box.x - reach, Math.min(box.x + reach, x)),
      box.y + (y > box.y ? box.h / 2 : -box.h / 2),
    ];
  }

  /** What the inspector calls an object of `kind`. */
  function named({ kind }: Said): string {
    if (kind === "building") return m.editor_kind_building();

    if (kind === "part") return m.editor_kind_part();

    return kind === "face" ? m.editor_kind_face() : m.editor_kind_other();
  }

  /** Its numbers, short. */
  function numbers({ values }: Said): readonly string[] {
    if (values?.kind === "part")
      return [
        `${m.editor_label_eave()} ${shownNumber(values.eaveHeight, 2)} m`,
        `${m.editor_label_ridge()} ${shownNumber(values.ridgeHeight, 2)} m`,
      ];

    if (values?.kind === "face")
      return [`${shownNumber(values.pitch, 1)}°`, `${shownNumber(values.area, 1)} m²`];

    return values?.kind === "edge" ? [`${shownNumber(values.length, 2)} m`] : [];
  }
</script>

<svg class="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
  {#each placed as { label, tip } (label.id)}
    {#if sizes[label.id] !== undefined}
      <line
        x1={label.at[0]}
        y1={label.at[1]}
        x2={tip[0]}
        y2={tip[1]}
        class="stroke-foreground/35"
        stroke-width="1"
      />
      <circle
        cx={label.at[0]}
        cy={label.at[1]}
        r="3"
        class="fill-background stroke-foreground/60"
        stroke-width="1.25"
      />
    {/if}
  {/each}
</svg>
<ul class="pointer-events-none absolute inset-0" aria-label={m.editor_labels()}>
  {#each placed as { label, box } (label.id)}
    <li
      class={[
        "canvas-chip absolute top-0 left-0 flex items-center gap-1.5 rounded px-2 py-1 text-xs whitespace-nowrap ring-1 ring-border/60 elevation-1",
        // Laid from a guess until measured: hidden, so no two show overlapping.
        sizes[label.id] === undefined && "invisible",
      ]}
      style:transform="translate({box.x}px, {box.y}px) translate(-50%, -50%)"
      bind:offsetWidth={null, (w) => measured(label.id, { w })}
      bind:offsetHeight={null, (h) => measured(label.id, { h })}
    >
      <span class="text-muted-foreground">{named(label.says)}</span>
      {#each numbers(label.says) as number (number)}
        <span class="tabular-nums">{number}</span>
      {/each}
    </li>
  {/each}
</ul>
