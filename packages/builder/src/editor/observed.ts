// A pass-through in front of the engine (#908): every call goes on to the real engine, and each
// is told with what it answered. The editor's canvas draws from the answers; the controller's
// tests record the calls.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type {
  Answer,
  Element,
  Engine,
  Hit,
  Id,
  Fit,
  Fitting,
  Landed,
  Landing,
  Nearby,
  Operation,
  Ray,
  Reach,
  Reading,
  Rectangle,
  Refused,
  Triangle,
} from "@sunreye/scene";

/** One call of the engine and what it answered. */
export type Call =
  | {
      readonly name: "load";
      readonly args: readonly [string];
      readonly result: Answer | Refused;
    }
  | {
      readonly name: "apply" | "begin" | "preview";
      readonly args: readonly [Operation];
      readonly result: Answer | Refused;
    }
  | {
      readonly name: "commit" | "cancel" | "undo" | "redo";
      readonly args: readonly [];
      readonly result: Answer | Refused;
    }
  | {
      readonly name: "save";
      readonly args: readonly [];
      readonly result: string | Refused;
    }
  | {
      readonly name: "read";
      readonly args: readonly [readonly Id[]];
      readonly result: Reading | Refused;
    }
  | {
      readonly name: "rectangle";
      readonly args: readonly [readonly Id[]];
      readonly result: Rectangle | Refused;
    }
  | {
      readonly name: "keptFree";
      readonly args: readonly [Id];
      readonly result: readonly Triangle[] | Refused;
    }
  | {
      readonly name: "landing";
      readonly args: readonly [Landing];
      readonly result: Landed | Refused;
    }
  | {
      readonly name: "fit";
      readonly args: readonly [Fitting];
      readonly result: Fit | Refused;
    }
  | {
      readonly name: "pick";
      readonly args: readonly [Ray];
      readonly result: Hit | null | Refused;
    }
  | {
      readonly name: "nearby";
      readonly args: readonly [Reach];
      readonly result: Nearby | Refused;
    }
  | {
      readonly name: "elements";
      readonly args: readonly [];
      readonly result: readonly Element[];
    };

/** Told each call once it has answered. */
export type Observe = (call: Call) => void;

/** A call that ends a drag or steps through the history, told. */
const ended =
  (engine: Readonly<Engine>, observe: Observe, name: "commit" | "cancel" | "undo" | "redo") =>
  (): Answer | Refused => {
    const result = engine[name]();

    observe({ name, args: [], result });

    return result;
  };

/** A call that takes an operation, told. */
const edited =
  (engine: Readonly<Engine>, observe: Observe, name: "apply" | "begin" | "preview") =>
  (operation: Operation): Answer | Refused => {
    const result = engine[name](operation);

    observe({ name, args: [operation], result });

    return result;
  };

/** The calls that read: they edit nothing. */
const reads = (
  engine: Readonly<Engine>,
  observe: Observe,
): Pick<Engine, "save" | "read" | "rectangle" | "pick" | "nearby" | "elements"> => ({
  save: () => {
    const result = engine.save();

    observe({ name: "save", args: [], result });

    return result;
  },
  read: (ids) => {
    const result = engine.read(ids);

    observe({ name: "read", args: [ids], result });

    return result;
  },
  rectangle: (ids) => {
    const result = engine.rectangle(ids);

    observe({ name: "rectangle", args: [ids], result });

    return result;
  },
  pick: (ray) => {
    const result = engine.pick(ray);

    observe({ name: "pick", args: [ray], result });

    return result;
  },
  nearby: (reach) => {
    const result = engine.nearby(reach);

    observe({ name: "nearby", args: [reach], result });

    return result;
  },
  elements: () => {
    const result = engine.elements();

    observe({ name: "elements", args: [], result });

    return result;
  },
});

/** The roof a face keeps free of modules, told. */
const keptFree =
  (engine: Readonly<Engine>, observe: Observe) =>
  (face: Id): readonly Triangle[] | Refused => {
    const result = engine.keptFree(face);

    observe({ name: "keptFree", args: [face], result });

    return result;
  };

/** Where Lay row would lay its module, told. */
const landingTold =
  (engine: Readonly<Engine>, observe: Observe) =>
  (landing: Landing): Landed | Refused => {
    const result = engine.landing(landing);

    observe({ name: "landing", args: [landing], result });

    return result;
  };

/** How a Wire drag's modules fit, told. */
const fitTold =
  (engine: Readonly<Engine>, observe: Observe) =>
  (fitting: Fitting): Fit | Refused => {
    const result = engine.fit(fitting);

    observe({ name: "fit", args: [fitting], result });

    return result;
  };

/** `engine`, with each call told to `observe` once it has answered. Typed as the engine is: a
 * call the engine gains fails the type check here until it is passed through too. */
export function observed(engine: Readonly<Engine>, observe: Observe): Engine {
  return {
    load: (document) => {
      const result = engine.load(document);

      observe({ name: "load", args: [document], result });

      return result;
    },
    apply: edited(engine, observe, "apply"),
    begin: edited(engine, observe, "begin"),
    preview: edited(engine, observe, "preview"),
    commit: ended(engine, observe, "commit"),
    cancel: ended(engine, observe, "cancel"),
    undo: ended(engine, observe, "undo"),
    redo: ended(engine, observe, "redo"),
    ...reads(engine, observe),
    keptFree: keptFree(engine, observe),
    landing: landingTold(engine, observe),
    fit: fitTold(engine, observe),
    // Neither changes the scene shown.
    hand: (limits) => {
      engine.hand(limits);
    },
    inputs: (device) => engine.inputs(device),
    check: () => engine.check(),
    bakeKey: () => engine.bakeKey(),
    unplaced: () => engine.unplaced(),
    lines: () => engine.lines(),
    results: (instant) => engine.results(instant),
    sun: (moment) => engine.sun(moment),
    year: (run) => engine.year(run),
    yearPart: (run, months) => engine.yearPart(run, months),
    mergeYears: (parts, warranty) => engine.mergeYears(parts, warranty),
    tracePart: (share, shares, atMost) => engine.tracePart(share, shares, atMost),
    kept: () => engine.kept(),
    keep: (kept) => engine.keep(kept),
    maps: (run) => engine.maps(run),
    silhouette: (id) => engine.silhouette(id),
    surround: (neighbours) => {
      engine.surround(neighbours);
    },
  };
}

/** What `call` changed in the scene shown; none for a read, a save and a refused call: only an
 * answer names what changed. */
export function changeOf({ result }: Call): Answer | undefined {
  return result instanceof Object && "changed" in result ? result : undefined;
}
