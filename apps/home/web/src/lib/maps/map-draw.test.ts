/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's typed arrays, read in place. */
// The irradiance maps drawn on the model's roof faces (ADR 37, #1001): each face's own triangles
// carry its map as a texture, so the face's outline clips it; the map is a hair over the roof,
// each face drawn again only when its map or the scene's scale changes, and a dropped face's
// mesh and texture go.
import { expect, test } from "bun:test";
import { BufferAttribute, DataTexture, NearestFilter, SRGBColorSpace } from "three";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { MapDraw } from "../../../../../../packages/builder/src/maps/map-draw.ts";
import { rampAt } from "../../../../../../packages/builder/src/editor/ramp.ts";
import { scaleOf } from "../../../../../../packages/builder/src/maps/scale.ts";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";

/** The shared ramp's colour at `share` in bytes. */
const bytes = (share: number) => rampAt(share).map((channel) => Math.round(channel * 255));

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

const SATTELDACH: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [0, 0],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 7,
};

const done = (answer: Answer | Refused): Answer => {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
};

/** A drawn Satteldach, faces 11 (south) and 12 (north), and the engine's maps of it. */
function scene() {
  const engine = openEngine(instance.exports);
  const model = new Model();

  model.show(done(engine.apply(SATTELDACH)));

  const maps = engine.maps({
    latitude: 52.52,
    longitude: 13.38,
    weather: {
      start: Date.UTC(2026, 0, 15, 11) / 1000,
      step: 30 * 86_400,
      ghi: [180, 300, 450, 600, 700, 750, 720, 640, 500, 350, 220, 160],
      dni: [500, 550, 600, 650, 700, 720, 700, 660, 600, 540, 480, 450],
      dhi: [50, 70, 90, 110, 120, 130, 125, 115, 100, 80, 60, 45],
      temperature: [2, 4, 8, 12, 17, 20, 22, 21, 16, 11, 6, 3],
    },
  });

  if ("refused" in maps) throw new Error(maps.refused.code);

  return { model, maps, scale: scaleOf(maps) };
}

/** The corners of attribute `name` of the mesh drawn for `face`, `count` of them. */
function attribute(draw: MapDraw, face: number, name: "position" | "uv"): BufferAttribute {
  const found = draw.faces.get(face)?.geometry.getAttribute(name);

  if (!(found instanceof BufferAttribute)) throw new TypeError(`no ${name} for ${face}`);

  return found;
}

function textureOf(draw: MapDraw, face: number): DataTexture {
  const map = draw.faces.get(face)?.material.map;

  if (!(map instanceof DataTexture)) throw new TypeError(`no texture for ${face}`);

  return map;
}

const roofOf = (model: Model, face: number): BufferAttribute => {
  const found = model.solids.get(face)?.geometry.getAttribute("position");

  if (!(found instanceof BufferAttribute)) throw new TypeError(`no roof for ${face}`);

  return found;
};

test("a face's map is drawn on its own triangles, a hair over the roof", () => {
  const { model, maps, scale } = scene();
  const draw = new MapDraw();

  draw.show({ maps, scale, stale: false }, model.solids);

  expect(draw.faces.size).toBe(2);

  for (const face of maps.faces) {
    const roof = roofOf(model, face.id);
    const position = attribute(draw, face.id, "position");
    const uv = attribute(draw, face.id, "uv");

    expect(position.count).toBe(roof.count);
    expect(uv.count).toBe(roof.count);

    // 1 cm out of the face along its normal, which across × up gives, one long.
    const [a, b] = [face.across, face.up];

    const normal = [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];

    for (let at = 0; at < position.count; at += 1) {
      const lifted = [position.getX(at), position.getY(at), position.getZ(at)];
      const own = [roof.getX(at), roof.getY(at), roof.getZ(at)];

      for (const [axis, offset] of normal.entries())
        expect(lifted[axis] ?? 0).toBeCloseTo((own[axis] ?? 0) + offset * 0.01, 5);

      // The texture's corners are the grid's: the whole face lies inside it.
      expect(uv.getX(at)).toBeGreaterThanOrEqual(-1e-6);
      expect(uv.getX(at)).toBeLessThanOrEqual(1 + 1e-6);
      expect(uv.getY(at)).toBeGreaterThanOrEqual(-1e-6);
      expect(uv.getY(at)).toBeLessThanOrEqual(1 + 1e-6);
    }
  }
});

test("the texture holds the face's samples in the ramp, read honestly, one texel each", () => {
  const { model, maps, scale } = scene();
  const draw = new MapDraw();

  draw.show({ maps, scale, stale: false }, model.solids);

  const face = maps.faces[0];
  const texture = textureOf(draw, face?.id ?? 0);
  const data = texture.image.data ?? new Uint8Array();

  expect(data.length).toBe((face?.columns ?? 0) * (face?.rows ?? 0) * 4);
  expect(texture.magFilter).toBe(NearestFilter);
  expect(texture.colorSpace).toBe(SRGBColorSpace);

  const first = face?.values.findIndex((value) => !Number.isNaN(value)) ?? -1;
  const value = face?.values[first] ?? 0;

  expect(data.slice(first * 4, first * 4 + 4)).toEqual(
    Uint8Array.of(...bytes(value / scale.max), 255),
  );
});

test("a map is drawn again only where it, or the scale, changed", () => {
  const { model, maps, scale } = scene();
  const draw = new MapDraw();

  draw.show({ maps, scale, stale: false }, model.solids);

  const before = [...draw.faces.values()];

  draw.show({ maps, scale, stale: true }, model.solids);

  expect([...draw.faces.values()].every((mesh, at) => mesh === before[at])).toBe(true);

  // One face gone: the other keeps its mesh, the gone one's texture is freed.
  const [south, north] = [11, 12];
  const freed = textureOf(draw, south);
  let disposed = 0;

  freed.addEventListener("dispose", () => {
    disposed += 1;
  });
  draw.show({ maps: { faces: maps.faces.slice(1) }, scale, stale: false }, model.solids);
  expect([...draw.faces.keys()]).toEqual([north]);
  expect(draw.faces.get(north)).toBe(before[1]);
  expect(disposed).toBe(1);
  expect(draw.group.children).toHaveLength(1);

  // The scale moved: every colour does with it.
  draw.show(
    { maps: { faces: maps.faces.slice(1) }, scale: { max: scale.max * 2 }, stale: false },
    model.solids,
  );
  expect(draw.faces.get(north)).not.toBe(before[1]);
});

test("a stale map is drawn fainter, and none at all clears the group", () => {
  const { model, maps, scale } = scene();
  const draw = new MapDraw();

  const opacity = (stale: boolean): number => {
    draw.show({ maps, scale, stale }, model.solids);

    return draw.faces.get(11)?.material.opacity ?? Number.NaN;
  };

  expect(opacity(true)).toBeLessThan(opacity(false));
  draw.show(undefined, model.solids);
  expect(draw.faces.size).toBe(0);
  expect(draw.group.children).toHaveLength(0);
});

test("a face the model does not draw is skipped, and drawn once it is", () => {
  const { model, maps, scale } = scene();
  const draw = new MapDraw();
  const solids = new Map([...model.solids].filter(([id]) => id !== 11));

  draw.show({ maps, scale, stale: false }, solids);
  expect([...draw.faces.keys()]).toEqual([12]);
  draw.show({ maps, scale, stale: false }, model.solids);
  expect([...draw.faces.keys()].toSorted((a, b) => a - b)).toEqual([11, 12]);
});

test("a map's group is out of sight until it is shown", () => {
  const draw = new MapDraw();

  expect(draw.group.visible).toBe(true);
  draw.visible(false);
  expect(draw.group.visible).toBe(false);
});
