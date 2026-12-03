// The occlusion bake's GLSL (ADR 35 Occlusion bake), ported from the ray-traced spike
// (notes/webgpu-gi-spike/rt): each surface drawn flat into its place in the atlas, a fan of rays
// a texel traced against every triangle, and a resolve that averages the passes, fills each
// chart's padding and blurs by one texel.
import { BVHShaderGLSL } from "three-mesh-bvh";

/** Within this, metres, an occluder counts in full at the surface and fades out by its end. */
export const REACH = 3;

/** Each texel drawn where its surface lies in the atlas, with its place and normal in the world;
 * `jitter` moves the whole draw by under a texel, a pass at a time. */
export const TRACE_VERTEX = `
in vec2 uv1;
uniform vec2 jitter;
out vec3 world;
out vec3 facing;

void main() {
  world = (modelMatrix * vec4(position, 1.0)).xyz;
  facing = normalize(mat3(modelMatrix) * normal);
  gl_Position = vec4(uv1 * 2.0 - 1.0 + jitter, 0.0, 1.0);
}`;

/** How much of the sky a texel sees, over `RAYS` cosine-weighted rays: point `k` of one
 * Hammersley set over all the bake's rays, turned per texel, so the rays of all the passes
 * together are stratified. The face's own normal, turned to the side the mesh's smoothed one
 * faces, so rays at a corner leave its face, not the corner's average. */
export const TRACE_FRAGMENT = `
precision highp isampler2D;
precision highp usampler2D;
${BVHShaderGLSL.common_functions}
${BVHShaderGLSL.bvh_struct_definitions}
${BVHShaderGLSL.bvh_ray_functions}
uniform BVH bvh;
uniform float pass;
uniform float total;
in vec3 world;
in vec3 facing;
out vec4 colour;

float radical(uint b) {
  b = (b << 16u) | (b >> 16u);
  b = ((b & 0x55555555u) << 1u) | ((b & 0xAAAAAAAAu) >> 1u);
  b = ((b & 0x33333333u) << 2u) | ((b & 0xCCCCCCCCu) >> 2u);
  b = ((b & 0x0F0F0F0Fu) << 4u) | ((b & 0xF0F0F0F0u) >> 4u);
  b = ((b & 0x00FF00FFu) << 8u) | ((b & 0xFF00FF00u) >> 8u);
  return float(b) * 2.3283064365386963e-10;
}

float hash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 n = normalize(cross(dFdx(world), dFdy(world)));
  if (dot(n, facing) < 0.0) n = -n;
  vec3 t = normalize(cross(n, abs(n.y) < 0.99 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  vec3 b = cross(n, t);
  vec2 turn = vec2(hash(vec3(floor(gl_FragCoord.xy), 1.0)), hash(vec3(floor(gl_FragCoord.yx), 7.0)));
  float open = 0.0;

  for (int i = 0; i < RAYS; i++) {
    float k = pass * float(RAYS) + float(i);
    float u1 = fract((k + 0.5) / total + turn.x);
    float u2 = fract(radical(uint(k)) + turn.y);
    float s = sqrt(u1);
    float phi = 6.2831853 * u2;
    vec3 ray = normalize(t * cos(phi) * s + b * sin(phi) * s + n * sqrt(1.0 - u1));
    uvec4 face;
    vec3 normal;
    vec3 barycentric;
    float side;
    float dist;
    bool hit = bvhIntersectFirstHit(bvh, world + n * 0.004, ray, face, normal, barycentric, side, dist);
    open += hit ? smoothstep(0.0, ${REACH.toFixed(1)}, dist) : 1.0;
  }

  colour = vec4(vec3(open / float(RAYS)), 1.0);
}`;

export const RESOLVE_VERTEX = `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** The passes' sum divided out: a texel no surface drew (a chart's padding) takes its drawn
 * neighbours' mean, so filtering at a chart's edge reads no black; a drawn one a Gaussian of its
 * drawn neighbours within one texel, which removes the rays' last grain. */
export const RESOLVE_FRAGMENT = `
uniform sampler2D summed;
out vec4 colour;

vec4 mean(ivec2 at, ivec2 last, int reach, float spread) {
  vec4 sum = vec4(0.0);
  for (int x = -reach; x <= reach; x++)
    for (int y = -reach; y <= reach; y++) {
      vec4 near = texelFetch(summed, clamp(at + ivec2(x, y), ivec2(0), last), 0);
      float weight = spread > 0.0 ? exp(-float(x * x + y * y) / spread) : 1.0;
      if (near.a > 0.0) sum += vec4(near.rgb / near.a, 1.0) * weight;
    }
  return sum;
}

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(summed, 0) - 1;
  vec4 sum = texelFetch(summed, at, 0).a > 0.0 ? mean(at, last, 1, 1.0) : mean(at, last, 3, 0.0);
  colour = vec4(vec3(sum.a > 0.0 ? sum.r / sum.a : 1.0), 1.0);
}`;
