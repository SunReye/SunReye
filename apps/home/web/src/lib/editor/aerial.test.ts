/// <reference types="bun" />
// The aerial image Home lends the editor (ADR 33): the core's frame and picture as one thing to
// draw, or none where the core holds none.
import { expect, test } from "bun:test";
import { lentAerial, loadKey } from "./aerial.ts";

const FRAME = {
  width: 2,
  height: 2,
  credit: "© Hessische Verwaltung für Bodenmanagement und Geoinformation, dl-de/zero-2.0",
  licence: "Datenlizenz Deutschland – Zero – Version 2.0",
  licenceUrl: "https://www.govdata.de/dl-de/zero-2-0",
  corners: [
    [-50, -50],
    [50, -50],
    [50, 50],
    [-50, 50],
  ],
};

const urls = {
  make: () => "blob:test",
};

test("the core's frame and picture are lent as one image with its corners and credit", async () => {
  const lent = await lentAerial(
    {
      aerialFrame: () => Promise.resolve(FRAME),
      aerialImage: () => Promise.resolve(new Blob(["jpeg"], { type: "image/jpeg" })),
    },
    urls,
  );

  expect(lent?.url).toBe("blob:test");
  expect(lent?.corners.map((corner) => [...corner])).toEqual(FRAME.corners);
  expect(lent?.credit).toBe(FRAME.credit);
});

test("where the core holds no image, none is lent and the picture is not asked for", async () => {
  let asked = false;

  const lent = await lentAerial(
    {
      aerialFrame: () => Promise.resolve({ problem: "site.none" }),
      aerialImage: () => {
        asked = true;

        return Promise.resolve(new Blob([]));
      },
    },
    urls,
  );

  expect(lent).toBeUndefined();
  expect(asked).toBe(false);
});

test("a frame that does not hold four corners lends none", async () => {
  const lent = await lentAerial(
    {
      aerialFrame: () => Promise.resolve({ ...FRAME, corners: [[0, 0]] }),
      aerialImage: () => Promise.resolve(new Blob([])),
    },
    urls,
  );

  expect(lent).toBeUndefined();
});

const site = (loadedAt?: string) => ({
  optedIn: true,
  regions: [],
  load: { state: "idle" },
  ...(loadedAt !== undefined && { loadedAt }),
});

test("the image is asked for again when a load ends, by what the site last fetched", () => {
  expect(loadKey()).toBeUndefined();
  expect(loadKey({ problem: "auth.forbidden" })).toBe("viewer");
  expect(loadKey(site())).toBe("none");
  expect(loadKey(site("2026-12-02T10:00:00Z"))).not.toBe(loadKey(site("2026-12-02T11:00:00Z")));
});
