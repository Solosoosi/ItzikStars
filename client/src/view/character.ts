// A living brawler: builds the model from its look and moves the bones.

import {
  Bone as SceneBone,
  type BufferGeometry,
  CanvasTexture,
  Group,
  MathUtils,
  Mesh,
  MeshToonMaterial,
  PlaneGeometry,
  Skeleton,
  SkinnedMesh,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { Ability, BrawlerDef } from '../../../shared/brawlers/types.ts';
import { angleDelta } from '../../../shared/math.ts';
import { buildBody } from './looks/body.ts';
import { buildHead } from './looks/head.ts';
import { buildItem, type Grip, gripOf } from './looks/items.ts';
import { type Body, Bone, HEAD } from './looks/parts.ts';
import { INK, outlineMaterial, skinMaterial } from './materials.ts';
import { Sculpture } from './sculpt.ts';

interface Model {
  geometry: BufferGeometry;
  /** Resting places of the bones. */
  origins: Vector3[];
  height: number;
}

const PARENTS = [-1, Bone.Hips, Bone.Chest, Bone.Chest, Bone.Chest, Bone.Hips, Bone.Hips];
const models = new Map<string, Model>();

/** Builds the model once. Everyone who plays this brawler shares it. */
function modelOf(def: BrawlerDef): Model {
  const known = models.get(def.id);
  if (known) return known;
  const { look } = def;
  const height = look.height ?? 1;
  const width = look.width ?? 1;
  const legs = 0.35 * height;
  const chest = 0.4 * height;
  const half = 0.215 * width;
  const arms = 0.31 * (0.5 + height / 2);
  const hips = legs + 0.03;
  const shoulder = hips + chest * 0.84;
  const origins = [
    new Vector3(0, hips, 0),
    new Vector3(0, hips, 0),
    new Vector3(0, hips + chest + 0.03, 0.01),
    new Vector3(-half - 0.045, shoulder, 0),
    new Vector3(half + 0.045, shoulder, 0),
    new Vector3(-half * 0.52, hips, 0),
    new Vector3(half * 0.52, hips, 0),
  ];
  const model = new Sculpture(origins);
  const body: Body = { look, model, half, chest, legs, arms, origins };
  buildBody(body);
  buildHead(body);
  buildItem(body);
  const built = { geometry: model.build(), origins, height: hips + chest + HEAD * 2 };
  models.set(def.id, built);
  return built;
}

/** Forget a model, so it is built again after its look changed. */
export const forgetModel = (id: string): void => {
  models.get(id)?.geometry.dispose();
  models.delete(id);
};

type Move = 'recoil' | 'punch' | 'throw' | 'raise';

const moveFor = (ability: Ability, grip: Grip): Move => {
  if (ability.kind === 'punch') return grip === 'fists' ? 'punch' : 'throw';
  if (ability.kind === 'throw') return 'throw';
  if (ability.kind === 'shoot') return grip === 'aim' ? 'recoil' : 'throw';
  return 'raise';
};

export interface Motion {
  /** Walking speed in tiles per second. */
  speed: number;
  /** Where to look, as an angle on the floor in radians (0 is +x, a quarter turn is +z). */
  heading: number;
  /** Height above the ground while jumping. */
  lift?: number;
  dizzy?: boolean;
  cheering?: boolean;
}

export class Character {
  readonly root = new Group();
  readonly def: BrawlerDef;
  /** Turns inside `root`, which can lean towards the camera. */
  private readonly spin = new Group();
  /** Top of the head, for name plates. */
  readonly height: number;
  private readonly bones: SceneBone[];
  private readonly rest: Vector3[];
  private readonly skin = skinMaterial();
  private readonly line = outlineMaterial(0.02);
  private readonly body = new Group();
  private readonly grip: Grip;
  private readonly labels: MeshToonMaterial[] = [];

  private time = Math.random() * 10;
  private stride = 0;
  private run = 0;
  private turn = 0;
  private move: Move = 'recoil';
  private moveAge = 9;
  private moveLength = 0.3;
  private squash = 0;

  constructor(def: BrawlerDef, options: { shadow?: boolean; outline?: number } = {}) {
    this.def = def;
    this.grip = gripOf(def.look.item?.style);
    const model = modelOf(def);
    this.height = model.height;

    this.bones = model.origins.map(() => new SceneBone());
    this.rest = model.origins.map((origin, i) => (PARENTS[i] < 0 ? origin.clone() : origin.clone().sub(model.origins[PARENTS[i]])));
    this.bones.forEach((bone, i) => {
      bone.position.copy(this.rest[i]);
      if (PARENTS[i] >= 0) this.bones[PARENTS[i]].add(bone);
    });

    const mesh = new SkinnedMesh(model.geometry, this.skin);
    const outline = new SkinnedMesh(model.geometry, this.line);
    this.line.thickness.value = options.outline ?? 0.02;
    mesh.castShadow = options.shadow ?? false;
    // The model never leaves its spot by much, so skip the expensive size checks.
    mesh.frustumCulled = outline.frustumCulled = false;
    this.body.add(this.bones[0], mesh, outline);
    this.body.updateMatrixWorld(true);
    const skeleton = new Skeleton(this.bones);
    mesh.bind(skeleton);
    outline.bind(skeleton);
    this.root.add(this.spin);
    this.spin.add(this.body);
    this.addLabel();
    this.update(0, { speed: 0, heading: Math.PI / 2 });
  }

  /** The number or word on the shirt. */
  private addLabel(): void {
    const { look } = this.def;
    const text = look.shirt.text;
    if (!text) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const pen = canvas.getContext('2d');
    if (!pen) return;
    pen.fillStyle = look.shirt.accent ?? '#ffffff';
    pen.font = `${text.length > 2 ? 54 : 92}px "Lilita One", "Rubik", sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(text, 64, 70, 120);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    const half = 0.215 * (look.width ?? 1);
    const chest = 0.4 * (look.height ?? 1);
    for (const side of [1, -1]) {
      const material = new MeshToonMaterial({ map, transparent: true, depthWrite: false });
      const label = new Mesh(new PlaneGeometry(half * 1.35, half * 1.35), material);
      label.position.set(0, chest * 0.5, side * (half * 0.66 + 0.012));
      if (side < 0) label.rotation.y = Math.PI;
      this.labels.push(material);
      this.bones[Bone.Chest].add(label);
    }
  }

  /** Plays the movement for an ability. */
  act(ability: Ability): void {
    this.move = moveFor(ability, this.grip);
    this.moveAge = 0;
    const seconds =
      ability.kind === 'shoot'
        ? (ability.bursts ?? 1) * (ability.burstDelay ?? 0.1)
        : ability.kind === 'punch'
          ? (ability.hits ?? 1) * (ability.hitDelay ?? 0.12)
          : 0;
    this.moveLength = Math.max(this.move === 'punch' ? 0.2 : 0.3, seconds);
  }

  hurt(): void {
    this.skin.flash.value = 0.75;
    this.squash = 1;
  }

  /** 1 is solid, lower is see-through. */
  set fade(value: number) {
    this.skin.fade.value = value;
    this.line.fade.value = value;
    for (const label of this.labels) label.opacity = value;
  }

  setTint(color: string | null, amount = 0.35): void {
    if (color) this.skin.tint.value.set(color);
    this.skin.tintAmount.value = color ? amount : 0;
  }

  /** Tips the character back, so the camera above sees more than a hat. */
  lean(radians: number): void {
    this.root.rotation.x = radians;
  }

  /** Turns at once instead of smoothly. */
  face(heading: number): void {
    this.turn = Math.PI / 2 - heading;
  }

  update(dt: number, motion: Motion): void {
    this.time += dt;
    this.moveAge += dt;
    this.skin.flash.value = Math.max(0, this.skin.flash.value - dt * 5);
    this.squash = Math.max(0, this.squash - dt * 6);

    const target = Math.PI / 2 - motion.heading;
    this.turn += angleDelta(this.turn, target) * (1 - Math.exp(-dt * 18));
    this.spin.rotation.y = this.turn;

    this.run = MathUtils.damp(this.run, motion.speed > 0.2 ? 1 : 0, 14, dt);
    this.stride += dt * (4 + motion.speed * 3.1);
    const { run, time, stride } = this;
    const swing = Math.sin(stride) * run;
    const breath = Math.sin(time * 2.4) * (1 - run);
    const lift = motion.lift ?? 0;

    const [hips, chest, head, armR, armL, legR, legL] = this.bones;
    hips.position.y = this.rest[0].y + Math.abs(Math.cos(stride)) * 0.055 * run + breath * 0.006;
    hips.rotation.set(0, swing * 0.12, Math.sin(stride) * 0.035 * run);
    chest.rotation.set(0.15 * run + breath * 0.015, -swing * 0.2, 0);
    // Look up a little: the camera is above.
    head.rotation.set(-0.17 - 0.08 * run + breath * 0.015, swing * 0.1, 0);
    legR.rotation.x = swing * 0.95;
    legL.rotation.x = -swing * 0.95;

    switch (this.grip) {
      case 'aim':
        armR.rotation.set(-1.42 + breath * 0.03 + Math.abs(swing) * 0.05, 0, 0.1);
        armL.rotation.set(-1.32 + breath * 0.03, 0, -0.78);
        break;
      case 'fists':
        armR.rotation.set(-0.95 * (1 - run * 0.4) - swing * 0.75 + breath * 0.05, 0, 0.26);
        armL.rotation.set(-0.95 * (1 - run * 0.4) + swing * 0.75 - breath * 0.05, 0, -0.26);
        break;
      case 'hold':
        armR.rotation.set(-1.02 + swing * 0.22 + breath * 0.04, 0, -0.06);
        armL.rotation.set(swing * 0.9 - 0.1 + breath * 0.04, 0, 0.18);
        break;
    }
    armR.position.copy(this.rest[Bone.ArmR]);
    armL.position.copy(this.rest[Bone.ArmL]);
    if (this.moveAge < this.moveLength + 0.12) this.playMove(armR, armL, chest);

    if (motion.cheering) {
      const hop = Math.abs(Math.sin(time * 6.5));
      hips.position.y += hop * 0.16;
      armR.rotation.set(-2.85 + Math.sin(time * 13) * 0.2, 0, -0.25);
      armL.rotation.set(-2.85 - Math.sin(time * 13) * 0.2, 0, 0.25);
      legR.rotation.x = -hop * 0.35;
      legL.rotation.x = hop * 0.35;
    }
    if (motion.dizzy) {
      head.rotation.z = Math.sin(time * 7) * 0.24;
      chest.rotation.z = Math.sin(time * 7 + 0.6) * 0.09;
    }
    if (lift > 0) {
      legR.rotation.x = -0.9;
      legL.rotation.x = -0.35;
      chest.rotation.x = 0.35;
    }
    this.body.position.y = lift;
    this.body.scale.set(1 + this.squash * 0.07, 1 - this.squash * 0.09, 1 + this.squash * 0.07);
  }

  private playMove(armR: SceneBone, armL: SceneBone, chest: SceneBone): void {
    const { moveAge: age, moveLength: length } = this;
    const fadeOut = MathUtils.clamp(1 - (age - length) / 0.12, 0, 1);
    switch (this.move) {
      case 'recoil': {
        // Shakes for as long as a burst lasts.
        const kick = length > 0.32 ? Math.abs(Math.sin(age * 32)) * 0.6 * fadeOut : Math.exp(-age * 11);
        armR.position.z -= kick * 0.09;
        armL.position.z -= kick * 0.09;
        armR.rotation.x -= kick * 0.3;
        armL.rotation.x -= kick * 0.3;
        chest.rotation.x -= kick * 0.12;
        return;
      }
      case 'punch': {
        const beat = age / 0.12;
        const reach = Math.sin((beat % 1) * Math.PI) * fadeOut;
        const right = Math.floor(beat) % 2 === 0;
        const [front, back] = right ? [armR, armL] : [armL, armR];
        front.rotation.set(-1.55, 0, (right ? 1 : -1) * 0.18);
        front.position.z += reach * 0.34;
        back.rotation.set(-1.75, 0, (right ? -1 : 1) * 0.42);
        chest.rotation.y = (right ? 1 : -1) * reach * 0.42;
        return;
      }
      case 'throw': {
        const t = MathUtils.clamp(age / 0.26, 0, 1);
        // Wind up, then swing through.
        const angle = t < 0.3 ? MathUtils.lerp(-1.4, -3.1, t / 0.3) : MathUtils.lerp(-3.1, -0.65, (t - 0.3) / 0.7);
        armR.rotation.x = MathUtils.lerp(armR.rotation.x, angle, fadeOut);
        chest.rotation.y = Math.sin(t * Math.PI) * 0.4 * fadeOut;
        chest.rotation.x += Math.sin(t * Math.PI) * 0.12 * fadeOut;
        return;
      }
      case 'raise':
        armR.rotation.set(MathUtils.lerp(armR.rotation.x, -2.75, fadeOut), 0, -0.3 * fadeOut);
        armL.rotation.set(MathUtils.lerp(armL.rotation.x, -2.75, fadeOut), 0, 0.3 * fadeOut);
        return;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.skin.dispose();
    this.line.dispose();
    for (const label of this.labels) {
      label.map?.dispose();
      label.dispose();
    }
  }
}

export { INK };
