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
import type { Ability, BrawlerDef } from '../../../shared/brawlers/types.ts';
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
    const neck: [number, number, number] = [0, hips + chest - 0.004, 0.018];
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
      spot(0, hips),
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

/** Forget a model, so it is built again after its look changed. With a `detail` only that one, not the rounder or simpler ones. */
export const forgetModel = (id: string, detail?: number): void => {
  for (const [key, model] of models) {
    if (detail === undefined ? !key.startsWith(`${id} `) : key !== `${id} ${detail}`) continue;
    model.geometry.dispose();
    models.delete(key);
  }
};

/** How far a drawing on the shirt is off the body. */
const patchOut = ({ style, baggy = 0 }: BrawlerDef['look']['shirt']): number => (style === 'hoodie' || style === 'sweater' ? 0.031 : 0.021) + baggy * 0.022;

type Move = 'recoil' | 'punch' | 'throw' | 'swing' | 'raise' | 'dash' | 'kick' | 'flex' | 'drink' | 'type' | 'embrace' | 'toot' | 'sneeze' | 'flail' | 'rage' | 'flip' | 'drill' | 'yell' | 'slap' | 'pelt' | 'boot' | 'rummage' | 'heave' | 'spin' | 'grab' | 'pushups' | 'duck' | 'bless' | 'stomp' | 'slide' | 'hang' | 'strum' | 'shake';

const moveFor = (ability: Ability, grip: Grip): Move => {
  if (ability.kind === 'dash') return ability.flip ? 'flip' : ability.drill ? 'drill' : ability.holds ? 'hang' : ability.slides ? 'slide' : ability.jump ? 'raise' : ability.kick ? 'kick' : ability.hugs ? 'embrace' : 'dash';
  if (ability.kind === 'punch' && ability.holds) return 'swing';
  if (ability.kind === 'punch' && ability.style) return ({ confetti: 'raise', lightning: 'raise', glow: 'bless', grab: 'grab', spin: 'spin', stomp: 'stomp' } as const)[ability.style];
  if (ability.kind === 'summon' && ability.ducks) return 'duck';
  if (ability.kind === 'buff' && ability.pushups) return 'pushups';
  if (ability.kind === 'buff' && ability.reloads) return 'flex';
  if (ability.kind === 'punch') return ability.yell ? 'yell' : ability.wild ? 'flail' : grip === 'fists' ? 'punch' : 'swing';
  if (ability.kind === 'throw') return 'throw';
  // Without a gun, lasers come out of the muscles.
  if (ability.kind === 'shoot' && ability.from) return ability.from === 'nose' ? 'sneeze' : 'toot';
  if (ability.kind === 'shoot' && ability.holds?.shape === 'guitar') return 'strum';
  if (ability.kind === 'shoot' && ability.holds?.shape === 'rootbeer') return 'shake';
  if (ability.kind === 'shoot' && ability.holds?.shape === 'paddle') return 'swing';
  if (ability.kind === 'shoot' && ability.look.shape === 'wave') return grip === 'aim' ? 'recoil' : 'yell';
  if (ability.kind === 'shoot' && ability.look.shape === 'hand') return 'slap';
  if (ability.kind === 'shoot' && (ability.look.shape === 'snowball' || ability.look.shape === 'stone')) return 'pelt';
  if (ability.kind === 'shoot' && ability.look.shape === 'football') return 'boot';
  if (ability.kind === 'shoot' && ability.look.shape === 'nail') return 'swing';
  if (ability.kind === 'shoot' && ability.look.shape === 'flame') return 'raise';
  if (ability.kind === 'shoot' && ability.look.shape === 'cart') return 'heave';
  if (ability.kind === 'shoot') return grip === 'aim' || grip === 'carry' ? 'recoil' : ability.look.shape === 'laser' ? 'flex' : 'throw';
  if (ability.kind === 'buff' && ability.hides) return ability.says ? 'raise' : 'toot';
  if (ability.kind === 'buff') return ability.drinks ? 'drink' : ability.hack ? 'type' : ability.rage ? 'rage' : ability.dance ? 'raise' : ability.speed && !ability.radius ? 'flex' : 'raise';
  return 'raise';
};

/** Seconds to drink a whole bottle. */
export const DRINKING = 0.8;

/** Breaths until a balloon is as big as it gets. */
export const PUFFS = 3;

/** The middle of the body, for somersaults. */
const BELLY = 0.62;

/** How far somebody on a snowboard is turned away from where it goes. */
const SIDEWAYS = 1.25;

/** How high the feet are on a scooter. */
const DECK = 0.13;

export interface Motion {
  /** Walking speed in tiles per second. */
  speed: number;
  /** Where to look, as an angle on the floor in radians (0 is +x, a quarter turn is +z). */
  heading: number;
  /** Height above the ground while jumping. */
  lift?: number;
  /** Sits, with the back to where they were looking. */
  seated?: boolean;
  /** Stands on a scooter. */
  riding?: boolean;
  /** Stands on a snowboard. */
  boarding?: boolean;
  /** Stands on the deck of a ship. */
  driving?: boolean;
  /** Sits on a tractor, with both hands on the steering wheel. */
  farming?: boolean;
  /** Dances like nobody is watching. */
  dancing?: boolean;
  /** Holds somebody tight. */
  hugging?: boolean;
  /** 0 to 1 during a somersault in the air. When left out, the movement does it by itself. */
  flip?: number;
  dizzy?: boolean;
  cheering?: boolean;
  sad?: boolean;
  /** 0 to 1 while being knocked out. */
  falling?: number;
}

/** A weight on a spring: hair, capes and the bounce of the whole body. */
export class Spring {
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

const { sin, cos, max, min, abs, exp, PI } = Math;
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
  /** How many things fly in one attack, one after the other. */
  private flings = 1;
  /** Throws once with the left hand, because the right one holds something. */
  private lefty = false;
  private nextBlink = 1 + Math.random() * 3;
  /** Seconds until a thrown head is back, and how big the head is right now. */
  private headless = 0;
  /** Seconds until the next cart stands in front of somebody who threw theirs. */
  private cartless = 0;
  private cartSize = 1;
  private headSize = 1;
  /** From 0 to 1 while lying in the air, feet first. */
  private flat = 0;
  /** 0 on foot, 1 on a scooter. */
  private ride = 0;
  private farm = 0;
  /** 1 while sliding along the ground. */
  private slid = 0;
  /** 0 on foot, 1 on a snowboard, and how far it leans into the turn. */
  private board = 0;
  private carve = 0;
  /** 1 while the hands do their own thing. */
  private pose = 0;
  /** 0 while walking, 1 while dancing, and for how many seconds. */
  private groove = 0;
  private grooved = 0;
  /** 0 for free arms, 1 with somebody in them. */
  private embrace = 0;
  /** Seconds for one punch. */
  private jab = 0.12;
  /** Seconds of shaking before the throw, or of blowing something up. */
  private shaking = 0;
  private inflating = false;
  /** From 0 to 1 while sitting down. */
  private seat = 0;
  /** 0 on foot, 1 on a ship. */
  private drive = 0;
  /** How far the whole body is turned around its middle: backwards or forwards, and around itself. */
  private tumble = 0;
  private twirl = 0;
  /** From 0 to 1 while showing the back. */
  private behind = 0;
  private readonly bounce = new Spring(420, 17);
  private readonly tail = new Spring(120, 9);
  private readonly tailSide = new Spring(120, 8);
  private readonly cape = new Spring(70, 9);

  constructor(def: BrawlerDef, options: { shadow?: boolean; outline?: number; detail?: number; plain?: boolean } = {}) {
    this.def = def;
    this.grip = gripOf(def.look.item?.style);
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
    if (!options.plain) this.addLabel();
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
    if (ability.kind === 'shoot' && ability.stream && !this.big && this.moveAge < this.moveLength) {
      // Still at it: go on instead of starting over.
      this.moveLength = this.moveAge + 0.3;
      return;
    }
    // Whoever throws their head has to wait until it is back.
    if ((ability.kind === 'shoot' || ability.kind === 'throw') && ability.look.shape === 'head') {
      this.headless = MathUtils.clamp(ability.range / (ability.speed ?? 9), 0.4, 1.1);
    }
    if (ability.kind === 'shoot' && ability.look.shape === 'cart') this.cartless = 0.42;
    // A bat for table tennis is good for fanning smoke, too.
    const item = this.def.look.item?.style;
    const shape = ability.kind === 'shoot' ? ability.look.shape : null;
    this.move = shape === 'cloud' && item === 'paddle' ? 'swing' : shape === 'wave' && item === 'megaphone' ? 'yell' : shape && this.def.look.extras?.includes('pouch') ? 'rummage' : moveFor(ability, this.grip);
    this.big = ability === this.def.super || !!this.def.otherSupers?.includes(ability);
    this.moveAge = 0;
    const seconds =
      ability.kind === 'shoot'
        ? (ability.bursts ?? 1) * (ability.burstDelay ?? 0.1)
        : ability.kind === 'punch'
          ? (ability.hits ?? 1) * (ability.hitDelay ?? 0.12)
          : ability.kind === 'dash'
            ? ability.range / ability.speed
            : ability.kind === 'buff'
              ? (ability.hack?.typing ?? (ability.pushups ? (ability.cooldown ?? 0) : 0))
              : ability.kind === 'summon'
                ? (ability.ducks ?? 0)
                : 0;
    const shortest = { recoil: 0.24, punch: 0.24, throw: 0.36, swing: 0.32, raise: 0.42, dash: 0.2, kick: 0.36, flex: 0.4, drink: DRINKING, type: 0.4, embrace: 0.6, toot: 0.42, sneeze: 0.4, flail: 0.5, rage: 0.75, flip: 0.5, drill: 0.35, yell: 0.5, slap: 0.42, pelt: 0.3, boot: 0.36, rummage: 0.42, heave: 0.4, spin: 0.5, grab: 0.5, pushups: 0.6, duck: 0.4, bless: 0.8, stomp: 0.5, slide: 0.3, hang: 0.4, strum: 0.5, shake: 0.45 }[this.move];
    this.shaking = ability.kind === 'throw' ? (ability.shake ?? 0) : 0;
    this.inflating = ability.kind === 'throw' && !!ability.inflates;
    this.moveLength = max(shortest, seconds) + this.shaking;
    // A single punch is a big one. Snowballs come as fast as they fly.
    this.flings = ability.kind === 'shoot' ? (ability.bursts ?? 1) : 1;
    this.lefty = shape === 'stone';
    this.jab = ability.kind === 'shoot' ? (ability.burstDelay ?? (this.flings > 1 ? 0.13 : 0.26)) : ability.kind === 'punch' && !ability.hits ? 0.24 : 0.12;
    this.bounce.kick(this.big ? 5 : 2.2);
  }

  /** The place between the two hands. */
  hands(): Vector3 {
    const [a, b] = [Bone.HandR, Bone.HandL].map((bone) => this.bones[bone].getWorldPosition(new Vector3()));
    return a.add(b).multiplyScalar(0.5);
  }

  /** `hard`: 0 is a scratch, 1 is a lot. */
  hurt(hard = 0.5): void {
    this.skin.flash.value = 0.6 + hard * 0.35;
    this.bounce.kick(3 + hard * 4);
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
    const { run, time, stride, joy, bones, model } = this;
    const { half: h, arm, deep } = model;
    const { chest: c, shape } = model.frame;
    const s = sin(stride) * run;
    const k = cos(stride) * run;
    const calm = 1 - run;
    const breath = sin(time * 2.3) * calm;
    const lift = motion.lift ?? 0;

    const [hips, chest, head, armR, armL, legR, legL, foreR, foreL, handR, handL, shinR, shinL, lids, tail, cape] = bones;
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

    // The feet are a little apart.
    legR.rotation.z -= 0.09;
    legL.rotation.z += 0.09;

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
      case 'fists': {
        // Relaxed, but ready: fists low while standing, and higher while running.
        const mix = (standing: number, running: number) => MathUtils.lerp(standing, running, run);
        const [out, up, z] = [mix(0.1, 0.09), mix(0.02, 0.42), mix(0.07, 0.06) + deep];
        right.aim(-h - out, c * up + breath * 0.012, z - s * 0.17, mix(1.2, 0.1) + s * 0.35, 0.2);
        left.aim(h + out, c * up - breath * 0.012, z + s * 0.17, mix(1.2, 0.1) - s * 0.35, -0.2);
        break;
      }
      case 'hold':
        right.aim(-h - 0.075, c * 0.46 + breath * 0.01 + abs(k) * 0.012, 0.2 - s * 0.09, -0.12 + s * 0.12, 0.12);
        left.aim(h + 0.1, c * (0.03 + run * 0.36) + breath * 0.008, 0.045 + s * 0.23 + run * 0.03, 1.25 - run * 1.0, 0, 0);
        break;
    }

    const acting = this.moveAge < this.moveLength + 0.14;
    this.pose = MathUtils.damp(this.pose, this.def.look.pose && !acting && motion.speed <= 0.2 && !motion.cheering && !motion.sad ? 1 : 0, 9, dt);
    if (this.pose > 0.01 && this.def.look.pose === 'rock') {
      // The sign next to the face, and the head leans over to it.
      left.loose *= 1 - this.pose;
      left.blend(this.pose, h + 0.21, c * 1.14 + breath * 0.012, 0.17 + deep, -1.5, 1.3, -0.16);
      head.rotation.z += 0.05 * this.pose;
    } else if (this.pose > 0.01) {
      // Hand on the chin, the other arm across, and a look from above.
      right.blend(this.pose, -0.01, c * 1.1, 0.25 + deep, -1.25, 0.2, 0.75);
      left.blend(this.pose, -h * 0.15, c * 0.34, 0.2 + deep, 0.15, -1.35);
      head.rotation.z += 0.07 * this.pose;
      head.rotation.y += 0.12 * this.pose;
    }
    this.flat = 0;
    this.slid = 0;
    this.behind = this.tumble = this.twirl = 0;
    if (acting) twist += this.playMove(chest, hips);
    if (motion.flip) this.tumble = -2 * PI * motion.flip;
    // Without a real jump the somersault brings its own height.
    const hopping = acting && this.move === 'flip' && motion.flip === undefined ? MathUtils.clamp(this.moveAge / this.moveLength, 0, 1) : 0;
    if (hopping) this.tumble = -2 * PI * MathUtils.smoothstep(hopping, 0, 1);
    const air = lift + arch(hopping) * 0.9;
    if (air > 0.01 && this.move !== 'drill') {
      legR.rotation.set(-1.15, 0, -0.12);
      legL.rotation.set(-0.5, 0, 0.12);
      shinR.rotation.x = 1.5;
      shinL.rotation.x = 1.1;
      chest.rotation.x = 0.4;
    }
    this.seat = MathUtils.damp(this.seat, motion.seated ? 1 : 0, 14, dt);
    const { seat } = this;
    if (seat > 0.01) {
      // Legs out in front, hands on the knees, and very pleased about it.
      for (const [leg, shin, side] of [[legR, shinR, -1], [legL, shinL, 1]] as const) {
        leg.rotation.set(MathUtils.lerp(leg.rotation.x, -1.5, seat), 0, side * 0.24 * seat);
        shin.rotation.x = MathUtils.lerp(shin.rotation.x, 0.25, seat);
      }
      hips.rotation.set(0, 0, 0);
      chest.rotation.set(-0.12 * seat, 0, 0);
      head.rotation.set(-0.1, sin(time * 5) * 0.14 * seat, 0);
      right.blend(seat, -h - 0.1, c * 0.2, 0.27, 0.35, 0.2);
      left.blend(seat, h + 0.1, c * 0.2, 0.27, 0.35, -0.2);
      twist *= 1 - seat;
    }
    this.drive = MathUtils.damp(this.drive, motion.driving ? 1 : 0, 26, dt);
    const { drive } = this;
    // Hands and whatever is in them stay inside, and the legs are folded.
    for (const part of [handR, handL]) part.scale.multiplyScalar(max(0.001, 1 - drive));
    this.cartless -= dt;
    this.cartSize = MathUtils.damp(this.cartSize, this.cartless > 0 ? 0 : 1, this.cartless > 0 ? 90 : 18, dt);
    this.bones[Bone.Cart].scale.setScalar(max(0.001, (1 - drive) * this.cartSize));
    if (drive > 0.01) {
      for (const [leg, shin] of [[legR, shinR], [legL, shinL]]) {
        leg.rotation.set(-1.5 * drive, 0, 0);
        shin.rotation.x = 1.9 * drive;
      }
      hips.rotation.set(0, 0, 0);
      chest.rotation.set(0, 0, sin(time * 3.4 + 1) * 0.06 * drive);
      head.rotation.set(-0.05, sin(time * 2.6) * 0.2 * drive, sin(time * 3.4 + 1) * -0.05 * drive);
      right.blend(drive, -0.1, c * 0.4, 0.2, 0, 0);
      left.blend(drive, 0.1, c * 0.4, 0.2, 0, 0);
      twist *= 1 - drive;
    }
    this.farm = MathUtils.damp(this.farm, motion.farming ? 1 : 0, 16, dt);
    const { farm } = this;
    if (farm > 0.01) {
      // Bumps up and down on the seat.
      for (const [leg, shin, side] of [[legR, shinR, -1], [legL, shinL, 1]] as const) {
        leg.rotation.set(-1.45 * farm, 0, side * 0.12 * farm);
        shin.rotation.x = 1.15 * farm;
      }
      hips.rotation.set(0, 0, 0);
      chest.rotation.set(0.1 * farm, 0, sin(time * 13) * 0.035 * farm);
      head.rotation.set(-0.05, 0, sin(time * 13 + 0.6) * 0.05 * farm);
      const wheel = sin(time * 5) * 0.03;
      right.blend(farm, -0.13, c * 0.42 + wheel, 0.38, 0, 0.1);
      left.blend(farm, 0.13, c * 0.42 - wheel, 0.38, 0, -0.1);
      twist *= 1 - farm;
    }
    this.ride = MathUtils.damp(this.ride, motion.riding ? 1 : 0, 16, dt);
    const { ride } = this;
    if (ride > 0.01) {
      // One foot on the deck, the other one pushes now and then.
      const push = max(0, sin(time * 7)) * ride;
      hips.rotation.set(0.1 * ride, 0, 0);
      hips.position.y -= 0.03 * ride;
      chest.rotation.set(0.26 * ride, 0, 0);
      head.rotation.set(-0.3 * ride, 0, 0);
      legL.rotation.set(-0.28 * ride, 0, -0.03);
      shinL.rotation.x = 0.35 * ride;
      legR.rotation.set((0.15 + push * 0.75) * ride, 0, -0.06);
      shinR.rotation.x = (0.3 + (1 - push) * 0.25) * ride;
      right.blend(ride, -0.17, c * 0.5, 0.36, 0, 0.2);
      left.blend(ride, 0.17, c * 0.5, 0.36, 0, -0.2);
      twist *= 1 - ride;
    }
    this.board = MathUtils.damp(this.board, motion.boarding ? 1 : 0, 16, dt);
    const { board } = this;
    this.carve = MathUtils.damp(this.carve, board > 0.01 && dt > 0 ? MathUtils.clamp(turned / dt, -5, 5) * 0.09 + sin(time * 3.1) * 0.13 : 0, 7, dt);
    if (board > 0.01) {
      // Sideways on the board, knees bent, and the face looks where it goes.
      hips.rotation.set(0.1 * board, 0, 0);
      hips.position.y -= 0.075 * board;
      for (const [leg, shin, side] of [[legR, shinR, -1], [legL, shinL, 1]] as const) {
        leg.rotation.set(-0.62 * board, 0, side * 0.42 * board);
        shin.rotation.x = 0.95 * board;
      }
      chest.rotation.set((0.2 + chest.rotation.x * 0.5) * board, SIDEWAYS * 0.55 * board + (acting ? chest.rotation.y * 0.5 : 0), 0);
      head.rotation.set(-0.12 * board, SIDEWAYS * 0.42 * board, 0);
      if (!acting) {
        right.blend(board, -h - 0.2, c * (0.72 + this.carve * 0.8), 0.06, 0.2, 0.3, 0.4);
        left.blend(board, h + 0.2, c * (0.72 - this.carve * 0.8), 0.06, 0.2, -0.3, -0.4);
        twist = 0;
      }
    }
    this.groove = MathUtils.damp(this.groove, motion.dancing ? 1 : 0, 14, dt);
    if (this.groove > 0.01) {
      this.grooved += dt;
      this.boogie(chest, head, hips, acting && this.moveAge > 0.4);
      twist *= 1 - this.groove;
    } else this.grooved = 0.2;
    this.embrace = MathUtils.damp(this.embrace, motion.hugging ? 1 : 0, 18, dt);
    if (this.embrace > 0.01) {
      // Rocks from side to side and squeezes twice a second.
      const squeeze = max(0, sin(time * 12.6)) * 0.035;
      const rock = sin(time * 6.3) * 0.1 * this.embrace;
      right.blend(this.embrace, -0.16 + squeeze, c * 0.86, 0.42 + deep - squeeze, 0, 0.9);
      left.blend(this.embrace, 0.16 - squeeze, c * 0.62, 0.42 + deep - squeeze, 0, -0.9);
      chest.rotation.set(0.1 * this.embrace, 0, rock);
      head.rotation.set(0.04, 0.35 * this.embrace, rock * 1.4);
      twist *= 1 - this.embrace;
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

    // ------------------------------------------------------ the whole body
    const squash = MathUtils.clamp(this.bounce.update(0, dt), -0.35, 0.35);
    const gone = motion.falling ?? 0;
    // Somersaults go around the belly, not around the feet.
    const [pivotUp, pivotAhead] = [BELLY * (1 - cos(this.tumble)), -BELLY * sin(this.tumble)];
    this.body.position.set(0, pivotUp + this.drive * (0.1 + sin(time * 3.4) * 0.03) + this.farm * (0.6 - this.rest[Bone.Hips].y + 0.06 + abs(sin(time * 13)) * 0.02) + air + this.ride * DECK + board * 0.1 + arch(gone) * 0.75 + this.flat * 0.62 - this.slid * 0.12 - seat * (this.rest[Bone.Hips].y - 0.13), pivotAhead + this.flat * 0.5 + this.slid * 0.38 - this.farm * 0.3);
    this.body.rotation.set(this.tumble - gone * 1.5 - this.flat * 1.28 - this.slid * 0.95 + this.carve * board, this.twirl + gone * 7 + (seat + this.behind) * PI - SIDEWAYS * board, 0);
    const size = 1 - gone ** 3;
    this.body.scale.set((1 + squash * 0.45) * size, (1 - squash * 0.6) * size, (1 + squash * 0.45) * size);
  }

  /** Attack poses. Returns how much further the upper body turns. */
  private playMove(chest: SceneBone, hips: SceneBone): number {
    const { right, left, big } = this;
    const [age, length] = [this.moveAge - this.shaking, this.moveLength - this.shaking];
    const { half: h, deep } = this.model;
    const { chest: c } = this.model.frame;
    const out = MathUtils.clamp(1 - (age - length) / 0.14, 0, 1);
    const power = big ? 1.4 : 1;
    if (age < 0 && this.inflating) {
      // Both hands hold it at the mouth. Breathes in and leans back, then blows.
      const breath = ((this.moveAge / this.shaking) * PUFFS) % 1;
      const blow = ease(breath - 0.36, 0.2) * (1 - ease(breath - 0.88, 0.12));
      for (const [hand, side] of [[right, -1], [left, 1]] as const) hand.aim(side * 0.07, c * 1.13, 0.3 + deep + blow * 0.03, -0.3, side * -0.5);
      chest.rotation.x += -0.2 + blow * 0.3;
      this.bones[Bone.Head].rotation.x += -0.16 + blow * 0.14;
      hips.position.y += blow * 0.02;
      return 0;
    }
    if (age < 0) {
      // Both hands up next to the head, like somebody who mixes drinks.
      const beat = sin(this.moveAge * 34);
      const x = -h - 0.13;
      right.aim(x - 0.03, c * 1.34 + beat * 0.07, 0.2, -1.4 + beat * 0.2, 0.2);
      left.aim(x + 0.13, c * 1.16 + beat * 0.07, 0.24, -1.2 + beat * 0.2, -0.4);
      chest.rotation.y -= 0.3;
      chest.rotation.z += beat * 0.03;
      hips.position.y += abs(beat) * 0.02;
      return 0;
    }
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
        const beat = age / this.jab;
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
      case 'heave': {
        // Something big: over the head with both hands, and away with it.
        const up = snap(MathUtils.clamp(age / 0.09, 0, 1));
        const away = ease(age / length - 0.3, 0.4);
        for (const [hand, side] of [[right, -1], [left, 1]] as const) hand.blend(out, side * (h * 0.75), c * (0.55 + up * 0.95 - away * 0.6), 0.1 + away * 0.42 + deep * 0.5, -1.5 + away * 1.1, 0, side * -0.15);
        chest.rotation.x += (away * 0.62 - up * 0.26) * out;
        hips.position.z += (away * 0.09 - up * 0.04) * out;
        hips.position.y += arch(age / length) * 0.07;
        return 0;
      }
      case 'dash':
        right.blend(out, -h - 0.16, c * 0.62, -0.2, 2.6, 0.3);
        left.blend(out, h + 0.16, c * 0.62, -0.2, 2.6, -0.3);
        chest.rotation.x += 0.5 * out;
        return 0;
      case 'embrace': {
        // Arms wide open. Everybody knows what comes now.
        const open = snap(MathUtils.clamp(age / 0.14, 0, 1)) * out;
        right.blend(open, -h - 0.27, c * 0.85, 0.16, -0.3, 0.5);
        left.blend(open, h + 0.27, c * 0.85, 0.16, -0.3, -0.5);
        chest.rotation.x += 0.12 * open;
        return 0;
      }
      case 'kick': {
        // Both knees up first, then both feet out, lying in the air.
        const { bones } = this;
        const reach = ease(age / length - 0.12, 0.25);
        this.flat = snap(MathUtils.clamp(age / 0.12, 0, 1)) * out;
        const bend = (1 - reach) * this.flat;
        for (const [leg, shin, side] of [[Bone.LegR, Bone.ShinR, -1], [Bone.LegL, Bone.ShinL, 1]] as const) {
          bones[leg].rotation.set(MathUtils.lerp(bones[leg].rotation.x, -0.12 - bend * 1.7, this.flat), 0, side * 0.05);
          bones[shin].rotation.x = MathUtils.lerp(bones[shin].rotation.x, 0.04 + bend * 2, this.flat);
        }
        right.blend(out, -h - 0.24, c * 0.95, -0.06, -1.2, 0.3, 0.5);
        left.blend(out, h + 0.24, c * 0.95, -0.06, -1.2, -0.3, -0.5);
        hips.rotation.set(0, 0, 0);
        chest.rotation.set(0.24 * this.flat, 0, 0);
        bones[Bone.Head].rotation.set(0.62 * this.flat, 0, 0);
        return 0;
      }
      case 'stomp': {
        // One knee up high, and down with it.
        const { bones } = this;
        const up = snap(MathUtils.clamp(age / 0.1, 0, 1)) * (1 - ease(age - 0.13, 0.05));
        const down = ease(age - 0.13, 0.05);
        const mix = min(1, age / 0.04) * out;
        bones[Bone.LegR].rotation.x = MathUtils.lerp(bones[Bone.LegR].rotation.x, -1.7 * up - 0.15 * down, mix);
        bones[Bone.ShinR].rotation.x = MathUtils.lerp(bones[Bone.ShinR].rotation.x, 1.5 * up + 0.12, mix);
        bones[Bone.LegL].rotation.x = MathUtils.lerp(bones[Bone.LegL].rotation.x, 0.08, mix);
        bones[Bone.ShinL].rotation.x = MathUtils.lerp(bones[Bone.ShinL].rotation.x, 0.15 + down * 0.25, mix);
        for (const [hand, side] of [[right, -1], [left, 1]] as const) hand.blend(out, side * (h + 0.2), c * (0.5 + up * 0.4), 0.08, -0.6 * up, side * -0.2, side * -0.3);
        chest.rotation.x += (down * 0.34 - up * 0.2) * out;
        hips.position.y -= down * 0.07 * out * (1 - ease(age - 0.25, 0.2));
        return 0;
      }
      case 'slide': {
        // Leans far back on one hand, with one leg straight out in front.
        const { bones } = this;
        const mix = snap(MathUtils.clamp(age / 0.08, 0, 1)) * out;
        this.slid = mix;
        bones[Bone.LegR].rotation.set(MathUtils.lerp(bones[Bone.LegR].rotation.x, -0.55, mix), 0, -0.05);
        bones[Bone.ShinR].rotation.x = MathUtils.lerp(bones[Bone.ShinR].rotation.x, 0.03, mix);
        bones[Bone.LegL].rotation.set(MathUtils.lerp(bones[Bone.LegL].rotation.x, -1.25, mix), 0, 0.2 * mix);
        bones[Bone.ShinL].rotation.x = MathUtils.lerp(bones[Bone.ShinL].rotation.x, 1.9, mix);
        right.blend(mix, -h - 0.2, c * 1.1, 0.1, -1.4, 0.2, 0.4);
        left.blend(mix, h + 0.24, c * 0.35, -0.28, 0.6, -0.3, -0.4);
        hips.rotation.set(0, 0, 0);
        chest.rotation.set(0.3 * mix, 0, 0.08 * mix);
        bones[Bone.Head].rotation.set(0.45 * mix, 0, 0);
        return 0;
      }
      case 'hang': {
        // Both hands over the head on the string, and the legs swing.
        const { bones } = this;
        const mix = snap(MathUtils.clamp(age / 0.12, 0, 1)) * out;
        right.blend(mix, -0.05, c * 1.62, 0.08, -1.6, 0, 0.1);
        left.blend(mix, 0.05, c * 1.54, 0.08, -1.6, 0, -0.1);
        for (const [leg, shin, side] of [[Bone.LegR, Bone.ShinR, -1], [Bone.LegL, Bone.ShinL, 1]] as const) {
          bones[leg].rotation.x = MathUtils.lerp(bones[leg].rotation.x, 0.25 + sin(age * 9 + side) * 0.3, mix);
          bones[shin].rotation.x = MathUtils.lerp(bones[shin].rotation.x, 0.5, mix);
        }
        chest.rotation.set(-0.08 * mix, 0, sin(age * 6) * 0.08 * mix);
        bones[Bone.Head].rotation.x -= 0.25 * mix;
        return 0;
      }
      case 'strum': {
        // One hand on the neck, and the other one never stops.
        const mix = snap(MathUtils.clamp(age / 0.08, 0, 1)) * out;
        const pick = sin(age * 36) * 0.07;
        right.blend(mix, -0.1, c * 0.42 + pick, 0.27 + deep, 0.2, 0.7);
        left.blend(mix, h + 0.2, c * 0.68, 0.24 + deep, -0.4, -0.7);
        chest.rotation.x -= 0.16 * mix;
        this.bones[Bone.Head].rotation.x += (0.1 + abs(sin(age * 18)) * 0.28) * mix;
        hips.position.y += abs(sin(age * 9)) * 0.05 * mix;
        return 0;
      }
      case 'shake': {
        // Both hands around the bottle, and it jumps.
        const mix = snap(MathUtils.clamp(age / 0.06, 0, 1)) * out;
        const kick = exp(-age * 7) * 0.09;
        // Next to the head, so everybody sees it, also from behind.
        right.blend(mix, -0.46, c * 1.02 + sin(age * 60) * 0.03, 0.3 - kick, -0.2, 0.2);
        left.blend(mix, -0.3, c * 0.94 + sin(age * 60) * 0.03, 0.36 - kick, -0.2, -0.2);
        chest.rotation.x -= kick * 2.4;
        hips.position.z -= kick * 0.6;
        return 0;
      }
      case 'drink': {
        // Head back, both hands on the bottle, and all of it at once.
        const up = snap(MathUtils.clamp(age / 0.14, 0, 1)) * out;
        const gulp = sin(age * 16) * 0.012 * up;
        right.blend(up, -0.08, c * 1.18 + gulp, 0.4, -1.2, 0.2);
        left.blend(up, 0.08, c * 1.22 + gulp, 0.42, -1.2, -0.2);
        this.bones[Bone.Head].rotation.x -= 0.3 * up;
        chest.rotation.x -= 0.16 * up;
        return 0;
      }
      case 'type': {
        // Bent over the keys, and ten fingers that never stop.
        const up = snap(MathUtils.clamp(age / 0.14, 0, 1)) * out;
        const [a, b] = [max(0, sin(age * 44)), max(0, sin(age * 44 + 2.2))];
        right.blend(up, -0.13, c * 0.56 + a * 0.035, 0.3 + deep, 0.3, 0.25);
        left.blend(up, 0.13, c * 0.56 + b * 0.035, 0.3 + deep, 0.3, -0.25);
        this.bones[Bone.Head].rotation.x += 0.28 * up;
        chest.rotation.x += 0.12 * up;
        return 0;
      }
      case 'flip': {
        // Arms up for the start, then around the knees.
        const tuck = ease(age - 0.08, 0.1) * out;
        for (const [hand, side] of [[right, -1], [left, 1]] as const) hand.blend(out, side * (h + 0.06), c * (1.5 - tuck * 1.15), 0.05 + tuck * 0.25, -2.2 + tuck * 2.2, side * -0.1);
        return 0;
      }
      case 'drill': {
        // Straight as a screw: head first, arms crossed, and around and around.
        const dive = snap(MathUtils.clamp(age / 0.09, 0, 1)) * out;
        const { bones } = this;
        this.tumble = (PI / 2) * dive;
        this.twirl = age * 27 * dive;
        for (const [leg, shin, side] of [[Bone.LegR, Bone.ShinR, -1], [Bone.LegL, Bone.ShinL, 1]]) {
          bones[leg].rotation.set(MathUtils.lerp(bones[leg].rotation.x, 0, dive), 0, side * -0.06 * dive);
          bones[shin].rotation.x = MathUtils.lerp(bones[shin].rotation.x, 0, dive);
        }
        hips.rotation.set(0, 0, 0);
        chest.rotation.set(0, 0, 0);
        bones[Bone.Head].rotation.set(-0.35 * dive, 0, 0);
        right.blend(dive, 0.07, c * 0.72, 0.2 + deep, -1, 0.9);
        left.blend(dive, -0.07, c * 0.6, 0.23 + deep, -1, -0.9);
        return 0;
      }
      case 'toot': {
        // Shows the back, bends down, and lets go.
        const turn = snap(MathUtils.clamp(age / 0.09, 0, 1)) * out;
        const push = arch(MathUtils.clamp((age - 0.06) / 0.2, 0, 1));
        this.behind = turn;
        chest.rotation.x += (0.62 + push * 0.12) * turn;
        this.bones[Bone.Head].rotation.x -= 0.3 * turn;
        this.bones[Bone.Head].rotation.y += 0.75 * turn;
        hips.position.z -= (0.06 + push * 0.1) * turn;
        hips.position.y -= 0.05 * turn;
        for (const [hand, side] of [[right, -1], [left, 1]] as const) hand.blend(turn, side * (h + 0.02), c * 0.16, 0.16, 0.5, side * 0.3);
        return 0;
      }
      case 'sneeze': {
        // Head back, and then all of it at once.
        const load = ease(age, 0.07) * (1 - ease(age - 0.07, 0.05));
        const go = ease(age - 0.07, 0.05) * out;
        this.bones[Bone.Head].rotation.x += -0.55 * load + 0.42 * go * power;
        chest.rotation.x += -0.25 * load + 0.36 * go * power;
        hips.position.z += 0.08 * go;
        for (const [hand, side] of [[right, -1], [left, 1]] as const) hand.blend(max(load, go), side * (h + 0.1), c * 0.3, -0.06 - go * 0.16, 0.9, side * 0.2);
        return 0;
      }
      case 'flail': {
        // Both arms go around like a windmill, and the eyes look somewhere else.
        const spin = age * 25;
        const wild = snap(MathUtils.clamp(age / 0.08, 0, 1)) * out;
        right.blend(wild, -h * 0.75, c * 0.86 + sin(spin) * 0.3, 0.2 + deep + cos(spin) * 0.24, -0.6);
        left.blend(wild, h * 0.75, c * 0.86 + sin(spin + PI) * 0.3, 0.2 + deep + cos(spin + PI) * 0.24, -0.6);
        this.bones[Bone.Head].rotation.x -= 0.26 * wild;
        this.bones[Bone.Head].rotation.y += (0.5 + sin(spin * 0.5) * 0.2) * wild;
        chest.rotation.x -= 0.12 * wild;
        chest.rotation.z += sin(spin * 0.5) * 0.16 * wild;
        hips.position.y += abs(sin(spin * 0.5)) * 0.045 * wild;
        const twist = sin(spin) * 0.32 * wild;
        chest.rotation.y += twist;
        return 0;
      }
      case 'rage': {
        // Fists down, stamps with both feet and screams at the sky.
        const mad = snap(MathUtils.clamp(age / 0.1, 0, 1)) * out;
        const shake = sin(age * 62) * 0.022 * mad;
        right.blend(mad, -h - 0.14 + shake, c * 0.24, 0.13, 0.3, 0.3);
        left.blend(mad, h + 0.14 + shake, c * 0.24, 0.13, 0.3, -0.3);
        this.bones[Bone.Head].rotation.x -= 0.3 * mad;
        this.bones[Bone.Head].rotation.z += shake * 3;
        chest.rotation.x += 0.1 * mad;
        chest.rotation.z += shake;
        hips.position.y += abs(sin(age * 17)) * 0.13 * mad;
        return 0;
      }
      case 'yell': {
        // Megaphone to the mouth, a deep breath, and out with it.
        const up = snap(MathUtils.clamp(age / 0.1, 0, 1)) * out;
        const loud = (big ? ease(age - 0.1, 0.08) : 0.6) * up;
        const shake = sin(age * 70) * 0.012 * loud;
        right.blend(up, -0.05 + shake, c * 1.12 + shake, 0.3 + deep + loud * 0.05, -0.04 - loud * 0.05, 0.04);
        // The other hand makes a fist, or helps to hold it when it gets really loud.
        if (big) left.blend(up, 0.1 + shake, c * 1.14, 0.3 + deep + loud * 0.05, 0, -0.5);
        else left.blend(up, h + 0.12, c * (1.18 + abs(sin(age * 22)) * 0.14), 0.12, -1.4, -0.2);
        this.bones[Bone.Head].rotation.x += (-0.12 + loud * 0.1) * up;
        chest.rotation.x += (-0.14 + loud * (big ? 0.42 : 0.18)) * up;
        hips.position.z += (loud - 0.5) * 0.08 * up;
        return 0;
      }
      case 'slap': {
        // The free hand goes far back, and then up front as flat as it gets.
        const wind = ease(age, 0.09) * (1 - ease(age - 0.09, 0.07));
        const push = ease(age - 0.09, 0.07);
        left.blend(out, h + 0.12 - push * 0.1, c * (0.95 + wind * 0.35 + push * 0.25), 0.05 - wind * 0.25 + push * 0.4 + deep * push, -1.45, -0.1);
        right.blend(out * 0.6, -h - 0.14, c * 0.5, 0, 0.4, 0.2);
        const twist = (wind * 0.7 - push * 0.6) * out;
        chest.rotation.y += twist;
        chest.rotation.x += push * 0.24 * out;
        hips.position.z += (push - wind) * 0.08 * out;
        return 0;
      }
      case 'pelt': {
        // One hand after the other, as fast as it goes.
        const beat = this.lefty ? Math.min(age / this.jab, 0.99) : age / this.jab;
        const first = !this.lefty && Math.floor(beat) % 2 === 0;
        const t = beat % 1;
        const fling = ease(t, 0.45);
        const [throws, waits] = first ? [right, left] : [left, right];
        const side = first ? -1 : 1;
        throws.blend(out, side * (h + 0.1 - fling * 0.12), c * (1.4 - fling * 0.65), -0.14 + fling * 0.5 + deep, -1.5 + fling * 1.4, side * -0.1);
        waits.blend(out, -side * (h + 0.12), c * (0.8 + t * 0.6), 0.1 - t * 0.2, -0.6 - t * 0.9, side * 0.1);
        const twist = side * (0.45 - fling * 0.9) * -1 * out;
        chest.rotation.y += twist;
        chest.rotation.x += 0.12 * out;
        return 0;
      }
      case 'boot': {
        // One leg back, and then right through the ball.
        const go = ease(age - 0.02, 0.1);
        const leg = MathUtils.lerp(0.75, -1.45, go) + ease(age - 0.2, 0.16) * 1.2;
        const { bones } = this;
        const mix = snap(MathUtils.clamp(age / 0.03, 0, 1)) * out;
        bones[Bone.LegR].rotation.x = MathUtils.lerp(bones[Bone.LegR].rotation.x, leg, mix);
        bones[Bone.ShinR].rotation.x = MathUtils.lerp(bones[Bone.ShinR].rotation.x, (1 - go) * 1.5 + 0.08, mix);
        bones[Bone.LegL].rotation.x = MathUtils.lerp(bones[Bone.LegL].rotation.x, 0.12, mix);
        bones[Bone.ShinL].rotation.x = MathUtils.lerp(bones[Bone.ShinL].rotation.x, 0.25, mix);
        right.blend(out, -h - 0.2, c * 0.6, -0.12 * go, 0.5, 0.3);
        left.blend(out, h + 0.18, c * (0.7 + go * 0.3), 0.12 + go * 0.12, -0.6, -0.3);
        chest.rotation.x += (0.12 - go * 0.34) * out;
        hips.position.y += go * 0.03 * out;
        const twist = (go - 0.5) * 0.5 * out;
        chest.rotation.y += twist;
        return 0;
      }
      case 'rummage': {
        // A hand into the bag, and out with whatever was in there. Again and again.
        const t = (age / this.jab) % 1;
        const fling = age < this.jab * this.flings ? ease(t, 0.4) * (1 - ease(t - 0.6, 0.4)) : 0;
        right.blend(out, 0.01 - fling * 0.14, c * (0.5 + fling * 0.45), 0.2 + deep + fling * 0.32, 0.5 - fling * 0.7, 0.5 - fling * 0.4);
        left.blend(out, 0.13, c * 0.42, 0.2 + deep, 0.2, -0.6);
        this.bones[Bone.Head].rotation.x += 0.2 * (1 - fling) * out;
        const twist = (0.12 - fling * 0.4) * out;
        chest.rotation.y -= twist;
        chest.rotation.x += 0.1 * out;
        return 0;
      }
      case 'spin': {
        // Arms out, and around and around on one foot.
        const go = snap(MathUtils.clamp(age / 0.1, 0, 1)) * out;
        this.twirl = age * 21 * go;
        for (const [hand, side] of [[right, -1], [left, 1]] as const) hand.blend(go, side * (h + 0.34), c * 0.92, 0.02, -0.1, 0, side * -0.3);
        chest.rotation.x -= 0.06 * go;
        hips.position.y += 0.03 * go;
        return 0;
      }
      case 'grab': {
        // Both arms far out, and then everything is pulled to the chest.
        const reach = snap(MathUtils.clamp(age / 0.12, 0, 1)) * out;
        const close = ease(age - 0.14, 0.14);
        for (const [hand, side] of [[right, -1], [left, 1]] as const) hand.blend(reach, side * (h + 0.28 - close * 0.3), c * (0.95 - close * 0.2), 0.34 + deep - close * 0.2, -0.3 - close * 0.6, side * (-0.5 + close * 0.9));
        chest.rotation.x += (0.3 - close * 0.45) * reach;
        hips.position.z += (0.06 - close * 0.12) * reach;
        return 0;
      }
      case 'pushups': {
        // Flat over the floor, up and down as often as it goes.
        const down = snap(MathUtils.clamp(age / 0.16, 0, 1)) * out;
        const press = (0.5 - 0.5 * Math.cos(age * 19)) * down;
        const { bones } = this;
        this.tumble = (PI / 2) * down;
        for (const [leg, shin, side] of [[Bone.LegR, Bone.ShinR, -1], [Bone.LegL, Bone.ShinL, 1]] as const) {
          bones[leg].rotation.set(MathUtils.lerp(bones[leg].rotation.x, 0, down), 0, side * 0.08 * down);
          bones[shin].rotation.x = MathUtils.lerp(bones[shin].rotation.x, 0.05, down);
        }
        hips.rotation.set(0, 0, 0);
        chest.rotation.set(-0.08 * down, 0, 0);
        bones[Bone.Head].rotation.set(-0.5 * down, 0, 0);
        hips.position.z += (0.2 + press * 0.17) * down;
        for (const [hand, side] of [[right, -1], [left, 1]] as const) hand.blend(down, side * (h + 0.07), c * 0.82, 0.42 + deep - press * 0.17, -0.2, side * 0.2);
        return 0;
      }
      case 'duck': {
        // Small as a mouse, with the arms over the head.
        const low = snap(MathUtils.clamp(age / 0.1, 0, 1)) * out;
        const { bones } = this;
        hips.position.y -= 0.17 * low;
        chest.rotation.x += 0.42 * low;
        bones[Bone.Head].rotation.x += 0.25 * low;
        for (const [leg, shin] of [[Bone.LegR, Bone.ShinR], [Bone.LegL, Bone.ShinL]] as const) {
          bones[leg].rotation.x = MathUtils.lerp(bones[leg].rotation.x, -1.15, low);
          bones[shin].rotation.x = MathUtils.lerp(bones[shin].rotation.x, 1.9, low);
        }
        for (const [hand, side] of [[right, -1], [left, 1]] as const) hand.blend(low, side * 0.13, c * 1.42, 0.16, -1.9, side * 0.6);
        return 0;
      }
      case 'bless': {
        // Stands still, opens both arms slowly and looks up. The light does the rest.
        const open = ease(age, 0.3) * out;
        for (const [hand, side] of [[right, -1], [left, 1]] as const) hand.blend(open, side * (h + 0.22), c * (0.6 + open * 0.22), 0.12, -0.5, side * -0.5, side * -0.5);
        this.bones[Bone.Head].rotation.x -= 0.24 * open;
        chest.rotation.x -= 0.1 * open;
        hips.position.y += (0.05 + sin(age * 7) * 0.012) * open;
        return 0;
      }
      case 'flex': {
        // Shows both arms, and squeezes once more for every shot.
        const show = snap(MathUtils.clamp(age / 0.1, 0, 1)) * out;
        const squeeze = abs(sin(age * 13)) * 0.05;
        right.blend(show, -h - 0.17, c * 1.12 - squeeze, 0.05, -1.5, 0.5, 0.35);
        left.blend(show, h + 0.17, c * 1.12 - squeeze, 0.05, -1.5, -0.5, -0.35);
        chest.rotation.x -= 0.14 * show;
        hips.position.z += 0.04 * show;
        return 0;
      }
    }
  }

  /** Two moves a second, right on the beat: points at the sky left, right and left, and then spins around once. */
  private boogie(chest: SceneBone, head: SceneBone, hips: SceneBone, busy: boolean): void {
    const { groove, right, left, bones } = this;
    const { half: h } = this.model;
    const { chest: c } = this.model.frame;
    const beat = this.grooved / 0.5;
    const [count, t] = [Math.floor(beat) % 4, beat % 1];
    const go = ease(t, 0.4);
    const spins = count === 3;
    const side = count % 2 ? 1 : -1;
    const pop = arch(MathUtils.clamp(t / 0.6, 0, 1));
    if (spins) this.twirl = 2 * PI * ease(t, 0.85);
    if (!busy) {
      const [up, down] = side < 0 ? [right, left] : [left, right];
      if (spins) for (const [hand, s] of [[right, -1], [left, 1]] as const) hand.blend(groove, s * (h + 0.26), c * 0.86, 0.04, -0.2, 0, s * -0.4);
      else {
        up.blend(groove, side * (h + 0.02 + go * 0.16), c * (0.7 + go * 0.95), 0.1, -1.5, side * 0.2, side * -0.4);
        down.blend(groove, -side * (h + 0.09), c * 0.12, 0.05, 0.5, side * 0.7);
      }
    }
    const lean = spins ? 0 : side * (0.4 + go * 0.6) * groove;
    hips.position.y += (pop * 0.09 - 0.05) * groove;
    hips.rotation.set(0, lean * 0.22, lean * 0.2);
    chest.rotation.set(-0.06 * groove, lean * 0.2, lean * -0.3);
    head.rotation.set(-0.14, lean * 0.3, lean * 0.2);
    for (const [leg, shin, s] of [[Bone.LegR, Bone.ShinR, -1], [Bone.LegL, Bone.ShinL, 1]]) {
      // The knee on the other side comes up.
      const knee = (s === -side && !spins ? 0.35 + pop * 0.75 : 0.3) * groove;
      bones[leg].rotation.set(-knee, 0, s * 0.24 * groove);
      bones[shin].rotation.x = knee * 1.5;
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

  /**
   * Freezes the character in the air, shot out of a cannon: head first and on the back, so the
   * camera above sees the face. The result is one shape that flies along +z, as all flying things
   * do. It is about 1 wide and 3 long.
   */
  frozen(): BufferGeometry {
    const { bones, body, model } = this;
    this.update(0, { speed: 0, heading: PI / 2 });
    bones[Bone.Hips].rotation.set(0, 0, 0);
    bones[Bone.Chest].rotation.set(-0.12, 0, 0);
    bones[Bone.Head].rotation.set(0.12, 0, 0);
    bones[Bone.ArmR].rotation.set(0.2, 0, -2.3);
    bones[Bone.ArmL].rotation.set(0.2, 0, 1.2);
    for (const bone of [Bone.ForeR, Bone.ForeL, Bone.HandR, Bone.HandL]) bones[bone].rotation.set(0, 0, 0);
    bones[Bone.LegR].rotation.set(-0.75, 0, -0.2);
    bones[Bone.LegL].rotation.set(0.05, 0, 0.25);
    bones[Bone.ShinR].rotation.set(1.1, 0, 0);
    bones[Bone.ShinL].rotation.set(0.25, 0, 0);
    this.spin.rotation.set(0, 0, 0);
    this.root.updateMatrixWorld(true);
    const mesh = body.children.find((child): child is SkinnedMesh => child instanceof SkinnedMesh);
    if (!mesh) throw new Error('A character without a body');
    mesh.skeleton.update();
    const shape = model.geometry.clone();
    const [spots, ways] = [shape.getAttribute('position'), shape.getAttribute('normal')];
    const [spot, tip] = [new Vector3(), new Vector3()];
    for (let i = 0; i < spots.count; i++) {
      spot.fromBufferAttribute(spots, i);
      tip.fromBufferAttribute(ways, i).multiplyScalar(0.01).add(spot);
      mesh.applyBoneTransform(i, spot);
      mesh.applyBoneTransform(i, tip).sub(spot).normalize();
      spots.setXYZ(i, spot.x, spot.y, spot.z);
      ways.setXYZ(i, tip.x, tip.y, tip.z);
    }
    shape.deleteAttribute('skinIndex');
    shape.deleteAttribute('skinWeight');
    shape.rotateX(PI / 2);
    shape.rotateZ(PI);
    shape.center();
    shape.computeBoundingBox();
    const long = shape.boundingBox?.getSize(tip).z ?? 1;
    shape.scale(3 / long, 3 / long, 3 / long);
    shape.computeBoundingSphere();
    return shape;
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
