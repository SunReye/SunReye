/** The builder's height, which a consumer's placeholder takes while it loads (ADR 21): the screen
 * less the shell's bottom bar and its connection strip. */
export const BUILDER_SIZE =
  "h-[calc(100dvh-var(--bar-clear,0px)-var(--strip-clear,0px))] min-h-[480px]";
