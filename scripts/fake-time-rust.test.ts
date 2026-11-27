import { expect, test } from "bun:test";
import { realTimeRust } from "./fake-time-rust.ts";

const CORE = "apps/home/core/src/x/tests.rs";

/** The waits found in a Rust test file, as `name:line call`. */
const waits = (source: string, path = CORE) =>
  realTimeRust(path, source).map((f) => `${f.name}:${f.line} ${f.call}`);

test("a sleep in a test on the wall clock is real time, with its test and line", () => {
  const source = [
    "#[tokio::test]",
    "async fn a_tick_sends_nothing() {",
    "    tokio::time::sleep(SECOND).await;",
    "}",
  ].join("\n");

  expect(waits(source)).toEqual(["a_tick_sends_nothing:3 sleep"]);
});

test("a test on paused time may wait: start_paused or time::pause", () => {
  expect(
    waits(
      "#[tokio::test(start_paused = true)]\nasync fn a() {\n    tokio::time::sleep(SECOND).await;\n}",
    ),
  ).toEqual([]);
  expect(
    waits(
      "#[tokio::test]\nasync fn b() {\n    tokio::time::pause();\n    tokio::time::sleep(SECOND).await;\n}",
    ),
  ).toEqual([]);
  expect(
    waits(
      '#[tokio::test(flavor = "current_thread", start_paused = true)]\nasync fn c() {\n    sleep_until(at).await;\n}',
    ),
  ).toEqual([]);
});

const body = (line: string) => `#[tokio::test]\nasync fn t() {\n    ${line}\n}`;

test("a timeout, a sleep until and a silence are waits", () => {
  expect(waits(body("tokio::time::timeout(HANG, rx.recv()).await.unwrap();"))).toEqual([
    "t:3 timeout",
  ]);
  expect(waits(body("tokio::time::sleep_until(start + STEP).await;"))).toEqual(["t:3 sleep_until"]);
  expect(waits(body("assert!(events.silent_for(SECOND * 5).await);"))).toEqual(["t:3 silent_for"]);
  expect(waits(body("let got = rx.recv_timeout(WAIT).unwrap();"))).toEqual(["t:3 recv_timeout"]);
});

test("a thread's sleep blocks the wall clock whatever the runtime's", () => {
  const source =
    "#[tokio::test(start_paused = true)]\nasync fn t() {\n    std::thread::sleep(STEP);\n}";

  expect(waits(source)).toEqual(["t:3 thread::sleep"]);
});

test("a helper's wait is held against the tests that run it", () => {
  const helper = "async fn until() {\n    tokio::time::sleep(TICK).await;\n}\n\n";

  expect(waits(`${helper}#[tokio::test]\nasync fn t() {\n    until().await;\n}`)).toEqual([
    "until:2 sleep",
  ]);
  expect(
    waits(`${helper}#[tokio::test(start_paused = true)]\nasync fn t() {\n    until().await;\n}`),
  ).toEqual([]);
  expect(waits(helper)).toEqual(["until:2 sleep"]);
});

test("a test that runs a helper that pauses the clock is paused", () => {
  const source = [
    "async fn core() {\n    tokio::time::pause();\n}",
    "async fn role() {\n    tokio::time::sleep(TICK).await;\n}",
    "#[tokio::test]\nasync fn t() {\n    core().await;\n    role().await;\n}",
    "#[tokio::test]\nasync fn u() {\n    role().await;\n}",
  ].join("\n\n");

  expect(waits(source)).toEqual(["role:6 sleep"]);
});

test("a definition named for a wait is no wait", () => {
  expect(waits("async fn silent_for(&mut self, wait: Duration) -> bool {\n    true\n}")).toEqual(
    [],
  );
});

test("each test is judged on its own: a paused neighbour does not excuse it", () => {
  const source = [
    "#[tokio::test(start_paused = true)]",
    "async fn paused() {",
    "    sleep(A).await;",
    "}",
    "",
    "/// Wall clock.",
    "#[tokio::test]",
    "async fn real() {",
    "    sleep(B).await;",
    "}",
  ].join("\n");

  expect(waits(source)).toEqual(["real:9 sleep"]);
});

test("a comment or a name that only ends in sleep is no wait", () => {
  const source = [
    "#[tokio::test]",
    "async fn t() {",
    "    // sleep(1) would wait",
    "    let asleep = no_sleep(1);",
    "    let slept = timeout_ms(2);",
    "}",
  ].join("\n");

  expect(waits(source)).toEqual([]);
});

test("the rule holds for the tests of the core and the crates, not for sources or other files", () => {
  const source = "#[tokio::test]\nasync fn t() {\n    sleep(A).await;\n}";

  for (const path of [
    "apps/home/core/src/spot/tests.rs",
    "apps/home/core/src/api/tests/live.rs",
    "apps/home/core/tests/logs.rs",
    "crates/pv/src/tests/profile.rs",
    "crates/synth/tests/run.rs",
    "packages/catalogue/src/tests.rs",
  ]) {
    expect(waits(source, path)).toEqual(["t:3 sleep"]);
  }

  expect(waits(source, "apps/home/core/src/spot.rs")).toEqual([]);
  expect(waits(source, "crates/scene/benches/operations/main.rs")).toEqual([]);
});

test("a wait marked `real-time:` with its reason is the one a test is about", () => {
  const source = [
    "#[tokio::test(start_paused = true)]",
    "async fn t() {",
    "    // real-time: the storage thread's work must not move the paused clock.",
    "    std::thread::sleep(STEP);",
    "    std::thread::sleep(STEP);",
    "}",
  ].join("\n");

  expect(waits(source)).toEqual(["t:5 thread::sleep"]);
});
