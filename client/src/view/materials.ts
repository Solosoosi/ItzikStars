// The comic look: flat shading in a few steps, a dark outline, and a grainy fade
// that lets things turn see-through without any sorting trouble.

import {
  BackSide,
  Color,
  type ColorRepresentation,
  DataTexture,
  MeshBasicMaterial,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  type WebGLProgramParametersWithUniforms,
} from 'three';

const steps = new DataTexture(new Uint8Array([120, 172, 226, 255, 255]), 5, 1, RedFormat);
steps.minFilter = steps.magFilter = NearestFilter;
steps.needsUpdate = true;

export const INK = '#1b1430';

/** Leaves out some of the pixels: the lower `fade`, the more see-through. */
const FADE = /* glsl */ `
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (fade < 0.995 && grain > fade) discard;
`;

interface Knob {
  value: number;
}

export interface SkinMaterial extends MeshToonMaterial {
  /** 1 turns the whole model white for a moment. */
  flash: Knob;
  fade: Knob;
  tint: { value: Color };
  tintAmount: Knob;
}

/** For characters: can flash, fade and take on a tint. */
export function skinMaterial(): SkinMaterial {
  const material = new MeshToonMaterial({ vertexColors: true, gradientMap: steps }) as SkinMaterial;
  material.flash = { value: 0 };
  material.fade = { value: 1 };
  material.tint = { value: new Color('#ffffff') };
  material.tintAmount = { value: 0 };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uFlash = material.flash;
    shader.uniforms.uFade = material.fade;
    shader.uniforms.uTint = material.tint;
    shader.uniforms.uTintAmount = material.tintAmount;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform float uFlash;\nuniform float uFade;\nuniform vec3 uTint;\nuniform float uTintAmount;\nvoid main() {\nfloat fade = uFade;\n${FADE}`)
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `#include <opaque_fragment>
        float rim = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        gl_FragColor.rgb += gl_FragColor.rgb * rim * 0.45;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uTint, uTintAmount);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), uFlash);`,
      );
  };
  material.customProgramCacheKey = () => 'skin';
  return material;
}

export interface OutlineMaterial extends MeshBasicMaterial {
  thickness: Knob;
  fade: Knob;
}

/** The dark line around things: the same model, slightly bigger and inside out. */
export function outlineMaterial(thickness: number, color: ColorRepresentation = INK): OutlineMaterial {
  const material = new MeshBasicMaterial({ color, side: BackSide }) as OutlineMaterial;
  material.thickness = { value: thickness };
  material.fade = { value: 1 };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uThickness = material.thickness;
    shader.uniforms.uFade = material.fade;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform float uThickness;\nvoid main() {')
      .replace('#include <begin_vertex>', 'vec3 transformed = position + normal * uThickness;');
    shader.fragmentShader = shader.fragmentShader.replace(
      'void main() {',
      `uniform float uFade;\nvoid main() {\nfloat fade = uFade;\n${FADE}`,
    );
  };
  material.customProgramCacheKey = () => 'outline';
  return material;
}

/** For the arena. Every copy can fade on its own through the `aFade` attribute. */
export function sceneryMaterial(options: { sway?: boolean; fades?: boolean } = {}): MeshToonMaterial & { time: Knob } {
  const material = new MeshToonMaterial({ vertexColors: true, gradientMap: steps }) as MeshToonMaterial & { time: Knob };
  material.time = { value: 0 };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTime = material.time;
    if (options.sway) {
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform float uTime;\nvoid main() {').replace(
        '#include <begin_vertex>',
        /* glsl */ `vec3 transformed = position;
        vec2 seat = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        float bend = max(0.0, position.y) * 0.075;
        transformed.x += sin(uTime * 1.7 + seat.x * 1.3 + seat.y * 0.7) * bend;
        transformed.z += cos(uTime * 1.3 + seat.x * 0.6 + seat.y * 1.1) * bend;`,
      );
    }
    if (options.fades) {
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'attribute float aFade;\nvarying float vFade;\nvoid main() {\nvFade = aFade;');
      shader.fragmentShader = shader.fragmentShader.replace(
        'void main() {',
        `varying float vFade;\nvoid main() {\nfloat fade = vFade;\n${FADE}`,
      );
    }
  };
  material.customProgramCacheKey = () => `scenery-${options.sway ? 1 : 0}-${options.fades ? 1 : 0}`;
  return material;
}

export const toon = (): MeshToonMaterial => new MeshToonMaterial({ vertexColors: true, gradientMap: steps });
