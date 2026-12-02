<!-- The editor's menu in a canvas of a given size, off the page's corner as in the editor. -->
<script lang="ts">
  import EditorMenu from "../../../../../../packages/builder/src/editor/EditorMenu.svelte";
  import type { Mode } from "../../../../../../packages/builder/src/editor/filter.ts";
  import type { Action } from "../../../../../../packages/builder/src/editor/editor.ts";
  import type { Menu } from "../../../../../../packages/builder/src/editor/menu.ts";

  let {
    menu,
    title,
    mode,
    toWire = 0,
    microInverters = false,
    width = 640,
    height = 480,
    onact = () => {},
  }: {
    menu: Menu;
    title?: { name: string; facts?: string } | undefined;
    mode?: Mode;
    toWire?: number;
    microInverters?: boolean;
    width?: number;
    height?: number;
    onact?: (action: Action, chosen: "menu") => void;
  } = $props();
</script>

<div
  data-testid="canvas"
  class="relative"
  style:width="{width}px"
  style:height="{height}px"
  style:margin="60px 0 0 90px"
>
  <EditorMenu {menu} {title} {mode} {toWire} {microInverters} {onact} />
</div>
