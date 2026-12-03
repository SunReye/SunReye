// The PV layout, its module types, the uploaded car bodies the scene draws, its occlusion bakes
// and what the PV model is set against (ADR 17, 20, 35).
import { carBodies, type CarBodies } from "./car-bodies";
import { refusal, type Client, type Problem } from "./client";
import { layoutDocument, type LayoutDocument } from "./layout-document";
import { pvModel, type PvModel } from "./model";
import { occlusionBakes, type OcclusionBakes } from "./occlusion-bakes";
import type { Layout } from "@sunreye/scene";
import type { components } from "./schema";

export type ModuleType = components["schemas"]["ModuleType"];

/** The catalogue's datasheets, sheet by sheet (ADR 17). */
export type ModuleCatalogue = components["schemas"]["ModuleCatalogue"];

/** What the admin enters for a module type (ADR 17). */
export type Datasheet = components["schemas"]["Datasheet"];

/** The rounded location's typical year at half hours, the weather of a year's run (ADR 37). */
export type TypicalYear = components["schemas"]["TypicalYear"];

export interface Layouts extends CarBodies, OcclusionBakes, PvModel, LayoutDocument {
  /** The PV layout in force now. */
  layout(): Promise<Layout | Problem>;
  /** Every module type. */
  moduleTypes(): Promise<readonly ModuleType[] | Problem>;
  /** The catalogue's module datasheets. */
  moduleCatalogue(): Promise<ModuleCatalogue | Problem>;
  /** Adds a module type from its datasheet; admin only. */
  addModuleType(datasheet: Readonly<Datasheet>): Promise<ModuleType | Problem>;
  /** The rounded location's typical year; admin only. */
  typicalYear(): Promise<TypicalYear | Problem>;
}

export function layouts(client: Client): Layouts {
  return {
    ...carBodies(client),
    ...occlusionBakes(client),
    ...pvModel(client),
    ...layoutDocument(client),
    layout: async () => {
      const { data, error, response } = await client.GET("/api/v1/layout");

      return data ?? refusal(error, response.status);
    },
    moduleTypes: async () => {
      const { data, error, response } = await client.GET("/api/v1/module-types");

      return data ? data.moduleTypes : refusal(error, response.status);
    },
    moduleCatalogue: async () => {
      const { data, error, response } = await client.GET("/api/v1/module-catalogue");

      return data ?? refusal(error, response.status);
    },
    typicalYear: async () => {
      const { data, error, response } = await client.GET("/api/v1/typical-year");

      return data ?? refusal(error, response.status);
    },
    addModuleType: async (datasheet) => {
      const { data, error, response } = await client.POST("/api/v1/module-types", {
        body: datasheet,
      });

      return data ?? refusal(error, response.status);
    },
  };
}
