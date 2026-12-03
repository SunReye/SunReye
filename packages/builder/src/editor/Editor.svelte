<!--
  The editor (ADRs 31, 32, 35, #908): one canvas of the controller, or the Plan and the 3D camera
  side by side, each a canvas of the one controller, with its mode rail, its views and its status
  line over them, and the inspector beside it, or on a phone and a portrait tablet a sheet over
  its lower edge (#929). Each canvas draws the meshes the engine answers; every press and key goes
  to the controller, and everything shown is its view state.
-->
<script lang="ts">
  import { untrack, type ComponentProps, type Snippet } from "svelte";
  import type { Action, Editor, Entry, Look, Opening, Run, Timed, View } from "./editor.ts";
  import EditorCanvas from "./EditorCanvas.svelte";
  import EditorInspector from "./EditorInspector.svelte";
  import EditorChrome from "./EditorChrome.svelte";
  import EditorZones from "./EditorZones.svelte";
  import { BUILDER_SIZE, layout, PEEK } from "./layout.svelte.ts";
  import { mounted, showsMaps } from "./canvases.ts";
  import { lendGarage, type Garage } from "./garage.ts";
  import { lendSurroundings, Underlaid, type Lent } from "./surroundings.ts";

  type ZonesProps = ComponentProps<typeof EditorZones>;

  let {
    wasm,
    store,
    filters,
    levels,
    document: stored,
    refusal,
    cameras = "one",
    garage,
    library,
    optimizers,
    microInverters,
    devices,
    plant,
    timed,
    mapNote,
    results,
    run,
    note,
    surroundings,
    aerial,
    onhere,
  }: {
    /** The engine's WASM artifact, instantiated (`fetchWasm`). */
    wasm: WebAssembly.Exports;
    store: Opening["store"];
    /** The host's filters (ADR 31): the first is in force at the start. */
    filters: Opening["filters"];
    /** The filter each of the inspector's levels puts in force; none without levels. */
    levels?: Opening["levels"];
    /** The stored document the scene opens on; none for an empty scene. */
    document?: string | undefined;
    /** A refusal's code in the host's words (ADR 9). */
    refusal: (code: string) => string;
    /** One canvas switched between the cameras, or the Plan and the 3D camera side by side. */
    cameras?: "one" | "both";
    /** The plant's loadpoints and the car-body upload a car place's inspector offers. */
    garage?: Garage | undefined;
    /** The module types the Modules level offers to add by value. */
    library?: Opening["library"];
    /** The optimizer types the Modules level offers to add by value. */
    optimizers?: Opening["optimizers"];
    /** The micro-inverter types the Modules level offers to add by value. */
    microInverters?: Opening["microInverters"];
    /** The plant's inverters, pending ones included, the Strings level wires strings to. */
    devices?: Opening["devices"];
    /** The plant's devices with the kinds of equipment each is, which the Equipment level hangs. */
    plant?: Opening["plant"];
    /** Where the plant stands, its zone and each string's stored production, which the time slider
     * reads, and each MPPT input's correction, which the Strings level shows. No place for a
     * viewer, who has no slider. */
    timed?: Timed | undefined;
    /** Why there is no irradiance map yet, where the host knows it (no location, the typical year
     * not made): the legend's place says so, where a filter with `map` set is in force. A host
     * that runs no results, as for a viewer, asks for no map and has no legend. */
    mapNote?: ZonesProps["note"];
    /** How the page runs its results (ADR 37, `@sunreye/builder/results`); none runs none. */
    results?: Opening["results"];
    /** The year's run the results take, once the host has its typical year. */
    run?: Run | undefined;
    /** Why there is no run yet, in the host's words: the Ertrag level shows it. */
    note?: string | undefined;
    /** What the host shows first on the Surroundings level's page: Home's site action (ADR 33). */
    surroundings?: Snippet;
    /** The aerial image under the scene, to trace a roof on (ADR 33): its picture, the true places
     * of its four corners as scene metres, and the credit line shown while it is. It starts shown
     * while the scene has no building, and put away once it has one. */
    aerial?: Lent | undefined;
    /** "My house is here": told the place clicked on the image, in scene metres, while no building
     * stands. Left out, it is not offered. */
    onhere?: ((at: { readonly x: number; readonly z: number }) => void) | undefined;
  } = $props();

  // A car place's inspector reads it where it shows.
  lendGarage(() => garage);

  lendSurroundings(() => surroundings);

  /** The fixed zones along a canvas's sides (ADR 35 *Zones*): the bars across its top, the mode
   * rail down its left, and a sheet's peek along its foot. Taken once, as the canvases are. */
  const zones = () => ({ top: 64, right: 0, bottom: layout.sheeted ? PEEK : 0, left: 64 }) as const;

  /** The canvases each layout shows, by name, and the camera each opens on. */
  const LAYOUTS = {
    one: { main: "3d" },
    both: { plan: "plan", model: "3d" },
  } as const satisfies Record<string, Record<string, Look>>;

  const canvases = $derived(Object.keys(LAYOUTS[cameras]));

  /** The controller, once its canvases are there, and the view state it last published. */
  let editor: Editor | undefined;
  let view = $state.raw<View>();

  /** The controller's results, once it is there: they take the host's run. */
  let following = $state.raw<Editor["results"]>();

  /** The sun's paths over the plant, once the controller is there. */
  let sun = $state.raw<ComponentProps<typeof EditorInspector>["sun"]>();

  // The results take the host's run once both are there, and each new one after.
  $effect(() => {
    const [current, asked] = [following, run];

    // Untracked: the run tells every listener, whose callbacks read and write the view state.
    if (asked !== undefined) untrack(() => current?.run(asked));
  });

  /** The aerial image under the scene, drawn or put away. */
  const under = new Underlaid(
    () => aerial,
    () => onhere,
    () => view?.built,
  );

  /** The canvases' frame: the menu opened from the inspector is placed in it. */
  let area = $state<HTMLElement>();

  /** The canvas last pressed: the menu and the box show over it. */
  let pressed = $state<string>();

  const press = (name: string) => {
    pressed = name;
  };

  /** The irradiance maps as shown, and whether the filter in force draws them. */
  let sighted = $state.raw<ZonesProps["sighted"]>();
  const mapped = $derived(showsMaps(filters)(view?.filter));

  /** What the legend reads, where the host has results or a note to give for a map. */
  const legended = $derived(
    mapped && (results !== undefined || mapNote !== undefined) ? sighted : undefined,
  );

  /** The inspector sheet is pulled up. */
  let open = $state(false);

  /** The next click on a canvas is "My house is here" (ADR 33). */
  let placing = $state(false);

  /** The rail and the lower zones show unless a pulled-up sheet takes their place. */
  const lower = $derived(!(layout.sheeted && open));

  /** What the host lends beside the document, each where it gives it; read once, as the document
   * is. */
  function lent() {
    return untrack(() => ({
      ...(levels !== undefined && { levels }),
      ...(library !== undefined && { library }),
      ...(optimizers !== undefined && { optimizers }),
      ...(microInverters !== undefined && { microInverters }),
      ...(devices !== undefined && { devices }),
      ...(plant !== undefined && { plant }),
      ...(results !== undefined && { results }),
      // The menu offers Eigenschaften where the inspector is a sheet.
      sheeted: () => layout.sheeted,
      ...timed,
    }));
  }

  /**
   * The editor on the canvases in `frame`. What it opens on is read once: a host that renders
   * again must not open the scene anew over unsaved edits.
   */
  function mount(frame: HTMLElement) {
    const opening = untrack(() => ({ wasm, store, filters, stored, cameras }));

    const {
      editor: made,
      sight,
      sun: paths,
      aerial: laid,
      stop,
    } = mounted([...frame.querySelectorAll("canvas")], {
      wasm: opening.wasm,
      store: opening.store,
      filters: opening.filters,
      ...lent(),
      canvases: LAYOUTS[opening.cameras],
      kept: `sunreye.editor.views.${opening.cameras}`,
      draft: "sunreye.editor.draft",
      zones: zones(),
      pressed: press,
      ...(opening.stored !== undefined && { document: opening.stored }),
    });

    sighted = sight.state;

    const unsight = sight.listen((next) => {
      sighted = next;
    });

    const unsubscribe = made.subscribe((next) => {
      // A template chosen: the sheet pulled up to offer them goes down, and the house shows.
      if (view?.templates === true && !next.templates) open = false;

      view = next;
    });

    editor = made;
    // Traced on while there is no building; put away where one stands.
    under.attach(laid, made.view.built);
    sun = paths;
    following = made.results;
    view = made.view;
    // Templates and a draft to restore are the inspector's body: a sheet starts pulled up for them.
    open = made.view.templates || made.view.restore;

    return () => {
      unsubscribe();
      unsight();
      stop();
    };
  }

  function act(action: Action, chosen?: "menu") {
    // Properties are the inspector's body: a sheet is pulled up to show them.
    if (action === "properties") open = true;

    editor?.act(action, chosen);
  }

  /** A value entered in the inspector. */
  function enter(entry: Entry) {
    editor?.enter(entry);
  }

  /** A row of the inspector's list clicked: its object is selected. */
  function select(id: number) {
    editor?.select(id);
  }

  /** Values typed into the value box, one for each field. */
  function type(values: readonly number[]) {
    editor?.type(values);
  }

  /** Esc from a field of the value box: it backs out as on the canvas. */
  function escape() {
    editor?.key({
      key: "Escape",
      modifiers: { shift: false, ctrl: false, alt: false, meta: false },
    });
  }

  /** Whether a key is typed into a field: Backspace and Delete there edit the field. */
  function inField({ target }: KeyboardEvent): boolean {
    return (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLElement && target.isContentEditable)
    );
  }

  /** Whether a key goes to a control that has focus, as Space presses a focused button. */
  function onControl({ target }: KeyboardEvent): boolean {
    return target instanceof HTMLElement && target.tabIndex >= 0;
  }

  /** A key for the editor, unless it is typed into a field or presses a focused control: Space
   * and Enter press a focused button. */
  function typed(event: KeyboardEvent) {
    if (inField(event) || ((event.key === " " || event.key === "Enter") && onControl(event)))
      return;

    const taken = editor?.key({
      key: event.key,
      modifiers: {
        shift: event.shiftKey,
        ctrl: event.ctrlKey,
        alt: event.altKey,
        meta: event.metaKey,
      },
    });

    if (taken === true) event.preventDefault();
  }

  /** A key let go; leaving the window lets go of Space too. */
  function released(key: string) {
    editor?.keyUp({ key, modifiers: { shift: false, ctrl: false, alt: false, meta: false } });
  }
</script>

<svelte:window
  onkeydown={typed}
  onkeyup={(event) => {
    released(event.key);
  }}
  onblur={() => {
    released(" ");
  }}
/>

<!-- Clipped: a sheet's rest must not show behind the shell's bottom bar (`--bar-clear`). -->
<div class={["relative flex overflow-clip", BUILDER_SIZE]}>
  <div
    class={["relative grid h-full min-h-0 min-w-0 flex-1", cameras === "both" && "grid-cols-2"]}
    bind:this={area}
    {@attach mount}
  >
    {#each canvases as name (name)}
      <EditorCanvas
        {name}
        {view}
        pressed={(pressed ?? canvases[0]) === name}
        switchable={cameras === "one"}
        onact={act}
        ontype={type}
        onescape={escape}
        aerial={under.underlay}
        bind:placing
        onlook={(asked) => {
          editor?.look(asked, name);
        }}
      />
    {/each}
    {#if view !== undefined}
      <EditorChrome
        {view}
        {lower}
        {refusal}
        onact={act}
        onday={(day) => {
          enter({ day });
        }}
      />
      {#if lower}
        <EditorZones
          {view}
          sighted={legended}
          note={mapNote}
          both={cameras === "both"}
          canvas={canvases[0]}
          aerial={under.underlay}
          bind:placing
          onact={act}
          editing={() => editor}
        />
      {/if}
    {/if}
  </div>
  {#if view !== undefined}
    <EditorInspector
      {view}
      {note}
      {sun}
      horizon={run?.horizon}
      sheeted={layout.sheeted}
      {open}
      onopen={(next) => {
        open = next;
      }}
      onact={act}
      onenter={enter}
      onselect={select}
      onhover={(id) => {
        editor?.over(id);
      }}
      onmenu={(button) => {
        const box = area?.getBoundingClientRect();

        if (box !== undefined)
          editor?.menu([Math.min(button.left - box.left, box.width - 4), button.bottom - box.top]);
      }}
    />
  {/if}
</div>
