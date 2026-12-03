<!--
  The canvas's view bar with the sun and the weather last in it (ADR 35 *The view bar*, #1021,
  #1022): the bar of a canvas wide enough for it. A phone's controls are `EditorPhoneView`'s.
-->
<script lang="ts">
  import type { ComponentProps } from "svelte";
  import EditorSky from "./EditorSky.svelte";
  import EditorViewBar from "./EditorViewBar.svelte";

  type Bar = ComponentProps<typeof EditorViewBar>;

  type Sky = ComponentProps<typeof EditorSky>;

  let {
    view,
    seen,
    aerial,
    onlook,
    ontime,
    onweather,
  }: Pick<Bar, "seen" | "aerial" | "onlook"> & Sky = $props();
</script>

<EditorViewBar {seen} switchable {aerial} {onlook}>
  {#snippet sun()}
    <EditorSky {view} {ontime} {onweather} />
  {/snippet}
</EditorViewBar>
