// Sparks, smoke, rings, trails and markers. All of them are flat pictures drawn by
// one shader in one go, so even a big fight costs the phone a single draw.

import {
  BufferAttribute,
  Color,
  type ColorRepresentation,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
} from 'three';

/** The pictures the shader can draw. */
export const Shape = {
  /** A round puff with a soft dark edge. */
  Puff: 0,
  /** A ring. `param` is how thick it is, as a share of the radius. */
  Ring: 1,
  /** A comic explosion. `param` is the number of spikes. */
  Burst: 2,
  /** A four-pointed twinkle. */
  Twinkle: 3,
  /** A small square piece. */
  Chip: 4,
  /** Soft light without an edge. */
  Glow: 5,
  /** A piece of a pie, pointing along `turn`. `param` is how wide it is, in radians. */
  Slice: 6,
  /** A streak that fades towards its tail. */
  Trail: 7,
  /** A see-through ball with a bright edge. */
  Bubble: 8,
  /** A filled circle with a clear edge, for areas on the ground. */
  Area: 9,
  /** A dashed ring that turns slowly. */
  Dashes: 10,
  /** A big 0 or 1. `param` says which. */
  Digit: 11,
  /** A floating screen with code that runs by. `param` is a number that makes each one different. */
  Code: 12,
  /** A ring that fills up. `param` is how full it is, 0 to 1. */
  Loading: 13,
  /** A see-through ball of smoke with a bumpy edge that keeps moving. `param` makes each one different. */
  Fume: 14,
  /** A flame that flickers, with a yellow heart. Stands up. `param` makes each one different. */
  Fire: 15,
} as const;

export interface Grain {
  shape: number;
  x: number;
  /** Height above the ground. */
  z: number;
  y: number;
  size: number;
  color: ColorRepresentation;
  alpha?: number;
  /** Rotation in radians. For flat ones this is a heading in the arena. */
  turn?: number;
  param?: number;
  /** Lies on the ground instead of facing the camera. */
  flat?: boolean;
  /** Longer in the direction of `turn`. */
  stretch?: number;
}

/** A grain that lives for a while and moves. */
export interface Flying extends Grain {
  life: number;
  /** Seconds to wait before it shows up. */
  delay?: number;
  /** Size at the end of its life. */
  grow?: number;
  dx?: number;
  dy?: number;
  dz?: number;
  /** Pulled down by this much, in tiles per second squared. */
  gravity?: number;
  /** How quickly it loses speed. 0 is never. */
  drag?: number;
  spin?: number;
  /** Keeps its strength until the end instead of fading out. */
  solid?: boolean;
}

interface Living extends Flying {
  age: number;
  r: number;
  g: number;
  b: number;
}

const CAPACITY = 900;

export class Particles {
  readonly mesh: Mesh;
  private readonly geometry = new InstancedBufferGeometry();
  private readonly material: ShaderMaterial;
  private living: Living[] = [];
  private now: Living[] = [];
  private readonly place = attribute(4);
  private readonly tint = attribute(4);
  private readonly look = attribute(4);
  private readonly extra = attribute(1);
  private count = 0;

  constructor() {
    const { geometry } = this;
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('aPlace', this.place);
    geometry.setAttribute('aTint', this.tint);
    geometry.setAttribute('aLook', this.look);
    geometry.setAttribute('aStretch', this.extra);
    this.material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      side: 2,
      uniforms: { uTime: { value: 0 } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  /** Starts something that flies off by itself. */
  emit(grain: Flying): void {
    if (this.living.length > CAPACITY - 200) return;
    this.living.push(alive(grain));
  }

  /** Draws something for this frame only. */
  draw(grain: Grain): void {
    this.now.push(alive({ ...grain, life: 1, solid: true }));
  }

  /** Moves everything and hands it to the graphics card. Call once per frame, after all `draw` calls. */
  update(dt: number): void {
    this.material.uniforms.uTime.value += dt;
    this.living = this.living.filter((g) => {
      if (g.delay && g.delay > 0) {
        g.delay -= dt;
        return true;
      }
      g.age += dt;
      const keep = Math.exp(-(g.drag ?? 0) * dt);
      g.dx = (g.dx ?? 0) * keep;
      g.dy = (g.dy ?? 0) * keep;
      g.dz = (g.dz ?? 0) * keep - (g.gravity ?? 0) * dt;
      g.x += g.dx * dt;
      g.y += g.dy * dt;
      g.z += g.dz * dt;
      if (g.z < 0.04 && !g.flat) {
        g.z = 0.04;
        g.dz = Math.abs(g.dz) * 0.35;
      }
      g.turn = (g.turn ?? 0) + (g.spin ?? 0) * dt;
      return g.age < g.life;
    });

    this.count = 0;
    // Things on the ground first, so the smoke is in front of them.
    for (const flat of [true, false]) {
      for (const g of this.now) if ((g.flat ?? false) === flat) this.write(g);
      for (const g of this.living) if ((g.flat ?? false) === flat && !(g.delay && g.delay > 0)) this.write(g);
    }
    this.now = [];
    this.geometry.instanceCount = this.count;
    for (const list of [this.place, this.tint, this.look, this.extra]) {
      list.clearUpdateRanges();
      list.addUpdateRange(0, this.count * list.itemSize);
      list.needsUpdate = true;
    }
  }

  private write(g: Living): void {
    if (this.count >= CAPACITY) return;
    const i = this.count++;
    const t = g.age / g.life;
    const size = g.grow === undefined ? g.size : g.size + (g.grow - g.size) * (1 - (1 - t) ** 2.2);
    const alpha = (g.alpha ?? 1) * (g.solid ? 1 : 1 - t ** 2.5);
    this.place.setXYZW(i, g.x, g.z, g.y, size);
    this.tint.setXYZW(i, g.r, g.g, g.b, alpha);
    this.look.setXYZW(i, g.shape, g.turn ?? 0, g.param ?? 0, g.flat ? 1 : 0);
    this.extra.setX(i, g.stretch ?? 1);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

const attribute = (size: number): InstancedBufferAttribute => {
  const list = new InstancedBufferAttribute(new Float32Array(CAPACITY * size), size);
  list.setUsage(DynamicDrawUsage);
  return list;
};

const known = new Map<ColorRepresentation, Color>();
const colorOf = (color: ColorRepresentation): Color => {
  let found = known.get(color);
  if (!found) {
    found = new Color(color);
    known.set(color, found);
  }
  return found;
};

const alive = (grain: Flying): Living => {
  const { r, g, b } = colorOf(grain.color);
  return { ...grain, age: 0, r, g, b };
};

const VERTEX = /* glsl */ `
  attribute vec4 aPlace;
  attribute vec4 aTint;
  attribute vec4 aLook;
  attribute float aStretch;
  varying vec2 vAt;
  varying vec4 vTint;
  varying vec3 vLook;
  void main() {
    vAt = position.xy;
    vTint = aTint;
    vLook = vec3(aLook.x, aLook.z, aStretch);
    float c = cos(aLook.y);
    float s = sin(aLook.y);
    vec2 corner = vec2(position.x * aStretch, position.y) * aPlace.w;
    corner = vec2(corner.x * c - corner.y * s, corner.x * s + corner.y * c);
    vec4 view;
    if (aLook.w > 0.5) {
      view = viewMatrix * vec4(aPlace.x + corner.x, aPlace.y, aPlace.z + corner.y, 1.0);
    } else {
      view = viewMatrix * vec4(aPlace.xyz, 1.0);
      view.xy += corner;
      // A bit closer to the camera, so the ground does not cut it in half.
      view.z += min(0.8, aPlace.w * 0.7);
    }
    gl_Position = projectionMatrix * view;
  }`;

const FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vAt;
  varying vec4 vTint;
  varying vec3 vLook;

  // 1 inside, 0 outside, with a smooth edge that is one pixel wide.
  float inside(float distance) {
    float blur = max(fwidth(distance), 0.0001);
    return clamp(0.5 - distance / blur, 0.0, 1.0);
  }

  void main() {
    float kind = vLook.x;
    float param = vLook.y;
    float d = length(vAt);
    float angle = atan(vAt.y, vAt.x);
    vec3 color = vTint.rgb;
    float alpha = 0.0;
    float light = 0.0;

    if (kind < 0.5) {
      alpha = inside(d - 0.97);
      color = mix(color, color * 0.62, inside(0.74 - d));
      color = mix(color, min(vec3(1.0), color * 1.25 + 0.08), inside(length(vAt - vec2(-0.25, 0.3)) - 0.34));
    } else if (kind < 1.5) {
      alpha = inside(d - 0.97) * inside(0.97 - param - d);
    } else if (kind < 2.5) {
      float spike = abs(fract(angle / 6.2831853 * param) - 0.5) * 2.0;
      float edge = mix(0.56, 0.97, pow(spike, 1.4));
      alpha = inside(d - edge);
      color = mix(color, vec3(0.012, 0.007, 0.03), inside(edge - 0.075 - d));
      color = mix(color, vec3(1.0, 0.95, 0.75), inside(d - edge * 0.55));
    } else if (kind < 3.5) {
      vec2 p = abs(vAt);
      alpha = inside(sqrt(p.x) + sqrt(p.y) - 0.98);
      color = mix(color, vec3(1.0), inside(d - 0.24));
    } else if (kind < 4.5) {
      vec2 p = abs(vAt);
      float box = max(p.x, p.y) - 0.7;
      alpha = inside(box);
      color = mix(color, color * 0.55, inside(-box - 0.2) * 0.0 + step(0.0, vAt.x + vAt.y) * 0.35);
    } else if (kind < 5.5) {
      alpha = pow(max(0.0, 1.0 - d), 2.0);
      light = 0.75;
    } else if (kind < 6.5) {
      float off = abs(angle);
      float side = (off - param * 0.5) * d;
      alpha = inside(d - 0.98) * inside(side) * smoothstep(0.1, 0.95, d);
      color = mix(color, vec3(1.0), inside(0.86 - d) * 0.8);
    } else if (kind < 7.5) {
      float along = vAt.x * 0.5 + 0.5;
      float wide = abs(vAt.y) - along;
      alpha = inside(wide) * along * along;
      light = 0.25;
    } else if (kind < 8.5) {
      float rim = smoothstep(0.62, 0.98, d);
      alpha = inside(d - 0.98) * (0.13 + rim * 0.75);
      alpha += inside(length(vAt - vec2(-0.4, 0.45)) - 0.13) * 0.6;
      color = mix(color, vec3(1.0), rim * 0.35);
    } else if (kind < 9.5) {
      alpha = inside(d - 0.98) * 0.32 + inside(d - 0.98) * inside(0.98 - param - d) * 0.6;
    } else if (kind > 14.5) {
      float luck = param * 6.2831853;
      // From the bottom to the tip: 0 to 1.
      float up = vAt.y * 0.5 + 0.5;
      float sway = (sin(uTime * 9.0 + luck + vAt.y * 2.6) * 0.15 + sin(uTime * 15.0 + luck * 3.0 + vAt.y * 5.0) * 0.06) * up;
      float x = abs(vAt.x - sway);
      float lick = 0.09 * sin(vAt.y * 9.0 - uTime * 13.0 + luck * 2.0 + sign(vAt.x - sway) * 1.3) * up;
      float tall = clamp((up - 0.03) / (0.9 + 0.07 * sin(uTime * 11.0 + luck)), 0.0, 1.0);
      float wide = (0.68 + lick) * pow(sin(3.14159265 * pow(tall, 0.52)), 0.85);
      float heart = 0.46 * pow(sin(3.14159265 * pow(clamp((up - 0.09) / 0.56, 0.0, 1.0), 0.55)), 0.85);
      float core = 0.24 * pow(sin(3.14159265 * pow(clamp((up - 0.12) / 0.32, 0.0, 1.0), 0.6)), 0.85);
      // Not inside(): its edge would tear at the tip, where the width changes quickly.
      alpha = smoothstep(0.0, 0.05, wide - x);
      color = mix(color * vec3(0.55, 0.2, 0.15), color, smoothstep(0.05, 0.11, wide - x));
      color = mix(color, vec3(1.0, 0.62, 0.08), smoothstep(0.0, 0.05, heart - x));
      color = mix(color, vec3(1.0, 0.95, 0.6), smoothstep(0.0, 0.05, core - x));
      light = 0.12;
    } else if (kind > 13.5) {
      float blob = d - 0.62;
      float lit = length(vAt - vec2(-0.1, 0.16)) - 0.5;
      for (int i = 0; i < 7; i++) {
        float n = float(i);
        float luck = fract(sin(n * 12.9898 + param * 78.233) * 43758.5453);
        float turn = (n + luck * 0.6) * 0.8976 + param * 6.2831853 + uTime * 0.35;
        float ball = 0.27 + luck * 0.15 + 0.035 * sin(uTime * 3.2 + n * 2.3);
        vec2 at = vec2(cos(turn), sin(turn)) * (0.97 - ball);
        blob = min(blob, length(vAt - at) - ball);
        lit = min(lit, length(vAt - at - vec2(-0.05, 0.08)) - ball * 0.72);
      }
      float body = inside(blob + 0.04);
      alpha = inside(blob) * mix(1.0, 0.68, body);
      color = mix(color * 0.2, mix(color * 0.62, color, inside(lit)), body);
    } else if (kind > 12.5) {
      float round = inside(d - 0.97) * inside(0.86 - d);
      float full = step(fract(angle / 6.2831853 + 0.25), param);
      alpha = round * mix(0.25, 1.0, full);
      light = 0.3;
    } else if (kind > 11.5) {
      vec2 p = abs(vAt);
      float frame = max(p.x, p.y) - 0.96;
      float row = (vAt.y + 0.9) * 4.4 - uTime * 2.6;
      float seed = floor(row) + floor(param * 57.0);
      float words = fract(sin(seed * 12.9898) * 43758.5453);
      float indent = -0.78 + floor(fract(words * 7.0) * 3.0) * 0.2;
      float line = step(0.28, fract(row)) * step(fract(row), 0.72) * step(indent, vAt.x) * step(vAt.x, indent + 0.35 + words * 0.85) * step(p.x, 0.82) * step(p.y, 0.86);
      // A gap between two words.
      line *= step(0.05, abs(vAt.x - indent - 0.2 - words * 0.35));
      float edge = inside(frame) * inside(0.05 - frame - 0.1);
      alpha = inside(frame) * 0.5;
      color = mix(vec3(0.004, 0.05, 0.03), mix(color, vec3(1.0, 0.72, 0.12), step(0.78, words)), max(line, edge));
      alpha = max(alpha, max(line, edge) * inside(frame));
      light = 0.25;
    } else if (kind > 10.5) {
      vec2 p = abs(vAt);
      float zero = max(length(vAt / vec2(0.62, 0.92)) - 1.0, 0.5 - length(vAt / vec2(0.58, 0.9))) * 0.6;
      float one = min(max(p.x - 0.18, p.y - 0.9), min(max(p.x - 0.48, abs(vAt.y + 0.76) - 0.15), max(abs(vAt.x + 0.24) - 0.22, abs(vAt.y - 0.58 - vAt.x * 0.7) - 0.15)));
      float shape = param > 0.5 ? one : zero;
      alpha = inside(shape);
      color = mix(color, vec3(1.0), 0.35);
      light = 0.2;
    } else {
      float dash = step(0.42, fract(angle / 6.2831853 * 14.0 + uTime * 0.35));
      alpha = inside(d - 0.97) * inside(0.97 - param - d) * dash;
    }

    alpha *= vTint.a;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= gl_FragColor.a;
    gl_FragColor.a *= 1.0 - light;
  }`;

