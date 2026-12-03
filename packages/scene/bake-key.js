// The occlusion bake's key (ADR 35) as a host takes it.

/**
 * The scene's occlusion bake key; none while the engine refuses one (a drag runs).
 * @param {Readonly<Pick<import("./calls.d.ts").Engine, "bakeKey">>} engine
 * @returns {string | undefined}
 */
export function bakeKeyOf(engine) {
  const key = engine.bakeKey();

  return key instanceof Object ? undefined : key;
}
