// One player on your screen: the 3D character, the ring under the feet, the name
// plate and everything that shows what state they are in.

import type { Ability, BrawlerDef, DashAbility, ProjectileShape } from '../../../shared/brawlers/types.ts';
import { DT, HIT_RADIUS, TICK_RATE } from '../../../shared/config.ts';
import { Flag, type PlayerView, type WireFighter } from '../../../shared/protocol.ts';
import { Track } from '../game/track.ts';
import { Character, Spring } from './character.ts';
import type { Effects } from './effects.ts';
import { type Particles, Shape } from './particles.ts';
import type { Plate, Relation } from './plates.ts';
import { FAR } from './sculpt.ts';
import { TEAM_COLORS } from './themes.ts';

export const RELATION_COLORS: Record<Relation, string> = {
  me: TEAM_COLORS.me,
  mate: TEAM_COLORS.mine,
  enemy: TEAM_COLORS.theirs,
};

/** How far a character leans back, so you see a face and not only a hat. */
export const LEAN = 0.32;
/** Characters are a bit bigger than life, so you can tell them apart on a small phone. */
export const SIZE = 1.2;
/** The lights of a dance floor. */
const DISCO = ['#ff4f9a', '#ffd23f', '#3fd0ff', '#8f5bff'];
/** Seconds it takes to fall over after a knockout. */
const FALL = 0.6;
/** Seconds somebody stays seated after landing on their behind. */
const SEATED = 0.6;

export class FighterView {
  readonly player: PlayerView;
  readonly def: BrawlerDef;
  readonly relation: Relation;
  readonly character: Character;
  readonly plate: Plate;
  readonly track = new Track();

  // What the server said last:
  hp = 1;
  maxHp = 1;
  flags = 0;
  carry = 0;
  power = 0;
  /** Blue extra health. */
  shield = 0;
  /** False while a bush hides them from you. */
  seen = false;
  /** What flew out of their hands last. */
  shot: ProjectileShape | null = null;

  // Where the character is drawn right now:
  x = 0;
  y = 0;
  heading = 0;
  /** Walking speed in tiles per second, per direction. */
  dx = 0;
  dy = 0;
  cheering = false;
  /** The last jump they started, also the one of the gadget. */
  leaping: DashAbility | null = null;
  /** The height of what is under the feet: 0, or the top of a wall for somebody who climbs. */
  floor = 0;
  private standing = 0;

  private readonly particles: Particles;
  private readonly effects: Effects;
  private readonly dust: string;
  /** Which way the camera is, as a heading. */
  private readonly front: number;
  private fade = 0;
  /** From 0 to 1 while falling over, or -1. */
  private fallen = -1;
  private hop: { age: number; seconds: number; height: number; flip: boolean } | null = null;
  /** Seconds left to shake something, with the face to the camera. Push-ups are seen from the side. */
  private posing = 0;
  private profile = false;
  /** Seconds left to sit. */
  private seated = 0;
  private time = Math.random() * 10;
  private nextDust = 0;
  private nextFlame = 0;
  private nextSpark = 0;
  private nextFlake = 0;
  private nextWhiff = 0;
  private puffs = 0;
  /** Seconds left of flying like a screw. */
  private drilling = 0;
  private drove = false;
  /** Tiles that the ball at their feet rolled. */
  rolled = 0;
  /** Stood in a bush in the last picture. */
  among = false;
  /** Seconds left of flickering, right after a hack. */
  private glitch = 0;
  private readonly swayX = new Spring(460, 26);
  private readonly swayY = new Spring(460, 26);

  constructor(options: {
    player: PlayerView;
    def: BrawlerDef;
    relation: Relation;
    plate: Plate;
    particles: Particles;
    effects: Effects;
    dust: string;
    side: number;
  }) {
    this.player = options.player;
    this.def = options.def;
    this.relation = options.relation;
    this.plate = options.plate;
    this.particles = options.particles;
    this.effects = options.effects;
    this.dust = options.dust;
    this.front = (options.side * Math.PI) / 2;
    this.character = new Character(options.def, { shadow: true, outline: 0.02, detail: FAR * 0.85 });
    this.character.lean(-LEAN * options.side);
    this.character.root.scale.setScalar(SIZE * this.size);
    this.character.root.visible = false;
    this.plate.show(false);
  }

  /** 1 for everybody except the really big ones. */
  get size(): number {
    return this.def.size ?? 1;
  }

  /** Top of the head above the ground, in tiles. */
  get height(): number {
    return this.character.height * SIZE * this.size + this.standing;
  }

  get color(): string {
    return RELATION_COLORS[this.relation];
  }

  has(flag: number): boolean {
    return (this.flags & flag) !== 0;
  }

  get alive(): boolean {
    return this.has(Flag.Alive);
  }

  /** You can see and hit them right now. */
  get present(): boolean {
    return this.seen && this.alive;
  }

  /** How far from the middle a shot touches them, in tiles. */
  get radius(): number {
    return HIT_RADIUS * this.size;
  }

  /** Shots can hit them: here, not in the air, and not safe after coming back. */
  get touchable(): boolean {
    return this.present && !this.hop && !this.has(Flag.Immune);
  }

  learn(step: number, wire: WireFighter): void {
    const [, x, y, facing, hp, maxHp, flags, carry, power, shield] = wire;
    this.track.push(step, x / 100, y / 100, facing);
    this.hp = hp;
    this.maxHp = maxHp;
    this.flags = flags;
    this.carry = carry;
    this.power = power;
    this.shield = shield;
    this.seen = true;
  }

  /** Is a cargo ship right now, thanks to the super. */
  get sailing(): boolean {
    return this.rides('cargo ship');
  }

  /** On a tractor right now, thanks to the gadget. */
  get farming(): boolean {
    return this.rides('tractor');
  }

  private gas = { left: 0, color: '' };

  private rides(what: string): boolean {
    return this.has(Flag.Riding) && [this.def.super, this.def.gadget].some((ability) => ability?.kind === 'buff' && ability.ride?.as === what);
  }

  /** On a snowboard right now, thanks to the super. */
  get boarding(): boolean {
    return this.rides('snowboard');
  }

  /** Runs with a football at the feet, thanks to the super. */
  get dribbling(): boolean {
    return this.rides('dribble');
  }

  /** How far around them the dance hits, or 0. */
  private get stage(): number {
    return this.has(Flag.Dancing) && this.def.super.kind === 'buff' ? (this.def.super.dance?.radius ?? 0) : 0;
  }

  /** Very angry, thanks to the super. */
  private get raging(): boolean {
    // Somebody else can make them stronger, too. That is no reason to get angry.
    return this.has(Flag.Pumped) && this.has(Flag.Hasted) && this.def.super.kind === 'buff' && !!this.def.super.rage;
  }

  /** The body gives way a little: from a hit, or from its own shot. Only what you see moves. */
  jolt(heading: number, amount: number): void {
    this.swayX.kick(Math.cos(heading) * amount * 6);
    this.swayY.kick(Math.sin(heading) * amount * 6);
  }

  /** A hack got them. */
  flicker(): void {
    this.glitch = 0.55;
  }

  act(ability: Ability): void {
    // The way out leaves something in the air that nobody wants to breathe.
    if (ability.kind === 'dash' && !ability.jump && ability.drops) this.gas = { left: ability.range / ability.speed + 0.12, color: ability.color };
    this.drilling = ability.kind === 'dash' && ability.drill ? ability.range / ability.speed + 0.1 : 0;
    this.profile = ability.kind === 'buff' && !!ability.pushups;
    this.posing = ability.kind === 'throw' ? (ability.shake ?? 0) : this.profile ? (ability.cooldown ?? 0) : 0;
    this.character.act(ability);
  }

  /** Where the hands are, or null when they cannot hold anything. */
  hands(): { x: number; y: number; z: number; heading: number } | null {
    if (!this.present || this.has(Flag.Stunned)) return null;
    const { x, y, z } = this.character.hands();
    return { x, y: z, z: y, heading: this.heading };
  }

  jump(steps: number, tiles: number, how?: Pick<DashAbility, 'height' | 'flip' | 'sits'> | null): void {
    this.hop = { age: 0, seconds: steps * DT, height: how?.height ?? 1.2 + tiles * 0.14, flip: !!how?.flip };
    if (how?.sits) this.seated = steps * DT + SEATED;
  }

  /** Moves to where the server saw them at this step. */
  follow(step: number): void {
    const spot = this.track.at(step);
    this.x = spot.x;
    this.y = spot.y;
    this.heading = spot.heading;
    this.dx = spot.dx * TICK_RATE;
    this.dy = spot.dy * TICK_RATE;
  }

  /** Draws the character at its current place. */
  update(dt: number): void {
    this.time += dt;
    const { character, particles } = this;
    const hidden = this.has(Flag.Hidden);
    if (this.alive) {
      if (this.fallen >= 0) character.land();
      this.fallen = -1;
    } else if (this.fallen < 0 && this.fade > 0.4) this.fallen = 0;
    const falling = this.fallen >= 0 && this.fallen < 1;
    if (falling) this.fallen = Math.min(1, this.fallen + dt / FALL);
    const unseen = this.has(Flag.Unseen);
    const goal = falling ? 1 : !this.present ? 0 : hidden ? (unseen ? 0.36 : 0.5) : 1;
    this.fade += (goal - this.fade) * (1 - Math.exp(-dt * 16));
    if (Math.abs(this.fade - goal) < 0.01) this.fade = goal;
    const visible = this.fade > 0.03;
    character.root.visible = visible;
    if (!visible) {
      // Come back at the right place without sliding there.
      character.face(this.heading);
      return;
    }

    let lift = 0;
    if (this.hop) {
      this.hop.age += dt;
      const t = this.hop.age / this.hop.seconds;
      if (t >= 1 || !this.alive) {
        this.hop = null;
        character.land();
      }
      else lift = Math.sin(t * Math.PI) * this.hop.height;
    }

    const speed = Math.hypot(this.dx, this.dy);
    this.posing -= dt;
    this.seated -= dt;
    // Getting up early to walk is fine.
    if (!this.hop && speed > 1) this.seated = 0;
    const changed = this.sailing || this.boarding || this.farming;
    if (changed !== this.drove) {
      this.drove = changed;
      this.effects.poof(this.x, this.y);
    }
    this.glitch -= dt;
    // Jumps to the side and back, like a bad picture.
    const jump = this.glitch > 0 ? Math.sign(Math.sin(this.time * 55)) * 0.07 * Math.min(1, this.glitch * 3) : 0;
    this.standing += (this.floor - this.standing) * (1 - Math.exp(-dt * 16));
    if (this.standing < 0.01) this.standing = 0;
    const floor = this.standing;
    character.root.position.set(this.x + jump + this.swayX.update(0, dt), floor, this.y + this.swayY.update(0, dt));
    character.fade = this.fade;
    character.update(dt, {
      speed: this.hop || (this.has(Flag.Riding) && !this.dribbling) ? 0 : speed,
      riding: this.has(Flag.Riding) && !changed && !this.dribbling,
      dancing: this.has(Flag.Dancing),
      boarding: this.boarding,
      driving: this.sailing,
      farming: this.farming,
      flip: this.hop?.flip ? Math.min(1, this.hop.age / this.hop.seconds) : 0,
      hugging: this.has(Flag.Hugging),
      // A dance is for the audience, and so is the shaking before a big throw.
      heading: this.has(Flag.Dancing) || this.posing > 0 ? this.front - (this.profile ? Math.PI / 2 : 0) : this.heading,
      lift,
      seated: this.seated > 0,
      dizzy: this.has(Flag.Stunned),
      cheering: this.cheering,
      falling: Math.max(0, this.fallen),
    });
    if (this.glitch > 0) character.setTint('#4dff9a', 0.65 * Math.min(1, this.glitch * 2.5));
    else if (this.raging) character.setTint('#ff1f14', 0.34 + Math.sin(this.time * 14) * 0.1);
    else if (this.has(Flag.Burning)) character.setTint('#ff7a1a', 0.22 + Math.sin(this.time * 20) * 0.08);
    else if (this.has(Flag.Poisoned)) character.setTint('#8fe03a', 0.3 + Math.sin(this.time * 9) * 0.1);
    else if (this.has(Flag.Smoked)) character.setTint('#8b919c', 0.38 + Math.sin(this.time * 9) * 0.1);
    else if (this.has(Flag.Slowed)) character.setTint('#4aa8ff', 0.34);
    else character.setTint(null);

    if (!this.alive) return;
    const { x, y, fade } = this;
    if (this.has(Flag.SuperReady)) {
      const pulse = Math.sin(this.time * 6);
      particles.draw({ shape: Shape.Glow, flat: true, x, y, z: floor + 0.025, size: 1.25 * this.size + pulse * 0.08, color: '#ffc01e', alpha: 0.9 * fade });
      particles.draw({ shape: Shape.Dashes, flat: true, param: 0.16, x, y, z: floor + 0.03, size: 0.76 * this.size + pulse * 0.03, color: '#ffd23f', alpha: fade });
    }
    particles.draw({ shape: Shape.Puff, flat: true, x, y, z: floor + 0.03, size: 0.42 * this.size, color: '#1b1430', alpha: 0.26 * fade });
    particles.draw({ shape: Shape.Ring, flat: true, param: 0.17, x, y, z: floor + 0.035, size: 0.52 * this.size, color: this.color, alpha: 0.95 * fade });

    const aura = this.def.stars[this.player.star].perk?.aura;
    if (aura) {
      // Whoever may get hurt has to see how far it reaches. Admirers only see a little glow.
      const pulse = Math.sin(this.time * 3);
      const size = aura.damage ? aura.radius : 0.95;
      particles.draw({ shape: Shape.Area, flat: true, param: 0.04, x, y, z: floor + 0.027, size: size + pulse * 0.04, color: aura.color, alpha: (aura.damage ? 0.75 : 0.9) * fade });
      if (this.time > this.nextWhiff) {
        this.nextWhiff = this.time + (aura.damage ? 0.12 : 0.3);
        if (aura.damage) this.effects.whiff(x, y, aura.radius, aura.color);
        else this.effects.sparkle(x, y, aura.color, 1);
      }
    }
    if (this.has(Flag.Immune)) {
      particles.draw({ shape: Shape.Bubble, x, y, z: floor + 0.75 * this.size + lift, size: 1.02 * this.size, color: '#dff6ff', alpha: (0.7 + Math.sin(this.time * 16) * 0.25) * fade });
    } else if (this.has(Flag.Guarded)) {
      particles.draw({ shape: Shape.Bubble, x, y, z: floor + 0.75 * this.size + lift, size: 1.04 * this.size, color: '#ffc93c', alpha: 0.95 * fade });
    }
    if (this.has(Flag.Standing)) {
      // One heart is always left: it beats over the head, and nothing breaks it.
      const beat = Math.max(0, Math.sin(this.time * 9)) * 0.12;
      particles.draw({ shape: Shape.Glow, flat: true, x, y, z: floor + 0.027, size: 1.1 + beat, color: '#ff5d7d', alpha: 0.95 * fade });
      particles.draw({ shape: Shape.Bubble, x, y, z: floor + 0.75 * this.size + lift, size: (1 + beat * 0.4) * this.size, color: '#ff8aa5', alpha: 0.9 * fade });
      if (this.time > this.nextSpark) {
        this.nextSpark = this.time + 0.13;
        this.effects.sparkle(x, y, '#ff8aa5', 1);
      }
    }
    if (unseen) {
      // Only their own team sees this, and whoever is very close.
      particles.draw({ shape: Shape.Dashes, flat: true, param: 0.08, x, y, z: floor + 0.032, size: 0.82 * this.size + Math.sin(this.time * 5) * 0.04, color: '#d9ff9a', alpha: 0.9 });
      if (this.time > this.nextSpark) {
        this.nextSpark = this.time + 0.16;
        this.effects.glimmer(x, y);
      }
    }
    if (this.raging) {
      const pulse = Math.sin(this.time * 14);
      particles.draw({ shape: Shape.Glow, flat: true, x, y, z: floor + 0.027, size: 1.15 + pulse * 0.12, color: '#ff3a20', alpha: 0.95 * fade });
      if (this.time > this.nextSpark) {
        this.nextSpark = this.time + 0.075;
        this.puffs++;
        this.effects.steam(x, y, this.height * 0.72, this.puffs % 2 ? 1 : -1);
      }
    } else if (this.has(Flag.Pumped)) {
      // Sparks fly up around them for as long as it lasts.
      const pulse = Math.sin(this.time * 10);
      particles.draw({ shape: Shape.Glow, flat: true, x, y, z: floor + 0.027, size: 1.1 + pulse * 0.1, color: '#c06bff', alpha: 0.95 * fade });
      if (this.time > this.nextSpark) {
        this.nextSpark = this.time + 0.09;
        this.effects.spark(x, y, floor);
      }
    }
    this.gas.left -= dt;
    if (this.gas.left > 0 && speed > 3) for (let i = 0; i < 2; i++) this.effects.fumes(x - this.dx * 0.03 * i, y - this.dy * 0.03 * i, Math.atan2(this.dy, this.dx), true, this.gas.color, dt * 1.4);
    this.drilling -= dt;
    if (this.drilling > 0 && speed > 3) for (const back of [0, 0.12]) this.effects.thread(x - this.dx * back * 0.25, y - this.dy * back * 0.25, Math.atan2(this.dy, this.dx), (this.time - back * 0.25) * 27, 0.62);
    if (this.stage) {
      // A dance floor that changes its color on every beat.
      const color = DISCO[Math.floor(this.time * 2) % DISCO.length];
      particles.draw({ shape: Shape.Area, flat: true, param: 0.03, x, y, z: floor + 0.028, size: this.stage, color, alpha: 0.5 * fade });
      particles.draw({ shape: Shape.Dashes, flat: true, param: 0.05, x, y, z: floor + 0.031, size: this.stage, color: '#ffffff', alpha: 0.8 * fade });
    }
    if (this.has(Flag.Hacked)) {
      // Zeros and ones go around and around.
      for (let i = 0; i < 6; i++) {
        const turn = this.time * 3.2 + (i / 6) * Math.PI * 2;
        particles.draw({ shape: Shape.Digit, param: i % 2, x: x + Math.cos(turn) * 0.52 * this.size, y: y + Math.sin(turn) * 0.34 * this.size, z: floor + 0.62 * this.size, size: 0.13, color: '#4dff9a', alpha: fade });
      }
    }
    if (this.has(Flag.Stunned)) {
      for (const offset of [0, 2.1, 4.2]) {
        const turn = this.time * 5 + offset;
        particles.draw({ shape: Shape.Twinkle, x: x + Math.cos(turn) * 0.34, y: y + Math.sin(turn) * 0.2, z: this.height + 0.12, size: 0.15, color: '#ffd84a' });
      }
    }
    if (this.has(Flag.Burning) && this.time > this.nextFlame) {
      this.nextFlame = this.time + 0.07;
      this.effects.flame(x, y);
    }
    if (this.has(Flag.Poisoned) && this.time > this.nextFlame) {
      this.nextFlame = this.time + 0.1;
      this.effects.fizz(x, y);
    }
    if (this.has(Flag.Smoked) && this.time > this.nextFlame) {
      this.nextFlame = this.time + 0.12;
      this.effects.cough(x, y);
    }
    if (this.has(Flag.Hasted) && speed > 1.2 && !this.hop && !hidden) {
      // Streaks behind the feet and the shoulders.
      const turn = Math.atan2(this.dy, this.dx);
      const length = 0.55 + Math.sin(this.time * 31) * 0.1;
      for (const [off, z] of [[0.2, 0.1], [-0.2, 0.1], [0.27, 0.8], [-0.27, 0.8]]) {
        const [cx, cy] = [x - Math.cos(turn) * (length + 0.12) - Math.sin(turn) * off, y - Math.sin(turn) * (length + 0.12) + Math.cos(turn) * off];
        particles.draw({ shape: Shape.Trail, flat: true, x: cx, y: cy, z: floor + z * this.size, size: 0.09, stretch: length / 0.09, turn, color: '#ffffff', alpha: 0.75 * fade });
      }
    }
    if (this.boarding) {
      const turn = Math.atan2(this.dy, this.dx);
      if (speed > 1.2) this.effects.powder(x, y, turn, dt);
      if (speed > 1.2 && this.time > this.nextDust) {
        this.nextDust = this.time + 0.035;
        this.effects.groove(x - Math.cos(turn) * 0.5, y - Math.sin(turn) * 0.5, turn);
      }
      if (this.time > this.nextFlake) {
        this.nextFlake = this.time + 0.07;
        this.effects.flake(x, y);
      }
    } else if (speed > 1.2 && !this.hop && !hidden && this.time > this.nextDust) {
      this.nextDust = this.time + (this.has(Flag.Hasted) ? 0.06 : 0.17);
      this.effects.dust(x - this.dx * 0.1, y - this.dy * 0.1, this.has(Flag.Hasted) ? '#ffffff' : this.dust);
    }
  }

  dispose(): void {
    this.character.dispose();
    this.plate.remove();
  }
}
