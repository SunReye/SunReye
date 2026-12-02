// The site context's opt-in (ADR 33): whether the admin chose to load the site from public data,
// which stores the exact position in the core. Admin only.
import { refusal, type Client, type Problem } from "./client";
import type { components } from "./schema";

export type Site = components["schemas"]["Site"];

export interface Sites {
  /** Whether the admin opted in, and the regions there are; admin only. */
  site(): Promise<Site | Problem>;
  /** Opts in with the exact position; a place in no region is refused `site.no-region`. */
  optInSite(position: Readonly<components["schemas"]["Location"]>): Promise<Site | Problem>;
  /** Opts out: the core rounds the location again and stops a running load. */
  optOutSite(): Promise<Site | Problem>;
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
  };
}
