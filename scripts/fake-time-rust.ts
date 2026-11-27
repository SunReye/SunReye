// Rust tests wait on no wall clock either: a wait (`sleep`, `timeout`, `silent_for`) runs on paused
// tokio time (`start_paused = true` or `tokio::time::pause()`), and a thread's sleep or a std
// channel's timeout, which pausing does not move, is refused. A test that needs no wait but would
// race the clock (an elapsed second between two requests) is paused by hand: this cannot see it.
//
// A wait the test is about, such as real work that must not move the paused clock, says so in a
// `// real-time: <why>` comment on the line above it.
//
// It reads one `fn` at a time, through the `fn`s of the same file a test runs by name, so a wait
// made by a helper in another file is not seen. Paused time advances whenever the runtime is idle,
// so a budget around a real socket's event fires at once: await the event, not a budget.

export interface RustWait {
  readonly name: string;
  readonly call: string;
  readonly line: number;
}

interface Wait {
  readonly call: string;
  readonly found: RegExp;
  /** The wall's whatever the runtime's clock: pausing does not make it fake. */
  readonly wall: boolean;
}

const WAITS: readonly Wait[] = [
  { call: "sleep_until", found: /\bsleep_until\(/u, wall: false },
  { call: "sleep", found: /(?<!thread::)\bsleep\(/u, wall: false },
  { call: "timeout", found: /\btimeout(?:_at)?\(/u, wall: false },
  { call: "silent_for", found: /\bsilent_for\(/u, wall: false },
  { call: "recv_timeout", found: /\brecv_timeout\(/u, wall: true },
  { call: "thread::sleep", found: /\bthread::sleep\(/u, wall: true },
];

/** The tests of the workspace's Rust packages (Cargo.toml's members) and their helpers. */
const TESTS =
  /^(?:apps\/home\/core|crates\/[^/]+|packages\/catalogue)\/(?:.*\/)?(?:tests\.rs|tests\/.*\.rs)$/u;

/** A `fn` and the attributes and docs just above it. */
const FN =
  /^((?:[ \t]*(?:#\[.*|\/\/\/.*)\n)*)[ \t]*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+(\w+)/gmu;

interface Found {
  readonly call: string;
  readonly line: number;
  readonly wall: boolean;
}

interface RustFn {
  readonly name: string;
  readonly test: boolean;
  /** It pauses tokio's clock itself. */
  readonly pauses: boolean;
  readonly waits: readonly Found[];
  /** The names it mentions followed by a `(`. */
  readonly calls: ReadonlySet<string>;
}

const lineAt = (source: string, index: number) => source.slice(0, index).split("\n").length;

/** The waits on the lines of a `fn`'s body, `first` being the number of its first line. */
function waitsIn(lines: readonly string[], first: number): Found[] {
  return lines.flatMap((text, offset) => {
    const code = text.replace(/\/\/.*$/u, "");
    const noted = /\/\/ real-time:/u.test(lines[offset - 1] ?? "");
    const declared = offset === 0 && /\bfn\s/u.test(code);

    return noted || declared
      ? []
      : // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a parameter only read.
        WAITS.flatMap(({ call, found, wall }) =>
          found.test(code) ? [{ call, line: first + offset, wall }] : [],
        );
  });
}

/** The `fn`s of a Rust source, a body being everything up to the next `fn`. */
function rustFns(source: string): RustFn[] {
  const items = [...source.matchAll(FN)];

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a match, only read.
  return items.map((item, index) => {
    const [, attributes = "", name = ""] = item;
    const start = item.index + attributes.length;
    const body = source.slice(start, items[index + 1]?.index ?? source.length);
    const code = body.replaceAll(/\/\/.*$/gmu, "");

    return {
      name,
      test: /#\[(?:tokio::)?test\b/u.test(attributes),
      pauses: /start_paused\s*=\s*true|\btime::pause\(\)/u.test(`${attributes}${code}`),
      waits: waitsIn(body.split("\n"), lineAt(source, start)),
      // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a parameter only read.
      calls: new Set([...code.matchAll(/\b(\w+)\s*\(/gu)].map((call) => call[1] ?? "")),
    };
  });
}

/** What `name` runs, itself and through the file's other `fn`s; names that are no `fn` too. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a map, only read.
function reach(name: string, byName: ReadonlyMap<string, readonly RustFn[]>): ReadonlySet<string> {
  const seen = new Set([name]);

  for (const next of seen) {
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a `fn`, only read.
    const calls = (byName.get(next) ?? []).flatMap((fn) => Array.from(fn.calls));

    for (const call of calls) seen.add(call);
  }

  return seen;
}

/**
 * Every wait of a Rust test file that is not on paused time. A test is paused when it, or a `fn`
 * of the file it runs, pauses the clock; a helper's wait is held against the tests that run it,
 * and against nothing else only when no test of the file runs it.
 */
export function realTimeRust(path: string, source: string): RustWait[] {
  if (!TESTS.test(path)) return [];

  const fns = rustFns(source);
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a parameter only read.
  const byName = Map.groupBy(fns, (fn) => fn.name);

  const unpaused = (name: string) =>
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a parameter only read.
    ![...reach(name, byName)].some((ran) => byName.get(ran)?.some((fn) => fn.pauses) ?? false);

  const running = (helper: string) =>
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a parameter only read.
    fns.filter((fn) => fn.test && reach(fn.name, byName).has(helper));

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a parameter only read.
  return fns.flatMap((fn) => {
    const runners = fn.test ? [fn] : running(fn.name);
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a parameter only read.
    const held = runners.length === 0 || runners.some((test) => unpaused(test.name));

    return fn.waits
      .filter((wait) => wait.wall || held)
      .map((wait) => ({ name: fn.name, call: wait.call, line: wait.line }));
  });
}
