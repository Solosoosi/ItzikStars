// How things look in the light: soft painted shading, a bright rim, a bit of shine
// and a thin outline in a darker shade of the thing itself.

import {
  BackSide,
  Color,
  DataTexture,
  LinearFilter,
  type Material,
  MeshBasicMaterial,
  MeshToonMaterial,
  RedFormat,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from 'three';

/** From shadow to light. A soft step in the middle keeps the drawn look without hard bands. */
const ramp = new DataTexture(
  Uint8Array.from({ length: 64 }, (_, i) => {
    const t = i / 63;
    const step = Math.min(1, Math.max(0, (t - 0.46) / 0.11));
    return 255 * (0.36 + 0.12 * t + 0.52 * step * step * (3 - 2 * step));
  }),
  64,
  1,
  RedFormat,
);
ramp.minFilter = ramp.magFilter = LinearFilter;
ramp.needsUpdate = true;

export const INK = '#1b1430';

/** The finishing touch: a rim of light from the sky and a highlight where the sun is mirrored. */
const POLISH = /* glsl */ `
  vec3 polishNormal = normalize(vNormal);
  vec3 polishView = normalize(vViewPosition);
  // Shadows turn a little violet instead of grey.
  float polishDark = 1.0 - clamp(dot(outgoingLight, vec3(0.34)) / max(0.02, dot(diffuseColor.rgb, vec3(0.34))), 0.0, 1.0);
  outgoingLight *= mix(vec3(1.0), vec3(1.0, 0.84, 1.16), polishDark);
  float polishRim = pow(1.0 - clamp(dot(polishNormal, polishView), 0.0, 1.0), 2.6);
  outgoingLight += (diffuseColor.rgb * 0.75 + 0.05) * polishRim * smoothstep(-0.35, 0.8, polishNormal.y);
  #if NUM_DIR_LIGHTS > 0
    vec3 polishHalf = normalize(directionalLights[0].direction + polishView);
    float polishGlint = clamp(dot(polishNormal, polishHalf), 0.0, 1.0);
    // Metal mirrors white light, everything else shines in its own color.
    outgoingLight += vShine * (pow(polishGlint, 42.0) * 0.75 + pow(polishGlint, 9.0) * 0.2) * mix(diffuseColor.rgb * 1.5 + 0.08, vec3(1.0), vShine * vShine);
  #endif`;

function polish(shader: WebGLProgramParametersWithUniforms, before = '', after = ''): void {
  shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute vec2 aFinish;\nvarying float vShine;\nvoid main() {\nvShine = aFinish.x;');
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `varying float vShine;\n${before}\nvoid main() {`)
    .replace('#include <opaque_fragment>', `${POLISH}\n${after}\n#include <opaque_fragment>`);
}

interface Knob {
  value: number;
}

export interface SkinMaterial extends MeshToonMaterial {
  /** 1 turns the whole model white for a moment. */
  flash: Knob;
  tint: { value: Color };
  tintAmount: Knob;
}

/** For characters: can flash, take on a tint, and turn see-through with `opacity`. */
export function skinMaterial(): SkinMaterial {
  const material = new MeshToonMaterial({ vertexColors: true, gradientMap: ramp, transparent: true }) as SkinMaterial;
  material.flash = { value: 0 };
  material.tint = { value: new Color('#ffffff') };
  material.tintAmount = { value: 0 };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uFlash = material.flash;
    shader.uniforms.uTint = material.tint;
    shader.uniforms.uTintAmount = material.tintAmount;
    polish(
      shader,
      'uniform float uFlash;\nuniform vec3 uTint;\nuniform float uTintAmount;',
      'outgoingLight = mix(mix(outgoingLight, uTint, uTintAmount), vec3(1.0), uFlash);',
    );
  };
  material.customProgramCacheKey = () => 'skin';
  return material;
}

/** Pictures and numbers on shirts, in the same light as the shirt. */
export const decalMaterial = (map: Texture): MeshToonMaterial =>
  new MeshToonMaterial({ map, gradientMap: ramp, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

/** Only fills in how far away things are, so a see-through model does not show its insides. */
export function depthOnly(): MeshBasicMaterial {
  return new MeshBasicMaterial({ colorWrite: false, transparent: true });
}

export interface OutlineMaterial extends MeshBasicMaterial {
  thickness: Knob;
}

/** The line around things: the same model, slightly bigger and inside out. */
export function outlineMaterial(thickness: number, behind = 0): OutlineMaterial {
  const material = new MeshBasicMaterial({ side: BackSide, vertexColors: true, transparent: true }) as OutlineMaterial;
  material.thickness = { value: thickness };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uThickness = material.thickness;
    shader.uniforms.uBehind = { value: behind };
    shader.uniforms.uInk = { value: new Color(INK) };
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform float uThickness;\nuniform float uBehind;\nattribute vec2 aFinish;\nvoid main() {')
      .replace('#include <begin_vertex>', 'vec3 transformed = position + normal * uThickness * aFinish.y;')
      // Pushed behind the whole character, so there is a line around it but none inside. Less near
      // the ground, or it would sink into the floor.
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 pushed = projectionMatrix * (mvPosition - vec4(0.0, 0.0, uBehind * smoothstep(0.0, 0.45, transformed.y), 0.0));
        gl_Position.z = pushed.z / pushed.w * gl_Position.w;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 uInk;\nvoid main() {')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(uInk * 0.55, outgoingLight * 0.2, 0.45);\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'outline';
  return material;
}

/** Which copies a leafy material draws: all of them, only the solid ones, or only those that are see-through. */
export type Part = 'all' | 'solid' | 'clear' | 'depth';

const SWAY = /* glsl */ `vec3 transformed = position;
  vec2 seat = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
  float bend = max(0.0, position.y) * 0.07;
  transformed.x += (sin(uTime * 1.7 + seat.x * 1.3 + seat.y * 0.7) + 0.5 * sin(uTime * 4.1 + position.z * 9.0 + seat.x)) * bend;
  transformed.z += (cos(uTime * 1.3 + seat.x * 0.6 + seat.y * 1.1) + 0.5 * cos(uTime * 3.7 + position.x * 9.0 + seat.y)) * bend;`;

/** For bushes: they sway, and every copy can turn see-through on its own (`aFade`). */
export function leafMaterial(part: Part, time: Knob): Material {
  const clear = part === 'clear';
  const material =
    part === 'depth'
      ? depthOnly()
      : new MeshToonMaterial({ vertexColors: true, gradientMap: ramp, transparent: clear });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTime = time;
    if (part !== 'depth') polish(shader, clear ? 'varying float vFade;' : '', clear ? 'diffuseColor.a *= vFade;' : '');
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform float uTime;\nattribute float aFade;\nvarying float vFade;\nvoid main() {\nvFade = aFade;')
      .replace('#include <begin_vertex>', SWAY);
    if (part !== 'all') {
      // Throws the copies away that the other material draws.
      const wrong = part === 'solid' ? 'aFade < 0.99' : 'aFade >= 0.99';
      shader.vertexShader = shader.vertexShader.replace(/}\s*$/, `if (${wrong}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n}`);
    }
  };
  material.customProgramCacheKey = () => `leaf-${part}`;
  return material;
}

/** Walls, crates, stars, bullets and everything else that just stands or flies there. */
export function toon(): MeshToonMaterial {
  const material = new MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => polish(shader);
  material.customProgramCacheKey = () => 'toon';
  return material;
}
