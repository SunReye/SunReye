import type { Lens } from "./lens.ts";
import { DEPTH_METRES, depthDefines } from "./depth-metres.ts";
import {
  AdditiveBlending,
  DoubleSide,
  Material,
  Mesh,
  type Object3D,
  OrthographicCamera,
  type DepthTexture,
  type Fog,
  type Scene,
  ShaderMaterial,
  type Texture,
  Uniform,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { VERTEX } from "./lens-shaders.ts";

const COMPOSITE = `
  #include <packing>
  ${DEPTH_METRES}

  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform sampler2D tDepth;
  uniform sampler2D tOcclusion;
  uniform float cameraNear;
  uniform float cameraFar;
  uniform float fogNear;
  uniform float fogFar;
  uniform vec3 fogColour;

  void main() {
    vec4 scene = texture2D(tScene, vUv);
    float depth = texture2D(tDepth, vUv).x;
    vec3 ao = texture2D(tOcclusion, vUv).rgb;
    float metres = metresAt(depth, cameraNear, cameraFar);
    float fog = smoothstep(fogNear, fogFar, metres);

    // The scene already holds lit surfaces plus scattered light. Darken the surfaces alone.
    vec3 air = fogColour * fog;
    gl_FragColor = vec4(scene.rgb + (scene.rgb - air) * (ao - 1.0), scene.a);
    if (depth == 1.0) gl_FragColor = scene;
  }
`;

/** Whether `object` only adds light over what lies under it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js objects are mutable classes.
const adds = (object: Object3D): boolean =>
  object instanceof Mesh &&
  object.material instanceof Material &&
  object.material.blending === AdditiveBlending;

/** Runs `draw` with what only adds light over what lies under it hidden, as a lit pane's spill:
 * it is no surface. Drawn into the occlusion's normals, it stood in for the surface under it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js hides by flipping `visible`.
export function asSurfaces(scene: Object3D, draw: () => void): void {
  const hidden: Object3D[] = [];

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js hands each object as it is.
  scene.traverseVisible((object) => {
    if (adds(object)) hidden.push(object);
  });

  for (const object of hidden) object.visible = false;

  try {
    draw();
  } finally {
    for (const object of hidden) object.visible = true;
  }
}

export class OcclusionPass extends GTAOPass {
  readonly #composite: FullScreenQuad;
  readonly #uniforms;
  readonly #fog: Fog;

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws with them.
  constructor(scene: Scene, camera: Lens, depth: DepthTexture, fog: Fog) {
    super(scene, camera, 1, 1);
    this.#fog = fog;
    this.output = GTAOPass.OUTPUT.Off;
    // The crate promises no winding. Draw both sides with the normal of the side seen.
    this.normalMaterial.side = DoubleSide;
    this.#uniforms = {
      tScene: new Uniform<Texture | null>(null),
      tDepth: { value: depth },
      tOcclusion: { value: this.gtaoMap },
      cameraNear: { value: camera.near },
      cameraFar: { value: camera.far },
      fogNear: { value: fog.near },
      fogFar: { value: fog.far },
      fogColour: { value: fog.color },
    };
    this.#composite = new FullScreenQuad(
      new ShaderMaterial({
        uniforms: this.#uniforms,
        defines: depthDefines(camera),
        vertexShader: VERTEX,
        fragmentShader: COMPOSITE,
        depthTest: false,
        depthWrite: false,
      }),
    );
  }

  /** Occludes what `camera` sees, in place of what the last did: its depth is metres by its own
   * projection. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws with it.
  aim(camera: Lens): void {
    this.camera = camera;
    this.gtaoMaterial.defines["PERSPECTIVE_CAMERA"] = camera instanceof OrthographicCamera ? 0 : 1;
    this.gtaoMaterial.needsUpdate = true;
    this.#uniforms.cameraNear.value = camera.near;
    this.#uniforms.cameraFar.value = camera.far;
    this.#composite.material.defines = depthDefines(camera);
    this.#composite.material.needsUpdate = true;
  }

  /** Wide and soft, with the sample count of the current 3D quality (ADR 20). */
  sample(samples: number): void {
    this.updateGtaoMaterial({
      radius: 2,
      distanceExponent: 1.5,
      thickness: 1.5,
      scale: 1.5,
      samples,
    });
    this.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      rings: 2,
      samples,
    });
  }

  /* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws with them. */
  override render(
    renderer: WebGLRenderer,
    write: WebGLRenderTarget,
    read: WebGLRenderTarget,
  ): void {
    asSurfaces(this.scene, () => {
      super.render(renderer, write, read, 0, false);
    });
    this.#uniforms.tScene.value = read.texture;
    this.#uniforms.fogNear.value = this.#fog.near;
    this.#uniforms.fogFar.value = this.#fog.far;
    renderer.setRenderTarget(write);
    this.#composite.render(renderer);
  }
  /* oxlint-enable typescript/prefer-readonly-parameter-types */

  override dispose(): void {
    super.dispose();
    this.#composite.material.dispose();
    this.#composite.dispose();
  }
}
