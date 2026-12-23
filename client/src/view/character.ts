// A living brawler: builds the model from its look and moves the bones.

import {
  Bone as SceneBone,
  type BufferGeometry,
  CanvasTexture,
  Euler,
  Group,
  MathUtils,
  Matrix4,
  Mesh,
  type MeshToonMaterial,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Sphere,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { Ability, BrawlerDef, Stance } from '../../../shared/brawlers/types.ts';
import { angleDelta } from '../../../shared/math.ts';
import { buildBody, shirtPatch } from './looks/body.ts';
import { buildHead, HEAD_MIDDLE, LIDS, tailSpot } from './looks/head.ts';
import { buildItem, type Grip, gripOf, SECOND_HAND } from './looks/items.ts';
import { type Body, Bone, type Frame, HEAD, PARENTS, torsoForm, widthAt } from './looks/parts.ts';
import { drawPrint } from './looks/prints.ts';
import { decalMaterial, depthOnly, INK, outlineMaterial, skinMaterial } from './materials.ts';
import { Sculpture, withDetail } from './sculpt.ts';

interface Model {
  geometry: BufferGeometry;
  /** Resting places of the bones. */
  origins: Vector3[];
  height: number;
  /** Half the distance between the shoulders, and how far the chest comes out more than on a normal body. */
  half: number;
  deep: number;
  arm: number;
  legs: number;
  frame: Frame;
}

/** Heads are built big and then made a little smaller, so there is room for the body. */
const HEAD_SIZE = 0.92;

const models = new Map<string, Model>();

/** Builds the model once. Everyone who plays this brawler shares it. More `detail` is rounder, see `withDetail`. */
function modelOf(def: BrawlerDef, detail: number): Model {
  const key = `${def.id} ${detail}`;
  const known = models.get(key);
  if (known) return known;
  const built = withDetail(detail, (): Model => {
    const { look } = def;
    const height = look.height ?? 1;
    const width = look.width ?? 1;
    /** The leg joints sit a bit below the waist, hidden by the shirt. */
    const drop = 0.05;
    const shape = look.body ?? {};
    const legs = 0.44 * height * (shape.legs ?? 1) - drop;
    const chest = 0.35 * height * (shape.chest ?? 1);
    const half = 0.158 * width;
    const arm = 0.158 * (0.5 + height / 2) * (shape.reach ?? 1);
    const shoulders = half * widthAt(shape, 0.8);
    const hips = legs + drop + 0.022;
    const shoulder = hips + chest * 0.75;
    const wide = shoulders + 0.018 * (shape.arms ?? 1);
    const hip = half * 0.52;
    const neck: [number, number, number] = [0, hips + chest - 0.004 + (shape.spring ?? 0), 0.018];
    const spot = (x: number, y: number, z = 0) => new Vector3(x, y, z);
    const fromNeck = ([x, y, z]: [number, number, number]) => spot(neck[0] + x, neck[1] + y, neck[2] + z);
    const origins = [
      spot(0, hips),
      spot(0, hips),
      spot(...neck),
      spot(-wide, shoulder),
      spot(wide, shoulder),
      spot(-hip, hips - drop),
      spot(hip, hips - drop),
      spot(-wide, shoulder - arm),
      spot(wide, shoulder - arm),
      spot(-wide, shoulder - arm * 1.9 - 0.045),
      spot(wide, shoulder - arm * 1.9 - 0.045),
      spot(-hip, hips - drop - legs / 2),
      spot(hip, hips - drop - legs / 2),
      fromNeck(LIDS),
      fromNeck(tailSpot(look)),
      spot(0, hips + chest),
      spot(0, hips + chest + 0.03, 0.012),
      fromNeck([0, HEAD_MIDDLE, 0]),
    ];
    const model = new Sculpture(origins);
    const frame: Frame = { hips, half, chest, legs, arm, shoulder: [wide, shoulder], hip: [hip, hips - drop], shape };
    const body: Body = { ...frame, look, model, origins };
    buildBody(body);
    buildHead(body);
    buildItem(body);
    return { geometry: model.build(), origins, height: neck[1] + (HEAD_MIDDLE + HEAD) * (shape.head ?? 1) * HEAD_SIZE, half: shoulders, deep: torsoForm(frame).at(0, hips + chest * 0.66).z - 0.118, arm, legs, frame };
  });
  models.set(key, built);
  return built;
}

/** Forget a model, so it is built again after its look changed. */
export const forgetModel = (id: string): void => {
  for (const [key, model] of models) {
    if (!key.startsWith(`${id} `)) continue;
    model.geometry.dispose();
    models.delete(key);
  }
};

/** How far a drawing on the shirt is off the body. */
const patchOut = ({ style, baggy = 0 }: BrawlerDef['look']['shirt']): number => (style === 'hoodie' || style === 'sweater' ? 0.031 : 0.021) + baggy * 0.022;

type Move = 'recoil' | 'punch' | 'throw' | 'swing' | 'raise' | 'dash';

const moveFor = (ability: Ability, grip: Grip): Move => {
  if (ability.kind === 'dash') return ability.jump ? 'raise' : 'dash';
  if (ability.kind === 'punch') return grip === 'fists' ? 'punch' : 'swing';
  if (ability.kind === 'throw') return 'throw';
  if (ability.kind === 'shoot') return grip === 'aim' || grip === 'carry' ? 'recoil' : 'throw';
  return 'raise';
};

/** What makes a way of standing special. Angles in radians, lengths in tiles. */
interface Pose {
  /** Leaning forward, and how far the chin goes down against it. */
  lean?: number;
  chin?: number;
  /** How far the knees bend, and how far the feet are apart. */
  crouch?: number;
  spread?: number;
  /** Hands while standing: out from the shoulder, up (1 is the neck), forward, and how they turn. */
  hands?: [out: number, up: number, forward: number, pitch: number, yaw: number];
  /** The same while running. The arms swing around this. */
  running?: [out: number, up: number, forward: number, pitch: number, yaw: number];
  /** Rocking from side to side. */
  rock?: number;
}

const POSES: Record<Stance, Pose> = {
  // Relaxed, but ready: fists low, one foot in front.
  normal: { spread: 0.09, hands: [0.1, 0.02, 0.07, 1.2, 0.2], running: [0.09, 0.42, 0.06, 0.1, 0.2] },
  // A wrestler who shows how strong they are.
  flex: { lean: 0.1, chin: 0.06, crouch: 0.22, spread: 0.2, rock: 0.05, hands: [0.16, 0.2, 0.1, 0.6, 0.4], running: [0.12, 0.46, 0.14, -0.2, 0.35] },
  // Fists down, head forward, looking up from under the eyebrows.
  stomp: { lean: 0.19, chin: 0.2, spread: 0.12, hands: [0.13, -0.04, 0.05, 1.25, 0.1], running: [0.13, 0.3, 0.02, 1.0, 0.2] },
  // Loose everywhere.
  wobble: { lean: -0.05, chin: 0, spread: 0.06, rock: 0.09, hands: [0.13, 0.0, 0.06, 0.9, 0], running: [0.14, 0.42, 0.02, 0.7, 0.3] },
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
  sad?: boolean;
  /** 0 to 1 while being knocked out. */
  falling?: number;
}

/** A weight on a spring: hair, capes and the bounce of the whole body. */
class Spring {
  value = 0;
  private speed = 0;
  private readonly pull: number;
  private readonly drag: number;
  constructor(pull: number, drag: number) {
    this.pull = pull;
    this.drag = drag;
  }
  kick(speed: number): void {
    this.speed += speed;
  }
  update(goal: number, dt: number): number {
    // Small steps, so it stays calm on slow phones.
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      this.speed += ((goal - this.value) * this.pull - this.speed * this.drag) * step;
      this.value += this.speed * step;
    }
    return this.value;
  }
}

/** Where a hand is and which way it points, seen from the hips and turned like the chest. */
class HandGoal {
  readonly at = new Vector3();
  readonly turn = new Quaternion();
  private readonly nextAt = new Vector3();
  private readonly nextTurn = new Quaternion();
  private readonly angles = new Euler(0, 0, 0, 'YXZ');

  /** `pitch` up is minus, `yaw` turns to the character's left. All in radians. */
  aim(x: number, y: number, z: number, pitch: number, yaw = 0, roll = 0): void {
    this.nextAt.set(x, y, z);
    this.nextTurn.setFromEuler(this.angles.set(pitch, yaw, roll));
  }

  /** Mixes in another pose. */
  blend(share: number, x: number, y: number, z: number, pitch: number, yaw = 0, roll = 0): void {
    this.nextAt.lerp(blendAt.set(x, y, z), share);
    this.nextTurn.slerp(blendTurn.setFromEuler(this.angles.set(pitch, yaw, roll)), share);
  }

  /** How much the hand follows the lower arm instead of `turn`. */
  loose = 0;

  /** Turns the whole goal around the body, for when the chest is twisted. */
  around(yaw: number): void {
    blendTurn.setFromAxisAngle(UP, yaw);
    this.nextAt.applyQuaternion(blendTurn);
    this.nextTurn.premultiply(blendTurn);
  }

  settle(speed: number, dt: number): void {
    const share = dt === 0 ? 1 : 1 - Math.exp(-dt * speed);
    this.at.lerp(this.nextAt, share);
    this.turn.slerp(this.nextTurn, share);
  }
}

const UP = new Vector3(0, 1, 0);
const blendAt = new Vector3();
const blendTurn = new Quaternion();
const [dir, across, elbow, along, side, back] = Array.from({ length: 6 }, () => new Vector3());
const basis = new Matrix4();
const q = new Quaternion();

/** Bends an arm so that the hand gets to its goal. */
function reach(upper: SceneBone, fore: SceneBone, hand: SceneBone, goal: HandGoal, a: number, b: number, outward: number): void {
  const shoulder = upper.position;
  dir.copy(goal.at).sub(shoulder);
  const far = MathUtils.clamp(dir.length(), Math.abs(a - b) + 0.01, a + b - 0.002);
  dir.normalize();
  // Elbows point down, out and a little back.
  across.set(outward * 0.75, -1, -0.45);
  across.addScaledVector(dir, -across.dot(dir)).normalize();
  const angle = Math.acos(MathUtils.clamp((a * a + far * far - b * b) / (2 * a * far), -1, 1));
  elbow.copy(dir).multiplyScalar(Math.cos(angle)).addScaledVector(across, Math.sin(angle));
  along.copy(dir).multiplyScalar(far).addScaledVector(elbow, -a).normalize();
  const bendAngle = Math.acos(MathUtils.clamp(elbow.dot(along), -1, 1));
  // The upper arm hangs along -y, and the elbow bends it towards +z.
  back.copy(along).addScaledVector(elbow, -along.dot(elbow));
  if (back.lengthSq() < 1e-6) back.copy(across).negate();
  back.normalize();
  elbow.negate();
  side.crossVectors(elbow, back);
  upper.quaternion.setFromRotationMatrix(basis.makeBasis(side, elbow, back));
  fore.quaternion.setFromAxisAngle(AXIS_X, -bendAngle);
  // The hand turns on its own.
  hand.quaternion.copy(goal.turn);
  if (goal.loose > 0) {
    // A free hand goes on in the line of the arm, with the thumb in front.
    across.set(outward * -0.8, 0.45, 0.62).addScaledVector(along, -across.dot(along)).normalize();
    side.crossVectors(across, along).normalize();
    hand.quaternion.slerp(blendTurn.setFromRotationMatrix(basis.makeBasis(side, across, along)), goal.loose);
  }
  hand.quaternion.premultiply(q.copy(upper.quaternion).multiply(fore.quaternion).invert());
}
const AXIS_X = new Vector3(1, 0, 0);

const { sin, cos, max, abs, exp, PI } = Math;
/** From 0 to 1 and back to 0. */
const arch = (t: number): number => (t <= 0 || t >= 1 ? 0 : sin(t * PI));
/** Shoots a bit too far and comes back. */
const snap = (t: number): number => (t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2);

export class Character {
  readonly root = new Group();
  readonly def: BrawlerDef;
  /** Turns inside `root`, which can lean towards the camera. */
  private readonly spin = new Group();
  /** Top of the head, for name plates. */
  readonly height: number;
  private readonly model: Model;
  private readonly bones: SceneBone[];
  private readonly rest: Vector3[];
  private readonly skin = skinMaterial();
  private readonly line: ReturnType<typeof outlineMaterial>;
  private readonly depth = depthOnly();
  private readonly veil: SkinnedMesh;
  private readonly body = new Group();
  private readonly grip: Grip;
  private readonly labels: MeshToonMaterial[] = [];
  private readonly right = new HandGoal();
  private readonly left = new HandGoal();

  private time = Math.random() * 10;
  private stride = 0;
  private run = 0;
  private turn = 0;
  private joy = 0;
  private move: Move = 'recoil';
  private big = false;
  private moveAge = 9;
  private moveLength = 0.3;
  private nextBlink = 1 + Math.random() * 3;
  /** Seconds until a thrown head is back, and how big the head is right now. */
  private headless = 0;
  private headSize = 1;
  private readonly bounce = new Spring(420, 17);
  private readonly tail = new Spring(120, 9);
  private readonly tailSide = new Spring(120, 8);
  private readonly cape = new Spring(70, 9);
  /** A head on a spring: sideways, up and down, forward. */
  private readonly neck = [new Spring(90, 3.4), new Spring(210, 6), new Spring(90, 3.4)];
  private readonly pose: Pose;

  constructor(def: BrawlerDef, options: { shadow?: boolean; outline?: number; detail?: number } = {}) {
    this.def = def;
    this.grip = gripOf(def.look.item?.style);
    this.pose = POSES[def.look.stance ?? 'normal'];
    const model = modelOf(def, options.detail ?? 1);
    this.model = model;
    this.height = model.height;

    this.bones = model.origins.map(() => new SceneBone());
    this.rest = model.origins.map((origin, i) => (PARENTS[i] < 0 ? origin.clone() : origin.clone().sub(model.origins[PARENTS[i]])));
    this.bones.forEach((bone, i) => {
      bone.position.copy(this.rest[i]);
      if (PARENTS[i] >= 0) this.bones[PARENTS[i]].add(bone);
    });

    this.line = outlineMaterial(options.outline ?? 0.016, 0.55);
    const mesh = new SkinnedMesh(model.geometry, this.skin);
    const outline = new SkinnedMesh(model.geometry, this.line);
    this.veil = new SkinnedMesh(model.geometry, this.depth);
    this.veil.visible = false;
    mesh.castShadow = options.shadow ?? false;
    mesh.receiveShadow = (options.detail ?? 1) > 1;
    // Characters are drawn before smoke and other see-through things.
    this.veil.renderOrder = -3;
    mesh.renderOrder = outline.renderOrder = -2;
    this.body.add(this.bones[0], this.veil, mesh, outline);
    this.body.updateMatrixWorld(true);
    const skeleton = new Skeleton(this.bones);
    for (const part of [this.veil, mesh, outline]) {
      // Big enough for every movement. Measuring it would be slow, and without it the phone also
      // draws everybody who is not on the screen.
      part.boundingSphere = new Sphere(new Vector3(0, 0.7, 0), 1.7);
      part.bind(skeleton);
    }
    this.root.add(this.spin);
    this.spin.add(this.body);
    this.addLabel();
    this.update(0, { speed: 0, heading: PI / 2 });
  }

  /** The number or word on the shirt. */
  private addLabel(): void {
    const { text, print, accent } = this.def.look.shirt;
    if (!text && !print) return;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 224;
    const pen = canvas.getContext('2d');
    if (!pen) return;
    pen.fillStyle = pen.strokeStyle = accent ?? '#ffffff';
    if (text) {
      pen.font = `900 ${text.length > 3 ? 78 : text.length > 2 ? 104 : 176}px "Lilita One", "Rubik", sans-serif`;
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      pen.fillText(text, 128, 122, 230);
    } else if (print) drawPrint(pen, print);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    for (const behind of text ? [false, true] : [false]) {
      const material = decalMaterial(map);
      const label = new Mesh(shirtPatch(this.model.frame, behind, patchOut(this.def.look.shirt)), material);
      label.renderOrder = -1;
      this.labels.push(material);
      this.bones[Bone.Chest].add(label);
    }
  }

  /** Plays the movement for an ability. */
  act(ability: Ability): void {
    // Whoever throws their head has to wait until it is back.
    if ((ability.kind === 'shoot' || ability.kind === 'throw') && ability.look.shape === 'head') {
      this.headless = MathUtils.clamp(ability.range / (ability.speed ?? 9), 0.4, 1.1);
    }
    this.move = moveFor(ability, this.grip);
    this.big = ability === this.def.super;
    this.moveAge = 0;
    const seconds =
      ability.kind === 'shoot'
        ? (ability.bursts ?? 1) * (ability.burstDelay ?? 0.1)
        : ability.kind === 'punch'
          ? (ability.hits ?? 1) * (ability.hitDelay ?? 0.12)
          : ability.kind === 'dash'
            ? ability.range / ability.speed
            : 0;
    const shortest = { recoil: 0.24, punch: 0.24, throw: 0.36, swing: 0.32, raise: 0.42, dash: 0.2 }[this.move];
    this.moveLength = max(shortest, seconds);
    this.bounce.kick(this.big ? 5 : 2.2);
  }

  hurt(): void {
    this.skin.flash.value = 0.7;
    this.bounce.kick(4.5);
  }

  /** A bounce, for landing or popping up. */
  land(): void {
    this.bounce.kick(7);
  }

  /** 1 is solid, lower is see-through. */
  set fade(value: number) {
    this.skin.opacity = value;
    this.line.opacity = value;
    this.veil.visible = value < 0.99;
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
    this.turn = PI / 2 - heading;
  }

  update(dt: number, motion: Motion): void {
    this.time += dt;
    this.moveAge += dt;
    this.skin.flash.value = max(0, this.skin.flash.value - dt * 5);

    const turned = angleDelta(this.turn, PI / 2 - motion.heading) * (1 - exp(-dt * 18));
    this.turn += turned;
    this.spin.rotation.y = this.turn;

    this.run = MathUtils.damp(this.run, motion.speed > 0.2 ? 1 : 0, 13, dt);
    this.joy = MathUtils.damp(this.joy, motion.cheering ? 1 : 0, 9, dt);
    this.stride += dt * (4.4 + motion.speed * 3);
    const { run, time, stride, joy, bones, model, pose } = this;
    const { half: h, arm, deep } = model;
    const { chest: c, shape } = model.frame;
    const s = sin(stride) * run;
    const k = cos(stride) * run;
    const calm = 1 - run;
    const breath = sin(time * 2.3) * calm;
    const lift = motion.lift ?? 0;

    const [hips, chest, head, armR, armL, legR, legL, foreR, foreL, handR, handL, shinR, shinL, lids, tail, cape, coil, halo] = bones;
    const aiming = this.grip === 'aim';
    /** How far the upper body is turned sideways, left shoulder first. */
    let twist = aiming ? -0.52 : 0;

    // ------------------------------------------------------------- walking
    hips.position.copy(this.rest[Bone.Hips]);
    hips.position.y += abs(k) * 0.06 - run * 0.012 + breath * 0.004 - calm * 0.008;
    // Standing still, the hips turn a little with the shoulders.
    const stance = twist * 0.4 * calm;
    hips.rotation.set(run * 0.06, stance + s * 0.16, -k * 0.05);
    chest.rotation.set(0.16 * run + breath * 0.018 + 0.03, twist - stance - s * 0.2, k * 0.04);
    legR.rotation.set(-s * 0.98 - run * 0.12 + calm * (aiming ? 0.2 : 0.1), -0.3 * calm, -0.06 * calm);
    legL.rotation.set(s * 0.98 - run * 0.12 - calm * (aiming ? 0.24 : 0.22), 0.26 * calm, 0.06 * calm);
    shinR.rotation.x = run * 0.22 + max(0, k) * 1.35 + calm * 0.1;
    shinL.rotation.x = run * 0.22 + max(0, -k) * 1.35 + calm * 0.2;
    // Looks up a little, because the camera is above. The face stays forward.
    head.rotation.set(-0.15 - 0.12 * run + breath * 0.012, -twist * 0.92 + s * 0.05 + sin(time * 0.55) * 0.1 * calm, sin(time * 0.8) * 0.025 * calm);

    if (this.headless > 0) {
      this.headless -= dt;
      if (this.headless <= 0) this.bounce.kick(6);
    }
    this.headSize = MathUtils.damp(this.headSize, this.headless > 0 ? 0.001 : 1, this.headless > 0 ? 60 : 16, dt);
    head.scale.setScalar(this.headSize * (shape.head ?? 1) * HEAD_SIZE);
    handR.scale.setScalar((shape.hands ?? 1) * 0.92);
    handL.scale.setScalar((shape.hands ?? 1) * 0.92);

    // --------------------------------------------------- everybody's own way
    const { lean: forward = 0, chin = 0, crouch = 0, spread = 0, rock = 0 } = pose;
    chest.rotation.x += forward * (1 - run * 0.3);
    head.rotation.x += chin - forward * 0.75;
    if (crouch) {
      hips.position.y -= model.legs * (1 - cos(crouch));
      for (const [leg, shin] of [[legR, shinR], [legL, shinL]]) {
        leg.rotation.x -= crouch;
        shin.rotation.x += crouch * 2;
      }
    }
    legR.rotation.z -= spread;
    legL.rotation.z += spread;
    if (rock) {
      const beat = sin(time * 2.6) * calm + s * 0.9;
      hips.position.x += beat * rock * 0.35;
      chest.rotation.z += beat * rock;
      head.rotation.z -= beat * rock * 0.8;
    }
    if (this.def.look.stance === 'stomp') {
      // Taps a foot and shakes with anger.
      const tap = arch((time * 1.9) % 1.25) * calm;
      legR.rotation.x -= tap * 0.75;
      shinR.rotation.x += tap * 0.7;
      const shake = sin(time * 41) * 0.006 * (0.4 + calm);
      hips.position.x += shake;
      head.rotation.z += shake * 3;
    }

    // ---------------------------------------------------------------- arms
    const { right, left } = this;
    right.loose = this.grip === 'fists' ? 0.85 : 0;
    left.loose = this.grip === 'fists' ? 0.85 : this.grip === 'hold' ? 0.7 : 0;
    switch (this.grip) {
      case 'aim':
      case 'carry': {
        const [ox, oy, oz] = SECOND_HAND[this.def.look.item?.style ?? 'blaster'] ?? [0.05, 0, 0.14];
        const x = aiming ? -0.085 : -ox / 2 - 0.01;
        const y = c * (aiming ? 0.62 : 0.48) + breath * 0.008 + abs(k) * 0.012;
        const z = (aiming ? 0.17 : 0.27) + h * 0.2;
        right.aim(x, y, z, -0.03 + breath * 0.02 + abs(s) * 0.05, s * 0.05);
        left.aim(x + ox, y + oy, z + oz, aiming ? 0.1 : 0, aiming ? -0.3 : 0, aiming ? 0.5 : 0);
        break;
      }
      case 'fists':
        if (pose.hands && pose.running) {
          const [out, up, front, pitch, yaw] = pose.hands.map((v, i) => MathUtils.lerp(v, (pose.running as number[])[i], run));
          const z = front + deep;
          right.aim(-h - out, c * up + breath * 0.012, z - s * 0.17, pitch + s * 0.35, yaw);
          left.aim(h + out, c * up - breath * 0.012, z + s * 0.17, pitch - s * 0.35, -yaw);
        }
        break;
      case 'hold':
        right.aim(-h - 0.075, c * 0.46 + breath * 0.01 + abs(k) * 0.012, 0.2 - s * 0.09, -0.12 + s * 0.12, 0.12);
        left.aim(h + 0.1, c * (0.03 + run * 0.36) + breath * 0.008, 0.045 + s * 0.23 + run * 0.03, 1.25 - run * 1.0, 0, 0);
        break;
    }
    if (shape.spring) this.dangle(turned, dt, s, k, motion);

    const acting = this.moveAge < this.moveLength + 0.14;
    if (acting) twist += this.playMove(chest, hips);
    if (lift > 0) {
      legR.rotation.set(-1.15, 0, -0.12);
      legL.rotation.set(-0.5, 0, 0.12);
      shinR.rotation.x = 1.5;
      shinL.rotation.x = 1.1;
      chest.rotation.x = 0.4;
    }
    if (joy > 0.01) this.celebrate(chest, head, hips);
    if (motion.sad) {
      head.rotation.set(0.4 + sin(time * 1.6) * 0.03, sin(time * 1.6) * 0.22, 0);
      chest.rotation.set(0.2, 0, 0);
      twist = 0;
      right.aim(-h - 0.07, c * 0.02, 0.1, 1.45);
      left.aim(h + 0.07, c * 0.02, 0.1, 1.45);
    }
    if (motion.dizzy) {
      head.rotation.z = sin(time * 7) * 0.26;
      head.rotation.x = cos(time * 7) * 0.12;
      chest.rotation.z = sin(time * 7 + 0.6) * 0.11;
      right.aim(-h - 0.12, c * 0.3 + sin(time * 7) * 0.05, 0.1, 1.1);
      left.aim(h + 0.12, c * 0.3 - sin(time * 7) * 0.05, 0.1, 1.1);
    }
    // Weapons keep pointing forward while the shoulders are turned.
    if (twist && joy < 0.5) {
      right.around(-twist);
      left.around(-twist);
    }
    const speed = acting ? 42 : joy > 0.1 ? 20 : 24;
    right.settle(speed, dt);
    left.settle(speed, dt);
    const reachB = arm * 0.9 + 0.045;
    reach(armR, foreR, handR, right, arm, reachB, -1);
    reach(armL, foreL, handL, left, arm, reachB, 1);

    // ----------------------------------------------------- eyes, hair, cape
    this.nextBlink -= dt;
    if (this.nextBlink < -0.13) this.nextBlink = Math.random() < 0.18 ? 0.09 : 1.6 + Math.random() * 3.6;
    const shut = motion.falling ? 1 : this.nextBlink < 0 ? arch(-this.nextBlink / 0.13) : 0;
    lids.scale.set(1, max(0.04, shut), shut > 0.05 ? 1 : 0.6);

    const rate = dt > 0 ? MathUtils.clamp(turned / dt, -9, 9) : 0;
    tail.rotation.set(this.tail.update(run * 0.5 + breath * 0.03 + abs(k) * 0.16 + lift * 0.3, dt), 0, this.tailSide.update(-rate * 0.09 + s * 0.16, dt));
    cape.rotation.set(MathUtils.clamp(this.cape.update(0.1 + run * 0.72 + sin(time * 6) * 0.05 * run + sin(time * 1.4) * 0.025 + abs(rate) * 0.03 + lift * 0.4, dt), -0.05, 1.3), 0, s * 0.06);

    // Steam comes in puffs, stars go round.
    if (this.def.look.extras?.includes('steam')) {
      const puff = (time * 1.15) % 1;
      halo.scale.set(0.86 + puff * 0.34, 0.6 + puff * 0.6, 0.6 + puff * 0.5);
      halo.position.y = this.rest[Bone.Halo].y - 0.01 + puff * 0.03;
      halo.scale.multiplyScalar(puff > 0.86 ? max(0.001, (1 - puff) / 0.14) : 1);
    } else halo.rotation.set(0.12, time * 1.7, 0);
    if (!shape.spring) coil.scale.setScalar(1);

    // ------------------------------------------------------ the whole body
    const squash = MathUtils.clamp(this.bounce.update(0, dt), -0.35, 0.35);
    const gone = motion.falling ?? 0;
    this.body.position.set(0, lift + arch(gone) * 0.75, 0);
    this.body.rotation.set(-gone * 1.5, gone * 7, 0);
    const size = 1 - gone ** 3;
    this.body.scale.set((1 + squash * 0.45) * size, (1 - squash * 0.6) * size, (1 + squash * 0.45) * size);
  }

  /** A head on a spring comes a bit later than the body, and swings on. */
  private dangle(turned: number, dt: number, s: number, k: number, motion: Motion): void {
    const { bones, time, run, neck } = this;
    const long = this.model.frame.shape.spring ?? 0;
    const head = bones[Bone.Head];
    const coil = bones[Bone.Spring];
    const sideways = MathUtils.clamp(neck[0].update(sin(time * 1.9) * 0.05 - s * 0.07 - MathUtils.clamp(turned * 3, -0.4, 0.4), dt), -0.24, 0.24);
    const upwards = MathUtils.clamp(neck[1].update(abs(k) * 0.05 + sin(time * 3.1) * 0.018 + (motion.lift ?? 0) * 0.1 - this.bounce.value * 0.5, dt), -long * 0.45, long * 0.6);
    const forwards = MathUtils.clamp(neck[2].update(-run * 0.12 + cos(time * 1.4) * 0.025, dt), -0.24, 0.24);
    const rest = this.rest[Bone.Head];
    head.position.set(rest.x + sideways, rest.y + upwards, rest.z + forwards);
    head.rotation.z += -sideways * 2.1;
    head.rotation.x += forwards * 1.6;
    // The spring goes from the collar to the chin. Without a head it stands up straight.
    const from = this.rest[Bone.Spring];
    dir.copy(head.position).sub(from);
    if (this.headless > 0) dir.set(sin(time * 23) * 0.06, long * 0.8, cos(time * 19) * 0.06);
    coil.quaternion.setFromUnitVectors(UP, along.copy(dir).normalize());
    coil.scale.set(1, dir.length(), 1);
  }

  /** Attack poses. Returns how much further the upper body turns. */
  private playMove(chest: SceneBone, hips: SceneBone): number {
    const { moveAge: age, moveLength: length, right, left, big } = this;
    const { half: h, deep } = this.model;
    const { chest: c } = this.model.frame;
    const out = MathUtils.clamp(1 - (age - length) / 0.14, 0, 1);
    const power = big ? 1.4 : 1;
    switch (this.move) {
      case 'recoil': {
        // Shakes for as long as a burst lasts.
        const kick = (length > 0.32 ? 0.35 + abs(sin(age * 30)) * 0.65 : exp(-age * 10)) * out * power;
        const x = this.grip === 'aim' ? -0.085 : -0.1;
        const up = this.grip === 'aim' ? 0.64 : 0.52;
        right.aim(x, c * up + kick * 0.035, 0.2 + h * 0.2 - kick * 0.13, -kick * 0.42);
        const [ox, oy, oz] = SECOND_HAND[this.def.look.item?.style ?? 'blaster'] ?? [0.05, 0, 0.14];
        left.aim(x + ox, c * up + oy + kick * 0.06, 0.2 + h * 0.2 + oz - kick * 0.13, 0.1 - kick * 0.42, -0.3, 0.5);
        chest.rotation.x -= kick * 0.2;
        hips.position.z -= kick * 0.05;
        return 0;
      }
      case 'punch': {
        const beat = age / 0.12;
        const jab = snap(MathUtils.clamp((beat % 1) * 2.2, 0, 1)) * (1 - ease((beat % 1) - 0.45, 0.55)) * out;
        const first = Math.floor(beat) % 2 === 0;
        const [hit, guard] = first ? [right, left] : [left, right];
        const sign = first ? -1 : 1;
        hit.aim(sign * (0.12 - jab * 0.09), c * 0.78, 0.22 + deep + jab * 0.3 * power, -0.1, sign * -0.1);
        guard.aim(-sign * (0.13 + deep), c * 0.86, 0.17 + deep, -0.8, sign * 0.4);
        chest.rotation.x += jab * 0.14;
        hips.position.z += jab * 0.07;
        const twist = -sign * jab * 0.55;
        chest.rotation.y += twist;
        return 0;
      }
      case 'throw': {
        // Wind up, then let go.
        const t = MathUtils.clamp(age / (0.3 * (big ? 1.15 : 1)), 0, 1);
        const wind = ease(t, 0.3) * (1 - ease(t - 0.3, 0.22));
        const follow = ease(t - 0.3, 0.25);
        right.blend(out, -h - 0.05 + follow * 0.16, c * (0.5 + wind * 0.95 + follow * 0.28), 0.1 - wind * 0.24 + follow * 0.32, -0.2 - wind * 1.5 + follow * 0.75, 0.1);
        left.blend(out * 0.8, h + 0.08, c * (0.62 + wind * 0.2), 0.2 + wind * 0.12 - follow * 0.2, -0.2);
        const twist = (wind * -0.55 + follow * 0.4 * (1 - ease(t - 0.7, 0.3))) * out * power;
        chest.rotation.y += twist;
        chest.rotation.x += (follow * 0.24 - wind * 0.16) * out * power;
        hips.position.z += (follow - wind) * 0.05 * out;
        return 0;
      }
      case 'swing': {
        const t = MathUtils.clamp(age / 0.3, 0, 1);
        const wind = ease(t, 0.25) * (1 - ease(t - 0.25, 0.1));
        const through = ease(t - 0.25, 0.4);
        const a = 1.9 - through * 3.4;
        right.blend(out, -sin(a) * 0.3, c * (0.72 + wind * 0.2), cos(a) * 0.3 + 0.03, 0.55 - wind * 0.5, -a * 0.95);
        left.blend(out * 0.8, h + 0.1, c * 0.6, 0.12, -0.3);
        const twist = (-wind * 0.7 + through * 0.75) * out * power;
        chest.rotation.y += twist;
        chest.rotation.x += through * 0.16 * out;
        return 0;
      }
      case 'raise': {
        const t = MathUtils.clamp(age / 0.2, 0, 1);
        const up = snap(t) * out;
        right.blend(out, -h - 0.02, c * (0.6 + up * 0.92), 0.12, -1.3, 0, 0.2);
        left.blend(out, h + 0.02, c * (0.6 + up * 0.92), 0.12, -1.3, 0, -0.2);
        chest.rotation.x -= up * 0.2;
        hips.position.y += arch(age / length) * 0.12 * power;
        return 0;
      }
      case 'dash':
        right.blend(out, -h - 0.16, c * 0.62, -0.2, 2.6, 0.3);
        left.blend(out, h + 0.16, c * 0.62, -0.2, 2.6, -0.3);
        chest.rotation.x += 0.5 * out;
        return 0;
    }
  }

  /** The victory dance: hops, arm pumps and a spin now and then. */
  private celebrate(chest: SceneBone, head: SceneBone, hips: SceneBone): void {
    const { joy, time, right, left, bones } = this;
    const { half: h } = this.model;
    const { chest: c } = this.model.frame;
    const beat = time * 7.4;
    const hop = abs(sin(beat / 2)) * joy;
    const sway = sin(beat / 2) * joy;
    const pumpR = 0.5 + 0.5 * sin(beat);
    const pumpL = 0.5 - 0.5 * sin(beat);
    right.blend(joy, -h - 0.06, c * (1.1 + pumpR * 0.42), 0.12, -1.35, 0.1, 0.15);
    left.blend(joy, h + 0.06, c * (1.1 + pumpL * 0.42), 0.12, -1.35, -0.1, -0.15);
    hips.position.y += hop * 0.15;
    hips.rotation.z += sway * 0.1;
    chest.rotation.y *= 1 - joy;
    chest.rotation.z -= sway * 0.16;
    head.rotation.y *= 1 - joy;
    head.rotation.z += sway * 0.14;
    head.rotation.x -= hop * 0.12;
    const tuck = hop * 0.75;
    bones[Bone.LegR].rotation.x = -tuck * (0.5 + 0.5 * sway) - 0.05;
    bones[Bone.LegL].rotation.x = -tuck * (0.5 - 0.5 * sway) - 0.05;
    bones[Bone.ShinR].rotation.x = tuck * 1.5 + 0.1;
    bones[Bone.ShinL].rotation.x = tuck * 1.5 + 0.1;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.skin.dispose();
    this.line.dispose();
    this.depth.dispose();
    for (const bone of this.bones) for (const child of bone.children) if (child instanceof Mesh) child.geometry.dispose();
    for (const label of this.labels) {
      label.map?.dispose();
      label.dispose();
    }
  }
}

/** Eases from 0 to 1 while `t` goes from 0 to `length`. */
function ease(t: number, length: number): number {
  const v = MathUtils.clamp(t / length, 0, 1);
  return v * v * (3 - 2 * v);
}

export { INK };
