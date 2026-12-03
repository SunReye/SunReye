// How a host hands stored bytes to a view: an uploaded car body, a scene's or a body's bake.

/** The bytes a host holds under `id`; none where it holds none or cannot read them. */
export type Reader = (id: string) => Promise<ArrayBuffer | undefined>;
