// The site context (ADR 33): whether the admin chose to load the site from public data, which
// stores the exact position in the core, and the aerial image it fetched.
import { refusal, type Client, type Problem } from "./client";
import type { components } from "./schema";

export type Site = components["schemas"]["Site"];

/** Where the stored aerial image lies in the scene and its credit line. */
export type AerialFrame = components["schemas"]["AerialFrame"];

/** Whose data a region's outline is, which Home ships. */
export type OutlineCredit = components["schemas"]["OutlineCredit"];

export interface Sites {
  /** Whether the admin opted in, how the load stands, and the regions there are; admin only. */
  site(): Promise<Site | Problem>;
  /** Opts in with the exact position and starts the load; a place in no region is refused
   * `site.no-region`. */
  optInSite(position: Readonly<components["schemas"]["Location"]>): Promise<Site | Problem>;
  /** Opts out: the core rounds the location again, stops a running load and deletes the image. */
  optOutSite(): Promise<Site | Problem>;
  /** Fetches the image again for the position held; the stored one is replaced only if that
   * succeeds. Admin only. */
  reloadSite(): Promise<Site | Problem>;
  /** "My house is here": a place of the scene, in metres, becomes the exact position and the site
   * is loaded again. */
  recentreSite(place: Readonly<components["schemas"]["Place"]>): Promise<Site | Problem>;
  /** Where the stored aerial image lies and its credit; every role reads it; `site.none` where
   * nothing is stored. */
  aerialFrame(): Promise<AerialFrame | Problem>;
  /** Whose data each region's outline is and on what licence; every role reads it. */
  outlineCredits(): Promise<OutlineCredit[] | Problem>;
  /** The stored aerial image, a JPEG. */
  aerialImage(): Promise<Blob | Problem>;
}

export function sites(client: Client): Sites {
  return {
    site: async () => {
      const { data, error, response } = await client.GET("/api/v1/site");

      return data ?? refusal(error, response.status);
    },
    optInSite: async (position) => {
      const { data, error, response } = await client.PUT("/api/v1/site", { body: position });

      return data ?? refusal(error, response.status);
    },
    optOutSite: async () => {
      const { data, error, response } = await client.DELETE("/api/v1/site");

      return data ?? refusal(error, response.status);
    },
    recentreSite: async (place) => {
      const { data, error, response } = await client.POST("/api/v1/site/recentre", {
        body: place,
      });

      return data ?? refusal(error, response.status);
    },
    reloadSite: async () => {
      const { data, error, response } = await client.POST("/api/v1/site/reload");

      return data ?? refusal(error, response.status);
    },
    aerialFrame: async () => {
      const { data, error, response } = await client.GET("/api/v1/site/aerial/frame");

      return data ?? refusal(error, response.status);
    },
    outlineCredits: async () => {
      const { data, error, response } = await client.GET("/api/v1/site/outlines");

      return data ?? refusal(error, response.status);
    },
    aerialImage: async () => {
      const { data, error, response } = await client.GET("/api/v1/site/aerial", {
        parseAs: "blob",
      });

      return data ?? refusal(error, response.status);
    },
  };
}
