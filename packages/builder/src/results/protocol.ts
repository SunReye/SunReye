// What the page and a results Worker say to each other (ADR 37, #999). A Worker holds one engine
// for its life, on the scene the page last sent it, and runs the months the page names one by one,
// so a newer run stops it between months and it keeps each month's years. It traces the shares of
// the shading table it is asked for and is handed the whole table (#1009).
import type {
  Instant,
  Kept,
  MapRun,
  Maps,
  Neighbour,
  Powered,
  ProfileLimits,
  Refused,
  TablePart,
  YearPart,
} from "@sunreye/scene";

/** A kept table with no years: one where no month's years are kept yet. */
export const NO_YEARS = new Uint8Array();

export type ToWorker =
  /** The engine's WASM, compiled once by the page. */
  | { readonly kind: "open"; readonly module: WebAssembly.Module }
  /** The scene as it stands, unsaved included, the buildings around it and the profile limits
   * the host hands (ADR 34): all a plant reads. */
  | {
      readonly kind: "scene";
      readonly document: string;
      readonly neighbours: readonly Neighbour[];
      readonly limits: Readonly<Record<number, ProfileLimits>>;
    }
  /** A year's run over `months`. `runs` holds, by month, the run's text with that month's
   * weather alone (#1010), for each of the months whose text changed since it was last sent. */
  | {
      readonly kind: "run";
      readonly generation: number;
      readonly runs?: Readonly<Record<number, string>>;
      readonly months: readonly number[];
    }
  /** One of `shares` shares of the scene's shading table (#1009), tracing `atMost` cells at
   * most. A Worker asked for the one share of one keeps the table it traced. */
  | {
      readonly kind: "trace";
      readonly generation: number;
      readonly share: number;
      readonly shares: number;
      readonly atMost?: number;
    }
  /** Stops the runs before `generation` between months. */
  | { readonly kind: "cancel"; readonly generation: number }
  | { readonly kind: "instant"; readonly generation: number; readonly instant: Instant }
  | { readonly kind: "maps"; readonly generation: number; readonly run: MapRun }
  /** What an engine of the same build kept on this scene in a session before (#999). */
  | { readonly kind: "keep"; readonly kept: Kept }
  /** Asks what the engine keeps, to store it. */
  | { readonly kind: "export" };

export type FromWorker =
  | { readonly kind: "part"; readonly generation: number; readonly part: YearPart }
  | { readonly kind: "refused"; readonly generation: number; readonly refused: Refused }
  /** A run finished or stopped, with the bytes the Worker's WASM memory holds. */
  | { readonly kind: "done"; readonly generation: number; readonly memory: number }
  /** An instant's answer, with the bytes the Worker's WASM memory holds. */
  | {
      readonly kind: "powered";
      readonly generation: number;
      readonly powered: Powered | Refused;
      readonly memory: number;
    }
  | { readonly kind: "mapped"; readonly generation: number; readonly maps: Maps | Refused }
  /** A share of the shading table, none where it had more to trace than it was let; with the
   * bytes the Worker's WASM memory holds. */
  | {
      readonly kind: "traced";
      readonly generation: number;
      readonly part: TablePart | Refused | undefined;
      readonly memory: number;
    }
  | { readonly kind: "kept"; readonly kept: Kept }
  /** What was asked at `generation` threw: the Worker's engine may be gone. */
  | { readonly kind: "failed"; readonly generation: number; readonly message: string };
