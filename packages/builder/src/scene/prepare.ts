// fallow-ignore-file unused-file -- Ultra's refining burst waits on it; #939 wires the burst into the editor.
// The GPU asked nothing until it is idle (ADR 35 Loading), ported from the prototype.
import type { WebGLRenderer } from "three";

/**
 * Resolves once the GPU has finished what was sent to it, without waiting on it: a fence, polled.
 * A call that asks the GPU a question (a program's first use, a read-back) blocks the main thread
 * until everything queued before it is drawn; asked after this, it returns at once.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js's renderer.
export function gpuIdle(renderer: WebGLRenderer): Promise<void> {
  const gl = renderer.getContext();

  if (!(gl instanceof WebGL2RenderingContext)) return Promise.resolve();

  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);

  gl.flush();

  return new Promise((resolve) => {
    const poll = (): void => {
      if (
        fence === null ||
        gl.isContextLost() ||
        gl.clientWaitSync(fence, 0, 0) !== gl.TIMEOUT_EXPIRED
      ) {
        gl.deleteSync(fence);
        resolve();
      } else setTimeout(poll, 8);
    };

    poll();
  });
}
