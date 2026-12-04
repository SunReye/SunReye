// The scene's finishes (ADR 20 Look): a white-box model. Everything built is matte clay in a few
// flat tones, so its form comes from the light alone; only the modules' dark glass and the panes
// reflect. Two maps are generated in code, a module's cells and the light a lit opening spills.
import {
  AdditiveBlending,
  ClampToEdgeWrapping,
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  ShaderChunk,
  SRGBColorSpace,
} from "three";
import { GROUPS, type GroupName, type Pixels } from "./pixels.ts";
import { warmed } from "./warm.ts";

const textures = new Map<string, DataTexture>();

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js uploads the pixels as they are.
function texture(key: string, pixels: Pixels): DataTexture {
  const made = new DataTexture(pixels.data, pixels.w, pixels.h);

  // The albedo is colour; roughness and a module's glow mask are data.
  made.colorSpace = key.endsWith(".map") ? SRGBColorSpace : NoColorSpace;
  made.wrapS = made.wrapT = RepeatWrapping;
  made.magFilter = LinearFilter;
  made.minFilter = LinearMipmapLinearFilter;
  made.generateMipmaps = true;
  made.anisotropy = 8;
  made.needsUpdate = true;

  return made;
}

/** One map of a group: the warm-up worker's, or generated here on first use. */
function map(name: GroupName, kind: string): DataTexture {
  const key = `${name}.${kind}`;
  const cached = textures.get(key);

  if (cached !== undefined) return cached;

  for (const [made, pixels] of Object.entries<Pixels>(warmed[name] ?? GROUPS[name]())) {
    textures.set(made, texture(made, pixels));
  }

  const generated = textures.get(key);

  if (generated === undefined) throw new Error(`no map ${key}`);

  return generated;
}

/** The model's clay tones. None is white: the tone mapping keeps a sunlit face under the page's
 * white, and a shaded one well apart from it. */
export const TONE = {
  /** Walls, chimneys, obstacles, posts and frames: matte off-white. */
  clay: 0xe6e3dd,
  /** Roof faces: a cooler light grey, so a roof reads against its walls. */
  roof: 0xc9cdd2,
  /** The studio floor. */
  floor: 0xcfd1d4,
  /** Crowns and hedges: clay with a breath of green. */
  foliage: 0xc6cdbd,
  /** Trunks and wooden fences: clay with a breath of wood. */
  wood: 0xd3c9ba,
  /** Metal fences and door leaves: a darker grey. */
  metal: 0x9da1a6,
} as const;

/** Each ground surface's flat grey, a step apart from the studio floor and from the others. */
export const GROUND = {
  lawn: 0xbcc2b8,
  paving: 0xdcdcd8,
  driveway: 0xb3b5b8,
  gravel: 0xc4c1ba,
  path: 0xe2ddd3,
  /** A car place's footprint. */
  parking: 0xa9acb0,
} as const;

/** How much stronger glass mirrors the sky than the sky lights the clay: the sky model is kept
 * dim as a light (light.ts), and would leave the glass blank. */
const GLASS = 3;

/** Matte, with no map: `tone`, or a block's own colour as a flat tint. */
function matte(tone: number, colour?: string): MeshStandardMaterial {
  return new MeshStandardMaterial({ color: colour ?? tone, roughness: 0.92, metalness: 0 });
}

/** Clay: walls in a block's wall colour, chimneys, obstacles, poles and wall fences. */
export const clay = (colour?: string): MeshStandardMaterial => matte(TONE.clay, colour);

/** A roof face, pitched or flat, in its block's roof colour. */
export const roofing = (colour?: string): MeshStandardMaterial => matte(TONE.roof, colour);

/** The studio floor the plot stands on. */
export const floor = (): MeshStandardMaterial => matte(TONE.floor);

/** A pane: dark glass that mirrors the sky. */
export function darkGlass(): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color: 0x151b22,
    roughness: 0.06,
    metalness: 0,
    envMapIntensity: GLASS,
  });
}

/** A lit room's warm light, as its pane glows. */
const LAMPLIGHT = 0xffb35c;

/** A lit pane: dark glass whose own colour glows warm as the lamps come on (ADR 35 *Night*). */
export function litGlass(): MeshPhysicalMaterial {
  const made = darkGlass();

  made.emissive.set(LAMPLIGHT);
  made.emissiveIntensity = 0;

  return made;
}

/** The light lit panes spill on the floor or a roof below them: warm light added over what it
 * lies on, out until the lamps come on. No light source lights it; fog attenuates the added light
 * toward zero so the landing's own fog is never added twice (ADR 23). */
export function spilt(): MeshBasicMaterial {
  const light = map("spill", "map");

  // Brightest along its peak; repeated, either end would bleed into the opposite edge.
  light.wrapS = light.wrapT = ClampToEdgeWrapping;

  const material = new MeshBasicMaterial({
    map: light,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    // Pulled toward the camera, so it never flickers into what it lies on.
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });

  // The landing already carries the fog colour. The additive decal contributes light alone.
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js patches it in place.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <fog_fragment>",
      ShaderChunk.fog_fragment.replace("fogColor", "vec3(0.0)"),
    );
  };

  material.customProgramCacheKey = () => "spill-fog";

  return material;
}

/** Existing PV's field: dark and glassy as a module is, with no cells drawn. */
export function field(): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color: 0x0d1218,
    roughness: 0.3,
    metalness: 0,
    envMapIntensity: GLASS * 1.5,
  });
}

/** A door's leaf: a darker grey than its frame. */
export const leaf = (): MeshStandardMaterial => matte(TONE.metal);

/** A tree's crown and a hedge: clay with a breath of green. */
export const foliage = (): MeshStandardMaterial => matte(TONE.foliage);

/** A tree's trunk: clay with a breath of wood. */
export const wood = (): MeshStandardMaterial => matte(TONE.wood);

/** A ground surface of `finish`, in its flat grey. */
export const groundFinish = (finish: keyof typeof GROUND) => (): MeshStandardMaterial =>
  matte(GROUND[finish]);

/**
 * A full-black module: black cells and backsheet under glass that mirrors the sky. Its emissive
 * lights the cells only.
 */
export function module(): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    map: map("module", "map"),
    roughnessMap: map("module", "rough"),
    roughness: 0.5,
    metalness: 0,
    // Low, so the sun and the moon leave no glare on the cells; the sky still mirrors.
    specularIntensity: 0.2,
    envMapIntensity: GLASS * 2.5,
    emissiveMap: map("module", "glow"),
    emissiveIntensity: 0,
    // Pulled toward the camera, so a module on its roof never flickers through it.
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}
