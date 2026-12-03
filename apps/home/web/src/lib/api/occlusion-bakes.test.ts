/// <reference types="bun" />
// The scenes' occlusion bakes on the core (ADR 35 Occlusion bake): a PNG put under its key, and
// read back by it.
import { expect, test } from "bun:test";
import { connect } from "./core.ts";
import { answering, BASE } from "./core.harness.ts";
import { bakesThrough } from "./occlusion-bakes.ts";

const KEY = "ab".repeat(32);

test("a bake uploads as a PNG under its key, the bytes as they are", async () => {
  const transport = answering(new Response(null, { status: 201 }));
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

  expect(await connect(transport).uploadOcclusionBake(KEY, png)).toBeUndefined();

  const [request] = transport.sent;

  expect(request?.method).toBe("PUT");
  expect(request?.url).toBe(`${BASE}api/v1/occlusion-bakes/${KEY}`);
  expect(request?.headers.get("content-type")).toBe("image/png");
  expect(new Uint8Array(await request!.arrayBuffer())).toEqual(png);
});

test("a bake reads back as its bytes, and one not stored reports its code", async () => {
  const stored = answering(new Response(new Uint8Array([1, 2, 3])));

  const missing = answering(
    Response.json(
      { status: 404, code: "bake.none" },
      { status: 404, headers: { "content-type": "application/problem+json" } },
    ),
  );

  const bytes = await connect(stored).occlusionBake(KEY);

  expect(bytes instanceof ArrayBuffer ? [...new Uint8Array(bytes)] : bytes).toEqual([1, 2, 3]);
  expect(stored.sent[0]?.url).toBe(`${BASE}api/v1/occlusion-bakes/${KEY}`);
  expect(await connect(missing).occlusionBake(KEY)).toEqual({ problem: "bake.none" });
});

test("a car body's bake uploads beside the body, and reads back by its id", async () => {
  const transport = answering(new Response(null, { status: 201 }));
  const stored = answering(new Response(new Uint8Array([4, 5])));
  const png = new Uint8Array([0x89, 0x50]);

  expect(await connect(transport).uploadBodyBake(KEY, png)).toBeUndefined();

  const [request] = transport.sent;

  expect(request?.method).toBe("PUT");
  expect(request?.url).toBe(`${BASE}api/v1/car-bodies/${KEY}/occlusion-bake`);
  expect(request?.headers.get("content-type")).toBe("image/png");
  expect(new Uint8Array(await request!.arrayBuffer())).toEqual(png);

  const bytes = await connect(stored).bodyBake(KEY);

  expect(bytes instanceof ArrayBuffer ? [...new Uint8Array(bytes)] : bytes).toEqual([4, 5]);
  expect(stored.sent[0]?.url).toBe(`${BASE}api/v1/car-bodies/${KEY}/occlusion-bake`);
});

const problem = (status: number, code: string): Response =>
  Response.json(
    { status, code },
    { status, headers: { "content-type": "application/problem+json" } },
  );

const through = (response: Response) => {
  const api = connect(answering(response));

  return bakesThrough(
    (key) => api.occlusionBake(key),
    (key, png) => api.uploadOcclusionBake(key, png),
  );
};

test("bakesThrough.has answers false only on bake.none and throws on other problems", async () => {
  expect(await through(new Response(new Uint8Array([1]))).has(KEY)).toBe(true);
  expect(await through(problem(404, "bake.none")).has(KEY)).toBe(false);

  let caught: unknown;

  try {
    await through(problem(500, "internal")).has(KEY);
  } catch (error) {
    caught = error;
  }

  expect(caught).toEqual(new Error("internal"));
});
