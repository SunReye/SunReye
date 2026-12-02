// A promise's answer as state. Made in a `$derived` of what it reads, each read gets its own
// instance, so an older answer landing late writes only the instance already let go.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a promise is read, never changed. */
export class Settled<T> {
  current: T;

  constructor(answer: Promise<T>, initial: T) {
    this.current = $state.raw(initial);
    void answer.then((value) => (this.current = value));
  }
}
