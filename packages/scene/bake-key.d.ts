// The occlusion bake's key (ADR 35) as a host takes it.

import type { Engine } from "./calls.d.ts";

/** The scene's occlusion bake key; none while the engine refuses one (a drag runs). */
export declare function bakeKeyOf(engine: Readonly<Pick<Engine, "bakeKey">>): string | undefined;
