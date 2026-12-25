// One match on your screen. It takes the pictures the server sends 30 times per
// second and turns them into something smooth, loud and fun. It works the same
// for online matches and for matches against bots.

import { Group, type Mesh, type MeshBasicMaterial } from 'three';
import { findFighter } from '../../../shared/brawlers/_dummy.ts';
import { template } from '../../../shared/brawlers/_template.ts';
import type { Ability, BrawlerDef, Bullet, GadgetAbility, Look, Pool, PunchAbility, SummonAbility } from '../../../shared/brawlers/types.ts';
import { DIGGING, DT, FIRE_BUFFER, MAX_AMMO, TICK_RATE } from '../../../shared/config.ts';
import { withKit } from '../../../shared/kit.ts';
import { dress } from '../../../shared/skins.ts';
import { buildDrawing } from '../../../shared/maps/drawn.ts';
import { findMap, MAPS } from '../../../shared/maps/index.ts';
import type { GameMap, Rail } from '../../../shared/maps/types.ts';
import { clamp, distance, distanceToSegment, toDeg, toRad } from '../../../shared/math.ts';
import { findMode, MODES } from '../../../shared/modes/index.ts';
import type { ModeDef, ModeState } from '../../../shared/modes/types.ts';
import {
  type ClientMessage,
  EMOTES,
  Flag,
  type MatchResults,
  type MatchView,
  type Snapshot,
  type WirePickup,
  type WirePool,
  type WireStructure,
} from '../../../shared/protocol.ts';
import type { GameEvent, Source } from '../../../shared/sim/events.ts';
import { volleyOf } from '../../../shared/sim/abilities.ts';
import { abilityOf, isSuper, type Part, type Slot } from '../../../shared/sim/fighter.ts';
import { PAD_REACH, TRAIN, trainOn } from '../../../shared/sim/machines.ts';
import { blocksShots, Tile } from '../../../shared/sim/grid.ts';
import { spotAt, throwTime } from '../../../shared/sim/world.ts';
import { buzz } from '../buzz.ts';
import { modeGoal, modeName, ordinal, playerName, shoutOf, t } from '../lang/index.ts';
import { LONGEST, TINY } from '../net/link.ts';
import { type Sound, type SoundName, soundOf } from '../sound.ts';
import { el, icon } from '../ui/dom.ts';
import { Hud, type PracticePanel } from '../ui/hud.ts';
import { AimView } from '../view/aim.ts';
import { Arena } from '../view/arena.ts';
import { Batch } from '../view/batch.ts';
import { Character, forgetModel } from '../view/character.ts';
import { Effects, hackDelay } from '../view/effects.ts';
import { FighterView, LEAN, SIZE } from '../view/fighter.ts';
import { flyingThing } from '../view/flying.ts';
import { projectileShape } from '../view/looks/items.ts';
import { Particles, Shape } from '../view/particles.ts';
import { type Plate, Plates } from '../view/plates.ts';
import { Pointers } from '../view/pointers.ts';
import type { Portraits } from '../view/portraits.ts';
import { darker, FAR, withDetail } from '../view/sculpt.ts';
import { type Screen, Stage } from '../view/stage.ts';
import { PORTAL_COLORS, TEAM_COLORS, THEMES } from '../view/themes.ts';
import { boxModel, BRICK, chillModel, engineModel, helperModel, houseModel, houseSign, padModel, portalModel, powerModel, safeModel, scooterModel, shipModel, SIGN, signalModel, snowboardModel, snowmanModel, starModel, tractorModel, TRAIN_PARTS, wagonModel, wallModel } from '../view/things.ts';
import { autoAim, type Target } from './autoaim.ts';
import { Clock } from './clock.ts';
import { Controls, type Request } from './controls.ts';
import { type Body, bulletOf, Flights, isJump, poolOf, type Prey, throwOf } from './flights.ts';
import { Self } from './self.ts';
import { Track } from './track.ts';

/** How far from the middle a shot touches a box, a helper, a house, a safe and a wall. */
const BULK = [0.5, 0.45, 0.75, 0.8, 0.56];

/** How high somebody stands on top of a wall. */
const WALL_TOP = 0.95;

/** How many seconds you keep looking at the target. */
const looksFor = (ability: Ability): number =>
  ability.kind === 'shoot' ? 0.35 + ((ability.bursts ?? 1) - 1) * (ability.burstDelay ?? 0.1) : 0.35 + ((ability.kind === 'throw' && ability.shake) || 0);

/** Seconds without a hit until the counter of the training ground starts again. */
const SPREE = 3;

/** Somebody who came to help. */
const helperBody = (def: BrawlerDef, look: Look): Character => new Character({ ...def, id: `${def.id} helper`, look }, { shadow: true, outline: 0.02, detail: FAR * 0.7 });

/** Puts the sign onto the board of a house that looks at the camera. */
function placeSign(sign: Mesh, x: number, y: number, side: number, size: number): void {
  sign.rotation.set(SIGN.tilt, side === 1 ? 0 : Math.PI, 0, 'YXZ');
  sign.position.set(x, SIGN.height * size, y + SIGN.front * size * side);
  sign.scale.setScalar(size);
}

/** A box or helper on screen. */
interface ThingView {
  wire: WireStructure;
  track: Track;
  plate: Plate;
  hurt: number;
  color: string;
  /** Helpers that are people. */
  body?: Character;
  /** The sign of a house. */
  sign?: Mesh;
  age: number;
  /** Still climbs out of the ground. */
  buried: boolean;
  /** For a block of a wall: the tile that comes back when it is gone. */
  floor?: number;
}

interface PickupView {
  wire: WirePickup;
  age: number;
}

/** Damage numbers of one message, added up per target. */
interface Tally {
  x: number;
  y: number;
  dealt: number;
  taken: number;
  healed: number;
}

export interface GameOptions {
  screen: Screen;
  sound: Sound;
  portraits: Portraits;
  match: MatchView;
  send(message: ClientMessage): void;
  /** The first pictures are drawn. */
  ready(): void;
  leave(): void;
  /** Take the whole screen of the phone. */
  fill(): void;
  /** What you can change on the training ground. */
  practice?: PracticePanel;
  /** For a match on this device: seconds since its last step, so both take the next one at the same moment. */
  phase?: number;
}

export class Game {
  readonly node = el('div', { class: 'match' });
  readonly match: MatchView;
  private readonly options: GameOptions;
  private readonly mode: ModeDef;
  private readonly map: GameMap;
  private readonly stage: Stage;
  private readonly arena: Arena;
  private readonly particles = new Particles();
  private readonly effects = new Effects(this.particles);
  private readonly plates: Plates;
  private readonly pointers: Pointers;
  private readonly hud: Hud;
  private readonly controls: Controls;
  private readonly aimView: AimView;
  private readonly flights: Flights;
  private readonly self: Self;
  private readonly clock = new Clock();
  private readonly fighters: FighterView[];
  private readonly me: FighterView;
  private readonly models = new Group();
  private readonly batches = new Map<string, Batch>();

  private readonly things = new Map<number, ThingView>();
  private pickups: PickupView[] = [];
  private readonly pools = new Map<number, WirePool>();
  private readonly ball: { track: Track; holder: number; roll: number; x: number; y: number } | null;

  private now = performance.now() / 1000;
  /** Seconds since your last step. Below zero when you took it early. */
  private waiting = 0;
  private stepping = false;
  private started = false;
  private counted = 4;
  /** Pictures drawn so far, up to the moment when we tell the others that we are here. */
  private drawn = 0;
  private results: MatchResults | null = null;
  private wanted: { slot: Slot; angle: number; distance: number; since: number } | null = null;
  /** After attacking you keep looking at the target for a moment. */
  private look = { degrees: 0, until: 0 };
  /** Attacks shown right away, before the server said they happened. */
  private readonly early: Record<Slot, number[]> = { 0: [], 1: [], 4: [] };
  /** When you saw your own punches that the room did not tell about yet. */
  private swung: number[] = [];
  /** You, for shots of others that may hit you. */
  private readonly myself: Prey = { you: true, bodies: () => (this.self.free && this.me.touchable ? [this.me] : []) };
  /** Everything that your own shots can hit. */
  private readonly others: Prey = { you: false, bodies: () => this.standing };
  private standing: Body[] = [];
  /** When somebody whose attack keeps coming was heard for the last time. */
  private readonly heard = new WeakMap<FighterView, number>();
  private nextShot = 0;
  private knockedBy: number = -1;
  private diedAt = 0;
  private watching: FighterView | null = null;
  /** Who is knocked out right now, also those we cannot see. */
  private readonly down = new Set<number>();
  private wasReady = false;
  /** Seconds since the gadget started to recharge. */
  private rested = 0;
  private numbers = new Map<number, Tally>();
  /** On the training ground: what you did without a longer break. */
  private spree = { damage: 0, since: 0, last: -9 };
  /** Pixels per tile that the page knows about. */
  private tile = 0;
  /** Players still in, in a match without teams. */
  private left = 0;

  private coding: { view: FighterView; left: number; seconds: number; reach: number }[] = [];
  private later: { left: number; run: () => void }[] = [];
  /** When the next warning about our safe can come. */
  private nextAlarm = 0;
  /** When each jump pad threw somebody the last time. */
  private readonly sprung = new Map<number, number>();
  /** Rails with a train that is about to come. */
  private readonly whistling = new Set<number>();
  private nextChug = 0;
  /** The circle in the middle that somebody has to hold. */
  private zone: ModeState['zone'];

  constructor(options: GameOptions) {
    const { match, screen } = options;
    this.options = options;
    this.match = match;
    this.waiting = options.phase ?? 0;
    this.mode = findMode(match.mode) ?? MODES[0];
    const map = match.drawn ? buildDrawing(match.drawn) : (findMap(match.map) ?? MAPS[0]);
    this.map = map;
    const theme = THEMES[map.theme];
    const myTeam = match.players[match.you].team;
    const side = this.mode.teams && myTeam === 1 ? -1 : 1;

    this.stage = new Stage(screen, theme, map, side === -1);
    this.arena = new Arena(map, match.broken, myTeam);
    this.stage.add(this.arena.root, this.models, this.particles.mesh);
    this.plates = new Plates(this.stage);
    this.pointers = new Pointers(this.stage, options.screen);
    this.flights = new Flights(this.arena.grid, this.models, this.particles);
    this.flights.side = this.stage.side;
    this.flights.onSplash = (x, y, radius, color) => {
      this.effects.splat(x, y, radius, color);
      this.noise('thud', x, y, 0.35 + radius * 0.25);
    };
    this.flights.onTouch = (x, y, size, color) => {
      this.effects.splash(x, y, size, color);
      this.noise('thud', x, y, 0.6);
    };
    this.aimView = new AimView(this.arena.grid, this.particles);
    this.stage.add(this.aimView.mesh);

    this.fighters = match.players.map((player) => {
      const relation = player.id === match.you ? 'me' : player.team === myTeam ? 'mate' : 'enemy';
      const def = dress(withKit(findFighter(player.brawler) ?? template, player), player.skin);
      const view = new FighterView({
        player,
        def,
        relation,
        plate: this.plates.add(playerName(player), relation, def.ammo ?? MAX_AMMO),
        particles: this.particles,
        effects: this.effects,
        dust: theme.speckle[1],
        side,
      });
      this.stage.add(view.character.root);
      return view;
    });
    this.me = this.fighters[match.you];
    this.self = new Self(this.arena.grid, this.magazine);
    this.ball = map.goals[0].length > 0 ? { track: new Track(), holder: -1, roll: 0, x: map.center.x, y: map.center.y } : null;

    this.controls = new Controls({
      side,
      toGround: (x, y) => this.stage.toGround(x, y),
      me: () => this.me,
      logo: this.me.def.gadget?.logo,
      gadgetReady: () => this.started && !this.results && this.me.alive && this.self.gadgetReady,
      superReady: () => this.self.charge >= 1 && this.self.hacked <= 0 && this.me.alive,
      refused: () => this.options.sound.play('empty'),
      stream: () => this.stream,
      onAttack: (request) => this.attack(request),
    });
    this.flights.prepare(this.fighters.map((view) => view.def));
    // The first helper would stop the picture for a moment, so make one now.
    for (const { def } of this.fighters) for (const ability of [def.super, def.gadget]) if (ability?.kind === 'summon' && (ability.body || ability.decoy)) helperBody(def, ability.body ?? def.look).dispose();
    this.flights.climbers = () => this.fighters.filter((view) => view.present && view.floor > 0);
    this.hud = new Hud({
      match,
      portraits: options.portraits,
      leave: () => options.leave(),
      done: () => options.send({ t: 'exit' }),
      fill: () => options.fill(),
      emote: (e) => options.send({ t: 'emote', e }),
      onHold: (mine) => options.sound.play(mine ? 'ready' : 'alarm'),
      practice: options.practice,
    });
    this.node.append(this.plates.layer, this.pointers.layer, this.controls.node, this.hud.node);
    if (!this.controls.touch) {
      const keys = [['W A S D', t('move')], [t('Click'), t('attack')], ['E', t('super')], ...(this.me.def.gadget ? [['F', t('gadget')]] : [])];
      const hint = el('div', { class: 'keys' }, ...keys.map(([key, what]) => el('span', {}, el('kbd', { text: key }), what)));
      this.node.append(hint);
      setTimeout(() => hint.remove(), 11000);
    }
    // On a phone your thumbs cover the lower corners, so nobody should stand there.
    if (this.controls.touch) this.stage.overlook = { side: 6, near: 3.4 };
    this.stage.follow(map.center.x, map.center.y, 0, true);
    this.stage.warm();
  }

  // ------------------------------------------------------ from the server

  /** `behind`: only for matches on this device, see `Link`. */
  receive(s: Snapshot, behind?: number): void {
    if (behind === undefined) this.clock.push(s.k, performance.now() / 1000);
    else this.clock.push(s.k, this.now - behind, true);
    const seen = new Set<number>();
    for (const wire of s.f) {
      const view = this.fighters[wire[0]];
      if (!view) continue;
      seen.add(wire[0]);
      view.learn(s.k, wire);
      if (view === this.me) this.self.update(s.k, wire[1] / 100, wire[2] / 100, wire[3], s.a, s.me);
    }
    for (const view of this.fighters) if (!seen.has(view.player.id)) view.seen = false;

    if (s.s) this.learnThings(s.s, s.k);
    if (s.p) {
      const known = new Map(this.pickups.map((p) => [p.wire[0], p]));
      this.pickups = s.p.map((wire) => known.get(wire[0]) ?? { wire, age: 0 });
    }
    if (s.z) {
      const left = new Set(s.z.map(([id]) => id));
      for (const [id, owner, src, x, y, until] of this.pools.values()) {
        // Gone before its time: somebody stepped on it.
        if (left.has(id) || until <= s.k + 6 || !poolOf(this.fighters[owner].def, src)?.burns) continue;
        this.effects.crumble(x / 100, y / 100, ['#ff8a2b', '#ffd23f']);
        this.noise('blaze', x / 100, y / 100, 0.5);
      }
      this.pools.clear();
      for (const pool of s.z) this.pools.set(pool[0], pool);
    }
    if (s.b && this.ball) {
      this.ball.track.push(s.k, s.b[0] / 100, s.b[1] / 100, 0);
      this.ball.holder = s.b[2];
    }
    if (s.m) {
      this.hud.state(s.m);
      this.left = s.m.score[0];
      this.arena.setSafeZone(s.m.safe);
      this.zone = s.m.zone;
    }
    for (const event of s.e ?? []) this.react(event);
    this.showNumbers();
  }

  /** Code screens around everybody who types right now. */
  private drawCoding(dt: number): void {
    this.coding = this.coding.filter((typing) => {
      typing.left -= dt;
      const { view, left, seconds, reach } = typing;
      if (left <= 0 || !view.alive || !view.hands()) return false;
      this.effects.coding(view.x, view.y, this.stage.side, 1 - left / seconds, seconds, dt, reach);
      return true;
    });
  }

  /** The super of somebody turns off all supers and gadgets of the others. */
  private onHack(by: FighterView): void {
    const { team } = by.player;
    // The wave needs a moment to get to everybody.
    const { x, y } = by.present ? by : this.me;
    const { super: ability } = by.def;
    this.effects.hack(x, y, ability.kind === 'buff' ? (ability.hack?.stun?.radius ?? 0) : 0);
    this.stage.bump(0.5);
    this.noise('hack', x, y);
    for (const view of this.fighters) {
      if (!view.present || !view.alive || view.player.team === team) continue;
      this.soon(hackDelay(distance(x, y, view.x, view.y)), () => {
        if (!view.present || !view.alive) return;
        this.effects.hacked(view.x, view.y);
        view.flicker();
        view.plate.say('🚫');
      });
    }
    if (this.me.player.team === team) this.hud.say(t('Enemies hacked!'), { tone: 'gold', seconds: 1.2 });
    else if (this.me.alive) {
      this.hud.say(t('Hacked!'), { tone: 'bad', small: t('No supers and no gadgets'), seconds: 1.8 });
      this.hud.codeRain();
    }
  }

  /** Does something a bit later, but only while this match is on the screen. */
  private soon(seconds: number, run: () => void): void {
    this.later.push({ left: seconds, run });
  }

  private learnThings(wires: WireStructure[], step: number): void {
    const present = new Set(wires.map((w) => w[0]));
    for (const w of wires) if (w[6] & Flag.Alive) this.down.delete(w[0]);
    for (const [id, thing] of this.things) {
      if (present.has(id)) continue;
      const spot = thing.track.newest;
      if (thing.wire[1] === 4) this.tearDown(thing);
      else if (spot && thing.wire[1] === 3) this.blowUp(spot.x, spot.y);
      else if (spot && thing.wire[1]) this.effects.sparkle(spot.x, spot.y, thing.color, 8);
      this.forget(thing);
      this.things.delete(id);
    }
    let built = false;
    for (const wire of wires) {
      const [id, kind, team, x, y, hp, maxHp, facing, owner] = wire;
      let thing = this.things.get(id);
      if (!thing) {
        const relation = kind && team === this.me.player.team ? 'mate' : 'enemy';
        const ability = this.makerOf(wire);
        const color = ability?.color ?? '#ffffff';
        // A balloon that looks like somebody has their name, too.
        const twin = ability?.decoy ? this.fighters[owner] : null;
        thing = { wire, track: new Track(), plate: this.plates.add(twin && playerName(twin.player), twin && twin.relation !== 'enemy' ? 'mate' : relation), hurt: 0, color, age: 0, buried: kind === 1 && !!ability?.digs };
        if (ability && kind) this.dress(thing, this.fighters[owner].def, ability);
        if (!twin) thing.plate.node.classList.add(kind === 0 ? 'box' : kind === 3 ? 'vault' : 'helper');
        thing.track.push(step - 1, x / 100, y / 100, facing);
        this.things.set(id, thing);
        if (kind === 4) {
          thing.floor = this.arena.block(x / 100, y / 100);
          for (let i = 0; i < 4; i++) this.effects.dust(x / 100, y / 100, '#e8d8c0');
          if (!built) this.noise('build', x / 100, y / 100);
          built = true;
        } else if (thing.buried) {
          this.effects.crack(x / 100, y / 100);
          this.noise('dig', x / 100, y / 100);
        } else if (twin) this.effects.poof(x / 100, y / 100);
        else if (kind && kind !== 3) this.effects.arrive(x / 100, y / 100, color);
      }
      thing.wire = wire;
      thing.track.push(step, x / 100, y / 100, facing);
      thing.plate.set({ hp, maxHp });
    }
  }

  /** What made this helper, house or wall. Nothing for a box or a safe. */
  private makerOf([, kind, , , , , , , owner, src]: WireStructure): SummonAbility | undefined {
    const def = kind === 0 || kind === 3 ? undefined : this.fighters[owner]?.def;
    const ability = def && abilityOf(def, src);
    return ability?.kind === 'summon' ? ability : undefined;
  }

  /** One block of a wall falls apart. */
  private tearDown({ wire, floor }: ThingView): void {
    const [x, y] = [wire[3] / 100, wire[4] / 100];
    if (floor !== undefined) this.arena.unblock(x, y, floor);
    this.effects.crumble(x, y, [BRICK, darker(BRICK, 0.2)]);
    this.noise('crumble', x, y, 0.7);
  }

  /** The end of a safe: coins everywhere. */
  private blowUp(x: number, y: number): void {
    const { effects } = this;
    effects.boom(x, y, 3.2, '#ffc93c');
    effects.crumble(x, y, ['#7c88a6', '#3b425a', '#ffc93c']);
    effects.stars(26, x, y, '#ffd23f');
    this.stage.bump(1);
    this.noise('boom', x, y, 2);
  }

  /** Makes the model of a helper who is a person, or the sign of a house. */
  private dress(thing: ThingView, def: BrawlerDef, ability: SummonAbility): void {
    if (thing.wire[1] === 2) {
      thing.sign = houseSign(ability.house?.sign ?? '', ability.color);
      this.models.add(thing.sign);
    } else if (ability.body || ability.decoy) {
      thing.body = helperBody(def, ability.body ?? def.look);
      thing.body.lean(-LEAN * this.stage.side);
      thing.body.root.scale.setScalar(SIZE * (ability.size ?? (ability.decoy ? def.size : undefined) ?? 1));
      this.models.add(thing.body.root);
    }
  }

  private forget(thing: ThingView): void {
    thing.plate.remove();
    thing.body?.dispose();
    if (!thing.sign) return;
    const material = thing.sign.material as MeshBasicMaterial;
    thing.sign.removeFromParent();
    thing.sign.geometry.dispose();
    material.map?.dispose();
    material.dispose();
  }

  finish(results: MatchResults): void {
    this.results = results;
    this.controls.letGo();
    this.aimView.hide();
    this.hud.comeback('');
    this.hud.watching(null);
    const { winner } = results;
    const mine = this.me.player.team === winner;
    for (const view of this.fighters) view.cheering = winner >= 0 && view.player.team === winner;
    if (this.mode.teams) {
      this.hud.say(t(winner < 0 ? 'Draw!' : mine ? 'Victory!' : 'Defeat'), { tone: winner < 0 ? 'plain' : mine ? 'gold' : 'bad', seconds: Infinity });
    } else {
      const place = results.rows[results.you].place;
      this.hud.say(place === 1 ? t('You won!') : t('{place} place', { place: ordinal(place) }), { tone: place === 1 ? 'gold' : 'plain', seconds: Infinity });
    }
    const happy = mine || (!this.mode.teams && results.rows[results.you].place <= (this.mode.group ? 2 : 3));
    this.options.sound.play(happy ? 'win' : 'lose');
    if (happy) {
      for (const delay of [0, 500, 1000]) setTimeout(() => this.effects.confetti(this.me.x, this.me.y, 34), delay);
    }
  }

  /** The phone took its bars back. Shows a button that gives us the whole screen again. */
  offerScreen(show: boolean): void {
    this.hud.offerScreen(show);
  }

  /** The connection was gone for a while and is back. */
  reconnected(): void {
    this.self.restart();
    this.hud.online(true);
  }

  lostConnection(): void {
    this.hud.online(false);
    this.controls.letGo();
  }

  // ------------------------------------------------------------- attacking

  /** How many attacks you carry. */
  private get magazine(): number {
    return this.me.def.ammo ?? MAX_AMMO;
  }

  /** Seconds between two attacks of somebody who keeps shooting while the button is held. 0 for everybody else. */
  private get stream(): number {
    const { attack } = this.me.def;
    return attack.kind === 'shoot' && attack.stream && !this.hasBall ? (attack.cooldown ?? 0.45) : 0;
  }

  /** Your own attacks that you saw already, but the room did not tell about yet. */
  private unanswered(slot: Slot): number[] {
    const list = this.early[slot];
    while (list.length > 0 && this.now - list[0] > 0.6) list.shift();
    return list;
  }

  private get hasBall(): boolean {
    return this.me.has(Flag.HasBall);
  }

  private partOf(slot: Slot): Part {
    if (slot === 1) return this.self.upcoming;
    if (slot === 4) return 4;
    // Chance decides, and the room knows best.
    if (this.me.def.random) return this.me.has(Flag.Second) ? 3 : 0;
    // What you just did yourself is not in the news from the room yet.
    const waiting = this.unanswered(0).length % 2 === 1;
    return this.me.def.secondAttack && this.me.has(Flag.Second) !== waiting ? 3 : 0;
  }

  private abilityOf(slot: Slot): Ability {
    return abilityOf(this.me.def, this.partOf(slot));
  }

  /** Seconds that your own screen is ahead: what you did in this time is still on its way to the room. */
  private get lead(): number {
    return clamp(this.self.lead * DT + this.waiting, 0, 0.35);
  }

  private attack({ slot, aim }: Request): void {
    if (!this.me.alive || !this.started || this.results) return;
    const ability = this.abilityOf(slot);
    let shot: { angle: number; distance: number };
    if (!aim) shot = this.pickTarget(ability);
    else {
      const range = 'range' in ability ? ability.range : 0;
      shot = { angle: aim.angle, distance: aim.tiles ?? (aim.share ?? 1) * range };
    }
    if (slot === 4 && !this.self.gadgetReady) return;
    this.wanted = { slot, ...shot, since: this.now };
    if (slot === 0 && this.self.ammo < 1 && !this.hasBall && !this.stream) {
      this.options.sound.play('empty');
      this.me.plate.refuse();
    }
    // Don't wait for the next step: it leaves right now, and that step is taken early.
    if (!this.stepping && this.waiting >= 0 && !this.tooSoon) {
      this.waiting -= DT;
      this.step();
    }
  }

  /** You pressed a moment before the last attack was over. Then the next one goes as soon as it can. */
  private get tooSoon(): boolean {
    const { wanted } = this;
    return wanted !== null && wanted.slot !== 4 && !this.stream && this.now < this.nextShot && this.nextShot < wanted.since + FIRE_BUFFER;
  }

  /** What belongs to an ability besides the movement: something in the hands, and a shout. */
  private perform(view: FighterView, ability: Ability, angle: number): void {
    this.flights.hold(ability, () => view.hands(), toRad(angle));
    if (ability.kind === 'buff' && ability.hack) {
      this.coding.push({ view, left: ability.hack.typing, seconds: ability.hack.typing, reach: ability.hack.stun?.radius ?? 0 });
      this.noise('typing', view.x, view.y);
    }
    if (ability.kind === 'throw' && ability.inflates) this.noise('inflate', view.x, view.y);
    if (ability.kind === 'buff' && ability.hides && view.present) {
      this.effects.vanish(view.x, view.y, ability.color);
      if (!ability.says) this.noise('toot', view.x, view.y, 0.7);
      this.noise('vanish', view.x, view.y);
    }
    if (ability.kind === 'buff' && ability.ride?.as === 'cargo ship' && view.present) {
      this.noise('horn', view.x, view.y);
      if (view === this.me) this.stage.bump(0.4);
    }
    if (ability.kind === 'buff' && ability.rage && view.present) {
      this.effects.rage(view.x, view.y);
      this.noise('rage', view.x, view.y);
      if (view === this.me) this.stage.bump(0.45);
    }
    if (ability.kind === 'shoot' && ability.look.shape === 'flame' && view.present) {
      this.noise('blaze', view.x, view.y);
      if (view === this.me) this.stage.bump(0.4);
    }
    if (ability.kind === 'buff' && ability.sends && view.present) {
      const mates = this.fighters.filter((mate) => mate !== view && mate.present && mate.player.team === view.player.team && distance(mate.x, mate.y, view.x, view.y) <= (ability.radius ?? 0));
      this.flights.send(ability.sends, view, ability.radius ?? 2, mates.map((mate) => () => mate));
    }
    const shout = shoutOf(view.def, ability);
    if (!shout || !view.present || Math.random() * 100 >= (ability.shoutsOften ?? 100)) return;
    if (view.plate.shout(shout)) this.noise('shout', view.x, view.y, ability === view.def.attack || ability === view.def.secondAttack ? 0.5 : 1);
  }

  private pickTarget(ability: Ability): { angle: number; distance: number } {
    const facing = toDeg(this.me.heading);
    if (this.hasBall) {
      // Shoot at the other goal when it is close, otherwise kick straight ahead.
      const goal = this.map.goals[1 - this.me.player.team];
      const middle = goal[Math.floor(goal.length / 2)];
      if (middle && distance(this.me.x, this.me.y, middle.x, middle.y) < 11) {
        return { angle: (toDeg(Math.atan2(middle.y - this.me.y, middle.x - this.me.x)) + 360) % 360, distance: 9 };
      }
      return { angle: (facing + 360) % 360, distance: 9 };
    }
    return autoAim({ x: this.me.x, y: this.me.y, facing: (facing + 360) % 360 }, ability, this.targets(), this.arena.grid);
  }

  private targets(): Target[] {
    const list: Target[] = [];
    for (const view of this.fighters) {
      if (view.relation === 'enemy' && view.present && !view.has(Flag.Immune)) list.push({ x: view.x, y: view.y, dx: view.dx, dy: view.dy });
    }
    for (const { wire, track } of this.things.values()) {
      if (wire[1] && wire[2] === this.me.player.team) continue;
      const spot = track.newest;
      if (spot) list.push({ x: spot.x, y: spot.y, dx: 0, dy: 0, minor: wire[1] === 0 || wire[1] === 4 });
    }
    return list;
  }

  /** One game step of input: walk on your own screen right away and tell the server. */
  private step(): void {
    this.stepping = true;
    this.controls.repeat(this.now);
    this.stepping = false;
    const move = this.started && !this.results ? this.controls.move : -1;
    if (!this.me.alive || this.results) {
      this.wanted = null;
      return;
    }
    if (!this.wanted || this.tooSoon) {
      this.options.send({ t: 'in', c: [[this.self.walk(move), move]] });
      return;
    }
    const { slot } = this.wanted;
    // The same numbers that the room gets, so both work out the same place.
    const angle = Math.round(this.wanted.angle * 10) % 3600;
    const away = clamp(Math.round(this.wanted.distance * 100), 0, 5000);
    this.wanted = null;
    const { gadget } = this.me.def;
    const works = slot === 4 && gadget !== undefined && this.self.gadgetReady;
    const from = { x: this.self.x, y: this.self.y };
    const seq = this.self.walk(move, works ? { gadget, angle: angle / 10, away: away / 100 } : undefined);
    this.options.send({ t: 'in', c: [[seq, move, slot, angle, away]] });
    if (works) this.showGadget(gadget, angle / 10, away / 100, from);
    else if (slot !== 4) this.showEarly(slot, angle / 10, away / 100);
  }

  /** Your own gadget works the moment you press. `from` is where you were just now. */
  private showGadget(gadget: GadgetAbility, angle: number, away: number, from: { x: number; y: number }): void {
    this.early[4].push(this.now);
    this.controls.answer(4);
    buzz('gadget');
    if (gadget.kind !== 'buff') {
      this.look = { degrees: angle, until: this.now + looksFor(gadget) };
      this.nextShot = Math.max(this.nextShot, this.now + (gadget.cooldown ?? 0.45));
    } else if (gadget.cooldown) this.nextShot = this.now + gadget.cooldown;
    this.me.act(gadget);
    this.perform(this.me, gadget, angle);
    this.options.sound.play(soundOf(gadget));
    if (gadget.kind === 'dash' && gadget.teleport) this.showPort(this.me, gadget, from, { x: this.self.atX, y: this.self.atY });
    this.launch(gadget, 4, angle, away);
  }

  /** Gone here, there again over there. */
  private showPort(view: FighterView, ability: Ability, from: { x: number; y: number }, to: { x: number; y: number }): void {
    const { effects } = this;
    if (ability.kind === 'buff') effects.undo(from.x, from.y, to.x, to.y);
    else {
      const color = 'color' in ability ? ability.color : view.color;
      effects.vanish(from.x, from.y, color);
      effects.arrive(to.x, to.y, color);
    }
  }

  /** Shows your own attack without waiting for the server, when it will surely work. */
  private showEarly(slot: 0 | 1, angle: number, away: number): void {
    const part = this.partOf(slot);
    const ability = abilityOf(this.me.def, part);
    const loaded = slot === 1 ? this.self.charge >= 1 && this.self.hacked <= 0 : this.self.ammo >= 1;
    if (!this.self.free || !loaded || this.now < this.nextShot || this.hasBall) return;
    const rates = [this.me.def.super, this.me.def.gadget].map((help) => (help?.kind === 'buff' ? (help.pump?.rate ?? 0) : 0));
    const faster = this.me.has(Flag.Pumped) ? Math.max(...rates) / 100 : 0;
    this.nextShot = this.now + (ability.cooldown ?? 0.45) / (1 + faster);
    this.early[slot].push(this.now);
    this.look = { degrees: angle, until: this.now + looksFor(ability) };
    this.me.act(ability);
    if (ability.kind !== 'shoot' || !ability.stream) this.controls.answer(slot);
    if (slot === 1) buzz('super');
    this.perform(this.me, ability, angle);
    if (!this.goesOn(this.me, ability)) this.options.sound.play(slot === 1 ? 'super' : soundOf(ability));
    // Which one comes next is only known when the room says so.
    this.launch(ability, part, angle, away);
  }

  /** Your own shots, throws and punches leave the moment you let go. The room still decides what they hit. */
  private launch(ability: Ability, part: Part, angle: number, away: number): void {
    const { me, self, flights } = this;
    const { grid } = this.arena;
    const again = (n: number, delay: number, run: (n: number) => void) => {
      for (let i = 0; i < n; i++) {
        const go = () => me.alive && self.free && run(i);
        if (i === 0) go();
        else this.soon(i * delay, go);
      }
    };
    if (ability.kind === 'shoot') {
      const spec = bulletOf(me.def, part);
      // Nobody knows yet which ones go wrong.
      if (!spec || ability.misses) return;
      const special = me.def.super;
      const twice = special.kind === 'buff' && !!special.double && me.has(Flag.Riding);
      again(ability.bursts ?? 1, ability.burstDelay ?? 0.1, (n) => {
        for (const { x, y, angle: a, bend, reach } of volleyOf(grid, { x: self.atX, y: self.atY }, ability, angle, away, n, twice)) {
          flights.expect({ src: part, x, y, a, c: bend, r: reach }, spec, me.color, () => (me.alive ? me : null), this.others);
          this.flash(x, y, a, spec);
        }
        // The more it hurts, the harder it kicks back.
        const kick = clamp((ability.damage * (ability.bullets ?? 1)) / 2400, 0.12, 1);
        me.jolt(toRad(angle + 180), kick * 0.8);
        if (!ability.stream) this.stage.push(toRad(angle + 180), kick * 0.42);
      });
    } else if (ability.kind === 'throw' && !ability.shake) {
      const from = { x: self.atX, y: self.atY };
      const to = spotAt(grid, from, angle, Math.min(away, ability.range));
      flights.expectThrow(part, ability, me.color, from, to, throwTime(ability, distance(from.x, from.y, to.x, to.y)) * DT + this.lead);
    } else if (ability.kind === 'punch' && !ability.yell) {
      again(ability.hits ?? 1, ability.hitDelay ?? 0.12, () => {
        this.swung.push(this.now);
        const wild = (Math.random() * 2 - 1) * (ability.wild ?? 0);
        this.showSwing(me, ability, angle + wild);
      });
    }
  }

  /** A fist that swings, or whatever else hurts everybody close by. */
  private showSwing(view: FighterView, ability: PunchAbility, angle: number): void {
    const { effects } = this;
    const { range, color, style } = ability;
    const { x, y } = view === this.me ? view : (this.spotOf(view.player.id) ?? view);
    if (ability.yell) effects.scream(x, y, range, color);
    else if (style === 'confetti') effects.party(x, y, range);
    else if (style === 'glow') effects.shine(x, y, range, color);
    else if (style === 'grab') effects.pull(x, y, range, color);
    else if (style === 'stomp') effects.stomp(x, y, range, color);
    else if (style === 'spin') {
      effects.whirl(x, y, range, color, this.now * 9);
      this.noise('whoosh', x, y, 0.6);
    } else if (style === 'lightning') {
      effects.storm(x, y, range, this.stage.side);
      for (const other of this.fighters) if (other.present && other.player.team !== view.player.team && distance(other.x, other.y, x, y) < range + other.radius) effects.bolt(other.x, other.y, this.stage.side, 0.03);
    } else effects.swing(x, y, toRad(angle), range, toRad(ability.angle), color);
    if (ability.yell || (style && style !== 'spin')) this.stage.bump(0.6 * clamp(1.3 - distance(x, y, this.me.x, this.me.y) / 9, 0, 1));
  }

  /** The flash at the hand when a shot leaves. */
  private flash(x: number, y: number, angle: number, { look }: Bullet): void {
    const heading = toRad(angle);
    if (look.shape !== 'flame') this.effects.muzzle(x - Math.cos(heading) * 0.4, y - Math.sin(heading) * 0.4, heading, look.color);
  }

  /** Does this one come close to you? */
  private threatens({ x, y, a, r }: Extract<GameEvent, { t: 'shot' }>, spec: Bullet): boolean {
    const [heading, reach] = [toRad(a), r ?? spec.range];
    return distanceToSegment(this.me.x, this.me.y, x, y, x + Math.cos(heading) * reach, y + Math.sin(heading) * reach) < 2.4;
  }

  /** Does the last sound of this never-ending attack still cover this one? */
  private goesOn(view: FighterView, ability: Ability): boolean {
    if (ability.kind !== 'shoot' || !ability.stream) return false;
    if (this.now - (this.heard.get(view) ?? -9) < 0.36) return true;
    this.heard.set(view, this.now);
    return false;
  }

  // -------------------------------------------------- things that happened

  /** Louder when it is close, and from the side it comes from. */
  private noise(name: SoundName, x: number, y: number, volume = 1): void {
    const dx = (x - this.me.x) * this.stage.side;
    const away = distance(x, y, this.me.x, this.me.y);
    if (away > 17) return;
    this.options.sound.play(name, { volume: volume / (1 + (away / 7) ** 2), side: dx / 14 });
  }

  /** The helper who stands here, more or less. */
  private helperAt(x: number, y: number): Character | undefined {
    let best: Character | undefined;
    let closest = 1;
    for (const { body, track } of this.things.values()) {
      const spot = track.newest;
      if (!body || !spot) continue;
      const away = distance(x, y, spot.x, spot.y);
      if (away < closest) [closest, best] = [away, body];
    }
    return best;
  }

  private spotOf(id: number): { x: number; y: number } | null {
    const view = this.fighters[id];
    if (view) return view === this.me ? this.self : (view.track.newest ?? null);
    return this.things.get(id)?.track.newest ?? null;
  }

  private tally(id: number): Tally | null {
    let tally = this.numbers.get(id);
    if (!tally) {
      const spot = this.spotOf(id);
      if (!spot) return null;
      tally = { x: spot.x, y: spot.y, dealt: 0, taken: 0, healed: 0 };
      this.numbers.set(id, tally);
    }
    return tally;
  }

  private showNumbers(): void {
    for (const [id, { x, y, dealt, taken, healed }] of this.numbers) {
      if (dealt) this.plates.count(id, x, y, dealt, 'dealt');
      if (taken) this.plates.count(id, x, y, taken, 'taken');
      if (healed) this.plates.count(id, x, y, healed, 'heal');
    }
    this.numbers.clear();
  }

  /** The circle on the floor where somebody is about to come down, after `steps` steps. */
  private markLanding(view: FighterView, x: number, y: number, steps: number): void {
    const size = view.leaping?.radius ?? (view.leaping?.damage === 0 ? 0.6 : 1.5);
    const ring = { flat: true, x, y, color: view.color, life: steps * DT, solid: true } as const;
    this.particles.emit({ ...ring, shape: Shape.Dashes, param: 0.08, z: 0.04, size });
    if (view.leaping?.hunts) this.particles.emit({ ...ring, shape: Shape.Area, param: 0.02, z: 0.035, size: 0.2, grow: size });
  }

  private colorOf(def: BrawlerDef, slot: Source): string {
    const ability = abilityOf(def, slot);
    return 'look' in ability ? ability.look.color : ability.color;
  }

  private react(event: GameEvent): void {
    const { effects, stage } = this;
    switch (event.t) {
      case 'fire': {
        const view = this.fighters[event.id];
        const ability = abilityOf(view.def, event.slot);
        const slot = isSuper(event.slot) ? 1 : event.slot === 4 ? 4 : 0;
        if (isJump(ability)) view.leaping = ability;
        const shown = view === this.me && this.unanswered(slot).shift() !== undefined;
        if (shown) return;
        view.act(ability);
        this.perform(view, ability, event.a);
        const spot = this.spotOf(event.id);
        if (spot && !this.goesOn(view, ability)) this.noise(slot === 1 ? 'super' : soundOf(ability), spot.x, spot.y, view === this.me ? 1 : 0.75);
        if (view === this.me && (slot !== 4 || ability.kind !== 'buff')) this.look = { degrees: event.a, until: this.now + looksFor(ability) };
        return;
      }
      case 'swing': {
        const view = this.fighters[event.id];
        if (view === this.me) {
          this.swung = this.swung.filter((at) => this.now - at < 0.6);
          if (this.swung.shift() !== undefined) return;
        }
        const ability = abilityOf(view.def, event.slot);
        const spot = this.spotOf(event.id);
        if (spot && ability.kind === 'buff' && ability.dance) {
          effects.beat(spot.x, spot.y, ability.dance.radius);
          this.noise('beat', spot.x, spot.y, view === this.me ? 1 : 0.7);
        } else if (spot && ability.kind === 'punch') this.showSwing(view, ability, event.a);
        return;
      }
      case 'shot': {
        const view = this.fighters[event.by];
        const spec = bulletOf(view.def, event.src, event.bit === 1);
        if (!spec) return;
        if (event.src === 3 || event.src === 0) view.shot = spec.look.shape;
        if (view === this.me && this.flights.answer(event, spec)) return;
        // Where you are now, the room only hears in a moment. So what flies at you is shown where it will be by then: what you dodge here, you dodge there.
        const threat = view.relation === 'enemy' && this.self.free && this.threatens(event, spec);
        this.flights.shoot(event, spec, view.color, () => (view.alive ? view : null), { rush: DT + (threat ? this.lead : 0), prey: threat ? this.myself : null });
        if (event.bit) return;
        this.flash(event.x, event.y, event.a, spec);
        if (event.src === 2) {
          this.noise('shoot', event.x, event.y, 0.5);
          if (view.def.super.kind === 'summon' && view.def.super.weapon) this.helperAt(event.x, event.y)?.act({ ...view.def.super.weapon, kind: 'shoot', name: '', description: '' });
        }
        return;
      }
      case 'back': {
        const spec = this.flights.turnBack(event.id, event.x, event.y);
        if (spec) effects.splash(event.x, event.y, 0.1, spec.look.color);
        return;
      }
      case 'splat':
        this.flights.splat(event.id, event.x, event.y);
        return;
      case 'gone': {
        const shot = this.flights.stop(event.id);
        if (!shot) return;
        const { spec, size, dx, dy } = shot;
        // At its tip, where it touched something.
        const [tx, ty] = [event.x + dx * size * 0.7, event.y + dy * size * 0.7];
        effects.splash(tx, ty, size, spec.look.color);
        const wall = [size + 0.1, 0.12, 0.3].map((more) => this.arena.grid.tileAt(event.x + dx * more, event.y + dy * more)).find(blocksShots);
        if (wall !== undefined) {
          const { crate, wall: stone } = THEMES[this.map.theme];
          const sides = wall === Tile.Crate ? crate : stone;
          effects.chips(tx, ty, Math.atan2(dy, dx), [sides.top, sides.side]);
          this.noise('tock', event.x, event.y, 0.75);
        } else this.noise('thud', event.x, event.y, 0.6);
        return;
      }
      case 'lob': {
        const view = this.fighters[event.by];
        const spec = throwOf(view.def, event.src);
        const threat = view.relation === 'enemy' && this.self.free && distance(event.tx, event.ty, this.me.x, this.me.y) < (spec?.radius ?? 0) + 2.4;
        if (spec) this.flights.throw(event, spec, view.color, threat ? this.lead : 0);
        return;
      }
      case 'boom': {
        const view = this.fighters[event.by];
        const jump = abilityOf(view.def, event.src);
        if (jump.kind === 'dash' && jump.flip) {
          effects.touchdown(event.x, event.y, event.r, jump.color);
          this.noise('kick', event.x, event.y, 0.7);
          return;
        }
        if (event.src === 4 && jump.kind === 'dash' && jump.effects?.slow) {
          effects.snowfall(event.x, event.y, event.r);
          this.noise('puff', event.x, event.y);
          return;
        }
        if (event.src === 4 && jump.kind === 'summon') {
          effects.bang(event.x, event.y, event.r, jump.color);
          this.noise('bang', event.x, event.y);
          return;
        }
        const thrown = this.flights.landed(event.x, event.y);
        if (thrown?.shape === 'cloud stick') {
          effects.mist(event.x, event.y, event.r, thrown.color);
          this.noise('puff', event.x, event.y, 0.8);
          return;
        }
        const popped = thrown?.shape === 'balloon';
        if (popped) effects.bang(event.x, event.y, event.r, thrown.color);
        else effects.boom(event.x, event.y, event.r, this.colorOf(view.def, event.src));
        const away = distance(event.x, event.y, this.me.x, this.me.y);
        stage.bump((0.35 + event.r * 0.18) * clamp(1.2 - away / 9, 0, 1));
        this.noise(popped ? 'bang' : 'boom', event.x, event.y, 0.55 + event.r * 0.15);
        return;
      }
      case 'jump': {
        const spot = this.spotOf(event.id);
        const view = this.fighters[event.id];
        if (event.pad) {
          this.onPad(view, event.n);
          return;
        }
        const jump = view.leaping;
        view.jump(event.n, spot ? distance(spot.x, spot.y, event.tx, event.ty) : 4, jump);
        if (jump?.height && spot) effects.boom(spot.x, spot.y, 0.9, view.color);
        // A hunting jump does not know yet where it comes down.
        if (!jump?.hunts) this.markLanding(view, event.tx, event.ty, event.n);
        return;
      }
      case 'port': {
        const view = this.fighters[event.id];
        if (event.own) {
          const { gadget } = view.def;
          // Your own teleport was on the screen the moment you pressed. Where the last seconds began, only the room knows.
          if (gadget && !(view === this.me && gadget.kind === 'dash')) this.showPort(view, gadget, { x: event.x, y: event.y }, { x: event.tx, y: event.ty });
          return;
        }
        for (const [x, y] of [[event.x, event.y], [event.tx, event.ty]]) effects.arrive(x, y, PORTAL_COLORS[this.map.portals.find((p) => distance(p.x, p.y, x, y) < 0.8)?.pair ?? 0]);
        this.noise('port', event.tx, event.ty, view === this.me ? 1 : 0.6);
        return;
      }
      case 'land':
        this.markLanding(this.fighters[event.id], event.x, event.y, event.n);
        return;
      case 'buff': {
        const view = this.fighters[event.id];
        const ability = abilityOf(view.def, event.slot);
        const spot = this.spotOf(event.id);
        if (!spot || ability.kind !== 'buff') return;
        if (!ability.rewinds) effects.wave(spot.x, spot.y, Math.max(1, ability.radius ?? 0), ability.color);
        const says = ability.oneOf?.[event.n ?? 0]?.says ?? ability.says;
        if (!says || !view.present) return;
        view.plate.say(says);
        this.noise('pop', spot.x, spot.y, view === this.me ? 1 : 0.6);
        return;
      }
      case 'hack':
        this.onHack(this.fighters[event.id]);
        return;
      case 'hit':
        this.onHit(event);
        return;
      case 'heal': {
        const view = this.fighters[event.id];
        if (view.relation === 'enemy') return;
        const tally = this.tally(event.id);
        if (tally) tally.healed += event.n;
        if (view === this.me) {
          this.options.sound.play('heal', { volume: 0.7 });
          effects.sparkle(this.me.x, this.me.y, '#5dff8f', 3);
        }
        return;
      }
      case 'ko':
        this.onKnockout(event);
        return;
      case 'spawn': {
        const view = this.fighters[event.id];
        this.hud.returned(event.id);
        const spot = view.track.newest;
        if (!spot) return;
        effects.arrive(spot.x, spot.y, view.color);
        this.noise('spawn', spot.x, spot.y, view === this.me ? 1 : 0.5);
        return;
      }
      case 'pick': {
        const spot = this.spotOf(event.id);
        if (!spot) return;
        effects.sparkle(spot.x, spot.y, event.k === 'star' ? '#ffd23f' : '#b58cff');
        this.noise(event.k, spot.x, spot.y, event.id === this.match.you ? 1 : 0.45);
        return;
      }
      case 'break': {
        const { grid } = this.arena;
        const kind = this.arena.breakTile(event.i);
        const theme = THEMES[this.map.theme];
        const colors =
          kind === Tile.Bush ? [theme.bush[1], theme.bush[2]] : kind === Tile.Crate ? [theme.crate.top, theme.crate.side] : [theme.wall.top, theme.wall.side];
        const [x, y] = [(event.i % grid.width) + 0.5, Math.floor(event.i / grid.width) + 0.5];
        if (kind !== Tile.Box) effects.crumble(x, y, colors);
        this.noise('crumble', x, y, 0.8);
        return;
      }
      case 'kick': {
        const spot = this.spotOf(event.id);
        if (!spot) return;
        effects.splash(spot.x, spot.y, 0.3, '#ffffff');
        this.noise('kick', spot.x, spot.y);
        return;
      }
      case 'goal': {
        const mine = event.team === this.me.player.team;
        const scorer = this.fighters[event.by]?.player;
        this.hud.say(t('Goal!'), { tone: mine ? 'gold' : 'bad', small: scorer && playerName(scorer), seconds: 2.3 });
        const spot = this.ball?.track.newest;
        if (spot) effects.confetti(spot.x, spot.y, 70);
        stage.bump(0.9);
        this.options.sound.play('goal');
        stage.lunge(0.05);
        buzz('goal');
        return;
      }
      case 'emote': {
        const view = this.fighters[event.id];
        if (!view.present) return;
        view.plate.say(EMOTES[event.e] ?? '👍');
        this.noise('pop', view.x, view.y);
        return;
      }
      case 'perk': {
        const view = this.fighters[event.id];
        const spot = this.spotOf(event.id);
        if (!spot || !view.present) return;
        const mine = view === this.me ? 1 : 0.6;
        if (event.k === 'dodge') {
          this.plates.number(spot.x, spot.y - 1, t('Missed!'), 'dealt');
          this.noise('miss', spot.x, spot.y, mine);
        } else if (event.k === 'snack') {
          view.plate.say(view.def.stars[view.player.star].perk?.snack?.emoji ?? '😋');
          this.noise('snack', spot.x, spot.y, mine);
        } else {
          effects.shield(spot.x, spot.y, event.k === 'crack');
          this.noise(event.k, spot.x, spot.y, mine);
        }
        return;
      }
    }
  }

  private onHit(event: Extract<GameEvent, { t: 'hit' }>): void {
    const byMe = event.by === this.match.you;
    const atMe = event.id === this.match.you;
    const view = this.fighters[event.id];
    const hard = clamp(event.n / 2600, 0, 1);
    const from = event.by >= 0 ? this.spotOf(event.by) : null;
    const spot = view ?? this.things.get(event.id)?.track.newest;
    // Away from whoever did it. Fire and storms come from nowhere.
    const push = from && spot && event.by !== event.id ? Math.atan2(spot.y - from.y, spot.x - from.x) : null;
    view?.character.hurt(hard);
    if (push !== null && spot && (!view || view.present) && event.struck) {
      view?.jolt(push, 0.2 + hard);
      this.effects.impact(spot.x - Math.cos(push) * 0.2, spot.y - Math.sin(push) * 0.2, push, this.fighters[event.by]?.color ?? '#ffffff', hard);
    }
    // Nobody can stay angry after that.
    const by = this.fighters[event.by];
    const shape = by && (by.shot ?? bulletOf(by.def, 0)?.look.shape);
    if (view?.present && shape === 'sunshine') view.plate.say('😄');
    else if (view?.present && shape === 'nail') {
      view.plate.say('🔨');
      this.effects.stars(5, view.x, view.y, '#dfe6f2');
    }
    else if (view?.present && shape === 'stone') {
      view.plate.say('💫');
      this.effects.stars(5, view.x, view.y, '#ffe08a');
    }
    else if (view?.present && shape === 'hand') {
      view.plate.say('✋');
      this.effects.clap(view.x, view.y);
      this.noise('clap', view.x, view.y);
    }
    else {
      const thing = this.things.get(event.id);
      if (thing) thing.hurt = 1;
      if (thing?.wire[1] === 3 && thing.wire[2] === this.me.player.team) this.alarm(thing);
      thing?.body?.hurt();
    }
    if (!byMe && !atMe) return;
    const tally = this.tally(event.id);
    if (!tally) return;
    if (atMe) {
      tally.taken += event.n;
      this.hud.hurt();
      this.stage.bump((event.struck ? 0.2 : 0.1) + Math.min(0.35, event.n / 5000));
      if (push !== null && event.struck) this.stage.push(push, 0.1 + hard * 0.9);
      this.options.sound.play('hurt', { pitch: 1.12 - hard * 0.24 });
      buzz(hard > 0.5 ? 'heavy' : 'hurt');
    } else {
      tally.dealt += event.n;
      if (this.options.practice) this.measure(event.n);
      this.noise('hit', tally.x, tally.y, 1);
      if (hard > 0.45) this.noise('smack', tally.x, tally.y, 0.5 + hard * 0.5);
    }
  }

  /** Adds a hit to the counter on top. After a break it starts from zero. */
  private measure(damage: number): void {
    const { spree, now } = this;
    if (now - spree.last > SPREE) Object.assign(spree, { damage: 0, since: now });
    spree.damage += damage;
    spree.last = now;
    this.hud.measure(spree.damage, spree.damage / Math.max(1, now - spree.since));
  }

  /** Somebody is at our safe, and you may not see it from where you are. */
  private alarm(safe: ThingView): void {
    const spot = safe.track.newest;
    if (!spot || this.now < this.nextAlarm || distance(spot.x, spot.y, this.me.x, this.me.y) < 8) return;
    this.nextAlarm = this.now + 12;
    this.hud.say(t('Our safe!'), { tone: 'bad', small: t('Somebody is breaking it'), seconds: 1.8 });
  }

  private onKnockout(event: Extract<GameEvent, { t: 'ko' }>): void {
    const view = this.fighters[event.id];
    const spot = this.spotOf(event.id);
    if (!view) {
      if (spot) this.effects.crumble(spot.x, spot.y, ['#8f66ee', '#ffc93c']);
      return;
    }
    if (spot) {
      this.effects.knockout(spot.x, spot.y, view.def.color);
      this.noise('knockout', spot.x, spot.y);
    }
    this.down.add(event.id);
    const by = this.fighters[event.by] ?? null;
    this.hud.knockout(view.player, by?.player ?? null, event.train === 1);
    if (view === this.me) {
      this.knockedBy = event.by;
      this.diedAt = this.now;
      this.controls.dropAim();
      this.stage.bump(0.8);
      this.stage.lunge(0.08);
      this.options.sound.play('defeated');
      buzz('defeated');
    }
    // In a small team you are out when the last one is.
    const mine = view.relation !== 'enemy';
    if (mine && !this.me.alive && this.mode.respawn === null && !this.partner) {
      this.hud.say(t('{place} place', { place: ordinal(this.left + 1) }), { small: by ? t('{name} got you', { name: playerName(by.player) }) : t(event.train ? 'The train got you' : 'The storm got you'), tone: 'bad', seconds: 2.6 });
    }
    if (view === this.me) return;
    if (event.by === this.match.you) {
      // Above the damage, not on top of it.
      if (spot) this.plates.number(spot.x, spot.y - this.stage.side * 0.95, t('K.O.!'), 'super', 1.15);
      this.stage.bump(0.35);
      this.stage.lunge(0.045);
      buzz('knockout');
    }
  }

  // --------------------------------------------------------- every frame

  /** First what you do. `at` is the time of this picture, in seconds. A room on this device can answer before it is drawn. */
  act(dt: number, at: number): void {
    this.now = at;
    this.countDown(this.clock.latest(at));
    this.waiting = Math.min(this.waiting + dt, LONGEST);
    while (this.waiting >= DT - TINY) {
      this.waiting -= DT;
      this.step();
    }
  }

  /** Then the picture. */
  draw(dt: number): void {
    const { me, self, clock, particles } = this;
    const step = clock.view(this.now);
    for (const view of this.fighters) if (view !== me) view.follow(step);
    this.placeMe(dt, step);
    for (const view of this.fighters) {
      const up = view === me ? self.climbing > 0 : view.has(Flag.Climbing);
      view.floor = up && blocksShots(this.arena.grid.tileAt(view.x, view.y)) ? WALL_TOP : 0;
      view.update(dt);
      view.plate.show(view.present);
      if (!view.present) continue;
      const among = this.arena.grid.inBush(view.x, view.y);
      if (among !== view.among && view.x + view.y > 0) {
        view.among = among;
        const { bush } = THEMES[this.map.theme];
        this.effects.leaves(view.x, view.y, [bush[1], bush[2]]);
        this.noise('rustle', view.x, view.y, view === me ? 0.8 : 0.5);
      }
      const mine = view === me;
      view.plate.set({ hp: view.hp, maxHp: view.maxHp, shield: view.shield, stars: view.carry, power: view.power, ammo: mine ? self.ammo : undefined });
    }

    this.standing = this.fighters.filter((view) => view.relation === 'enemy' && view.touchable);
    for (const { wire, track } of this.things.values()) {
      const spot = track.newest;
      if (spot && !(wire[1] && wire[2] === me.player.team)) this.standing.push({ x: spot.x, y: spot.y, radius: BULK[wire[1]] });
    }

    this.followWithCamera(dt);
    const eyes = this.fighters.filter((f) => f.relation !== 'enemy' && f.present);
    this.arena.update(dt, eyes);

    const due = this.later.filter((l) => (l.left -= dt) <= 0);
    this.later = this.later.filter((l) => l.left > 0);
    for (const { run } of due) run();
    this.drawCoding(dt);
    this.drawThings(dt, step);
    this.flights.update(dt);
    this.showAim();
    particles.update(dt);
    this.placePlates();
    this.plates.update(dt);
    this.placePointers();

    this.controls.setCharge(self.charge);
    this.controls.setAmmo(self.ammo, this.magazine);
    this.controls.setHacked(me.alive && self.hacked > 0);
    this.controls.setGadget(self.resting * DT, me.def.gadget?.recharge ?? 1);
    if (self.resting > 0) this.rested += dt;
    else {
      // On the training ground it is back at once, and nobody has to hear about that.
      if (this.rested > 2 && me.alive && !this.results) {
        this.options.sound.play('ready', { volume: 0.55, pitch: 1.35 });
        this.controls.answer(4);
      }
      this.rested = 0;
    }
    this.controls.setBadge(abilityOf(me.def, self.upcoming).badge);
    const ready = self.charge >= 1;
    if (ready && !this.wasReady && me.alive) {
      this.options.sound.play('ready');
      this.controls.answer(1);
      buzz('ready');
    }
    this.hud.warn(me.alive && !this.results && me.maxHp > 0 && me.hp / me.maxHp < 0.3);
    this.wasReady = ready;

    this.stage.render();
    // The first pictures take the longest. After them, this device can keep up with the countdown.
    if (this.drawn < 3 && ++this.drawn === 3) this.options.ready();
  }

  private countDown(step: number): void {
    if (this.started) return;
    // Until the first message arrives nobody knows how late it is.
    const left = this.clock.started ? (this.match.begins - step) / TICK_RATE : 4;
    const count = Math.ceil(left);
    if (left <= 0) {
      this.started = true;
      if (this.options.practice) this.hud.say(modeName(this.mode), { small: modeGoal(this.mode), seconds: 2.2 });
      else this.hud.count(t('Go!'));
      this.options.sound.play('go');
    } else if (this.options.practice) {
      // No countdown for wooden people.
    } else if (count !== this.counted && count <= 3) {
      this.counted = count;
      this.hud.count(String(count), modeGoal(this.mode));
      this.options.sound.play('beep');
    } else if (this.counted === 4) {
      this.counted = 5;
      this.hud.say(modeName(this.mode), { small: modeGoal(this.mode), seconds: Infinity });
    }
  }

  private placeMe(dt: number, step: number): void {
    const { me, self } = this;
    const move = this.started && !this.results ? this.controls.move : -1;
    const [x, y] = [me.x, me.y];
    self.place(dt, move, this.waiting, step);
    me.x = self.x;
    me.y = self.y;
    const leap = Math.hypot(me.x - x, me.y - y) > 2;
    const smooth = Math.min(1, dt * 20);
    me.dx += ((dt > 0 && !leap ? (me.x - x) / dt : 0) - me.dx) * smooth;
    me.dy += ((dt > 0 && !leap ? (me.y - y) / dt : 0) - me.dy) * smooth;
    if (!self.free) me.heading = me.track.at(step).heading;
    else if (this.now < this.look.until) me.heading = toRad(this.look.degrees);
    else if (move >= 0) me.heading = toRad(move);
  }

  /** Somebody of your small team who is still in, so you will be back. */
  private get partner(): FighterView | null {
    if (!this.mode.group) return null;
    return this.fighters.find((f) => f !== this.me && f.relation !== 'enemy' && f.alive) ?? null;
  }

  /** That way to the ball, and to the others of a small team. */
  private placePointers(): void {
    const { me, ball, match } = this;
    const from = me.alive ? me : (this.watching ?? this.partner ?? me);
    for (const { wire, track } of this.things.values()) {
      if (wire[1] !== 3) continue;
      const side = wire[2] === me.player.team ? 'mine' : 'theirs';
      this.pointers.point(`${side} vault`, from, track.newest ?? null, () => icon('safe'));
    }
    if (this.zone) this.pointers.point('zone', from, this.map.center, () => icon('flag'));
    if (ball) this.pointers.point('ball', from, ball.track.newest && ball.holder !== match.you ? ball : null, () => icon('ball'));
    if (!this.mode.group) return;
    for (const mate of this.fighters) {
      if (mate === me || mate.relation === 'enemy') continue;
      this.pointers.point(`mate ${mate.player.id}`, from, mate.present && mate !== from ? mate : null, () => this.options.portraits.image(mate.player.brawler, mate.player.skin));
    }
  }

  /** Is another person still in, or somebody of their team? */
  private get peopleLeft(): boolean {
    const { players, you } = this.match;
    const { team } = players[you];
    return players.some((p) => !p.bot && p.team !== team && players.some((q) => q.team === p.team && !this.down.has(q.id)));
  }

  private followWithCamera(dt: number): void {
    const { me } = this;
    if (me.alive) {
      this.watching = null;
      this.hud.watching(null);
      this.controls.node.classList.remove('idle');
      this.hud.comeback('');
      // Thumbs only: with a mouse the camera would run away from the pointer.
      const aim = this.controls.touch && this.self.free ? this.controls.aim : null;
      const ability = aim && (!this.hasBall || aim.slot === 4) ? this.abilityOf(aim.slot) : null;
      const far = ability && 'range' in ability ? clamp((ability.range - 4) * 0.22, 0, 1.3) * (aim?.share ?? 1) : 0;
      this.stage.lookTo(aim ? Math.cos(toRad(aim.angle)) * far : 0, aim ? Math.sin(toRad(aim.angle)) * far : 0, dt);
      this.stage.follow(me.x, me.y, dt);
      return;
    }
    this.stage.lookTo(0, 0, dt);
    const { partner } = this;
    if (this.mode.respawn !== null || partner) {
      const left = (this.self.returnsAt - this.clock.latest(this.now)) / TICK_RATE;
      const by = this.fighters[this.knockedBy]?.player;
      this.hud.comeback(left > 0 && !this.results ? t('Back in {n}', { n: Math.ceil(left) }) : '', by ? t('{name} got you', { name: playerName(by) }) : this.mode.group ? t('The storm got you') : '');
      const near = partner && this.now - this.diedAt > 1.4 ? partner : me;
      this.stage.follow(near.x, near.y, dt);
      return;
    }
    this.hud.comeback('');
    // Out of the match: watch whoever is still in, starting with the one who got you.
    if (this.now - this.diedAt > 1.4 && !this.watching?.present) {
      const killer = this.fighters[this.knockedBy];
      this.watching = killer?.present ? killer : (this.fighters.find((f) => f.present) ?? null);
    }
    // Nothing to press while you only watch.
    this.controls.node.classList.toggle('idle', this.watching !== null);
    // Bots finish quickly on their own, but people may still play for minutes.
    this.hud.watching(this.results ? null : (this.watching?.player ?? null), !this.mode.teams && this.peopleLeft);
    const target = this.watching ?? me;
    this.stage.follow(target.x, target.y, dt);
  }

  private showAim(): void {
    const { me, aimView, controls } = this;
    const aim = this.started && !this.results && me.alive && this.self.free ? controls.aim : null;
    if (!aim || (aim.slot === 1 && this.self.charge < 1) || (aim.slot === 4 && !this.self.gadgetReady)) {
      aimView.hide();
      return;
    }
    const ability = this.hasBall && aim.slot !== 4 ? null : this.abilityOf(aim.slot);
    const range = ability ? ('range' in ability ? ability.range : 0) : 6;
    aimView.show({
      ability,
      x: me.x,
      y: me.y,
      heading: toRad(aim.angle),
      distance: aim.tiles ?? (aim.share ?? 1) * range,
      color: aim.slot === 1 ? '#ffd23f' : aim.slot === 4 ? '#7dff8e' : this.self.ammo >= 1 || this.hasBall ? '#ffffff' : '#ff7a7a',
      strength: aim.sure ? 0.85 : 0.34,
    });
  }

  private batch(key: string, make: () => ConstructorParameters<typeof Batch>[0], outline: number): Batch {
    let batch = this.batches.get(key);
    if (!batch) {
      batch = new Batch(withDetail(FAR, make), { outline, shadow: true });
      batch.begin();
      this.batches.set(key, batch);
      this.models.add(batch.root);
    }
    return batch;
  }

  /** Something burning that stands in the ground, with its tip down. */
  private drawStuck(id: number, ability: Ability, x: number, y: number, alpha: number, team: string, { radius, color }: Pool): void {
    if (!('look' in ability)) return;
    const { particles, now } = this;
    const param = (id * 0.37) % 1;
    const flicker = 1 + Math.sin(now * 11 + id * 2) * 0.12;
    this.batch(`stuck ${ability.look.shape} ${ability.look.color}`, () => flyingThing(ability.look, FAR), 0.1).put({ x, y, z: 0.16 * alpha, size: 0.21, heading: id * 2.4, roll: 1.25 });
    particles.draw({ shape: Shape.Glow, flat: true, x, y, z: 0.034, size: radius * 1.5 * flicker, color, alpha: 0.4 * alpha });
    particles.draw({ shape: Shape.Ring, flat: true, param: 0.05, x, y, z: 0.036, size: radius + 0.1, color: team, alpha: 0.8 * alpha });
    particles.draw({ shape: Shape.Fire, param, x, y: y - this.stage.side * 0.02, z: 0.6, size: 0.17 * flicker * alpha, color, alpha });
  }

  /** Thrown through the air, with a somersault. */
  private onPad(view: FighterView, steps: number): void {
    const { x, y } = this.spotOf(view.player.id) ?? view;
    const pad = this.map.pads.findIndex((p) => distance(p.x, p.y, x, y) < 1);
    if (pad >= 0) this.sprung.set(pad, this.now);
    view.jump(steps, PAD_REACH, { height: 2.3, flip: true });
    this.effects.poof(x, y);
    this.noise('spring', x, y, view === this.me ? 1 : 0.6);
  }

  /** Jump pads, teleporters and trains. */
  private drawMachines(step: number): void {
    const { pads, portals } = this.map;
    const { particles, now } = this;
    pads.forEach(({ x, y, dx, dy }, i) => {
      // It jumps up with whoever it throws, and shakes for a moment.
      const since = now - (this.sprung.get(i) ?? -9);
      const spring = since < 0.6 ? Math.exp(-since * 7) * Math.cos(since * 26) * 0.2 : 0;
      this.batch('pad', padModel, 0.03).put({ x, y, z: Math.max(-0.05, spring), size: 0.86, heading: Math.atan2(dy, dx) });
      // Arrows that run ahead, so you know where it goes.
      const t = (now * 0.9 + i * 0.37) % 1;
      particles.draw({ shape: Shape.Slice, flat: true, param: 0.9, turn: Math.atan2(dy, dx) + Math.PI, x: x + dx * (0.75 + t * 0.9), y: y + dy * (0.75 + t * 0.9), z: 0.03, size: 0.3, color: '#ffd23f', alpha: Math.sin(t * Math.PI) * 0.75 });
    });
    for (const { x, y, pair } of portals) {
      const color = PORTAL_COLORS[pair];
      this.batch(`portal ${pair}`, () => portalModel(color), 0.03).put({ x, y, z: 0, size: 1, heading: 0 });
      particles.draw({ shape: Shape.Puff, flat: true, x, y, z: 0.03, size: 0.62, color: darker(color, 0.55).getStyle(), alpha: 0.95 });
      for (const shift of [0, 0.33, 0.66]) {
        const t = (now * 0.6 + shift) % 1;
        particles.draw({ shape: Shape.Dashes, flat: true, param: 0.16, x, y, z: 0.034 + t * 0.01, size: 0.6 * (1 - t), color, alpha: Math.min(1, t * 4) });
      }
      particles.draw({ shape: Shape.Glow, flat: true, x, y, z: 0.05, size: 1.05 + Math.sin(now * 3 + x) * 0.08, color, alpha: 0.5 });
    }
    this.map.rails.forEach((rail, i) => this.drawTrain(rail, i, step - this.match.begins));
  }

  private drawTrain(rail: Rail, i: number, step: number): void {
    const { particles, now, map } = this;
    const { across, at } = rail;
    const long = across ? map.width : map.height;
    const { head, way, wait } = trainOn(rail, map, step);
    /** From a distance along the way of the train to a place on the map. */
    const spot = (along: number, side = 0) => {
      const a = way === 1 ? along : long - along;
      return across ? { x: a, y: at + side } : { x: at + side, y: a };
    };
    const heading = (across ? 0 : Math.PI / 2) + (way === 1 ? 0 : Math.PI);
    const soon = wait > 0 && wait < TRAIN.warning;
    const alert = soon || wait === 0;
    // Two signals at the sides of the map, one at each end.
    for (const [along, side] of [[1.2, -1], [long - 1.2, 1]]) {
      const lamp = across ? { x: along, y: at + side } : { x: at + side, y: along };
      this.batch('signal', signalModel, 0.03).put({ ...lamp, z: 0, size: 1, heading: (this.stage.side * Math.PI) / 2 });
      if (alert && now % 0.5 < 0.28) particles.draw({ shape: Shape.Glow, x: lamp.x, y: lamp.y, z: 1.08, size: 0.75, color: '#ff3b3b', alpha: 0.95 });
    }
    if (soon) {
      const beat = 0.5 + 0.5 * Math.sin(now * 13);
      for (let a = 0.5; a < long; a++) {
        // Red spots that run the way the train will come.
        const { x, y } = spot(a);
        const run = (((a / 5 - now * 2.2) % 1) + 1) % 1;
        particles.draw({ shape: Shape.Slice, flat: true, param: 1, turn: heading + Math.PI, x, y, z: 0.04, size: 0.62, color: '#ff3b3b', alpha: 0.22 + beat * 0.18 + run * 0.4 });
      }
    }
    // A bit before it comes in and after it leaves you can see it on the rails outside.
    const front = wait > 0 ? (wait < 1 ? -wait * TRAIN.speed : NaN) : head;
    const last = trainOn(rail, map, step - Math.round(TICK_RATE * 0.8));
    const tail = wait > 0 && last.wait === 0 ? last.head + TRAIN.speed * 0.8 : NaN;
    for (const [nose, turned] of [[front, false], [tail, last.way !== way]] as const) {
      if (Number.isNaN(nose)) continue;
      const point = (along: number) => (turned ? spot(long - along) : spot(along));
      const ahead = heading + (turned ? Math.PI : 0);
      const rattle = Math.sin(now * 40) * 0.012;
      for (const { kind, behind } of TRAIN_PARTS) {
        this.batch(kind, kind === 'engine' ? engineModel : wagonModel, 0.03).put({ ...point(nose - behind), z: 0.03 + rattle * (kind === 'engine' ? 1 : -1), size: 1, heading: ahead });
      }
      const { x, y } = point(nose - 0.55);
      if (Math.random() < 0.45) particles.emit({ shape: Shape.Puff, x, y, z: 1.95, size: 0.2, grow: 0.75, color: '#e9e4f2', alpha: 0.75, life: 0.9, dz: 1.2 });
      const beside = point(clamp(nose - 3, 0, long));
      const away = distance(beside.x, beside.y, this.me.x, this.me.y);
      if (now > this.nextChug) {
        this.nextChug = now + 0.27;
        this.noise('chug', beside.x, beside.y, 1);
      }
      if (away < 6) this.stage.bump(0.22 * (1 - away / 6));
    }
    if (soon && !this.whistling.has(i)) {
      this.whistling.add(i);
      // Everybody hears it, wherever they are.
      if (i === 0) this.options.sound.play('whistle', { volume: 0.6 });
    } else if (!soon) this.whistling.delete(i);
  }

  /** The circle on the floor, in the color of whoever has it. */
  private drawZone({ radius, team }: NonNullable<ModeState['zone']>): void {
    const { particles, now } = this;
    const { x, y } = this.map.center;
    const color = team === 2 ? '#ffd23f' : team < 0 ? '#ffffff' : team === this.me.player.team ? TEAM_COLORS.mine : TEAM_COLORS.theirs;
    const busy = team >= 0;
    particles.draw({ shape: Shape.Area, flat: true, param: 0.045, x, y, z: 0.028, size: radius, color, alpha: busy ? 1 : 0.6 });
    particles.draw({ shape: Shape.Dashes, flat: true, param: 0.045, x, y, z: 0.03, size: radius * 0.86, color, alpha: busy ? 0.55 + Math.sin(now * 6) * 0.25 : 0.35 });
    // While somebody holds it, waves run to the middle.
    if (team === 0 || team === 1) for (const shift of [0, 0.5]) {
      const t = (now * 0.55 + shift) % 1;
      particles.draw({ shape: Shape.Ring, flat: true, param: 0.03, x, y, z: 0.029, size: radius * (1 - t * 0.9), color, alpha: 0.6 * Math.sin(t * Math.PI) });
    }
  }

  /** The spot where a team gets better, with a circle that shows how far it reaches. */
  private drawHealing(thing: ThingView, x: number, y: number, radius: number, color: string, dt: number): void {
    const { particles, now } = this;
    const t = Math.min(1, thing.age / 0.35);
    const size = 1 + (t - 1) ** 3 + Math.sin(t * Math.PI) * 0.18 + thing.hurt * 0.05;
    this.batch(`chill ${thing.color}`, () => chillModel(thing.color), 0.028).put({ x, y, z: 0, size: size * 1.1, heading: (this.stage.side * Math.PI) / 2 });
    particles.draw({ shape: Shape.Area, flat: true, param: 0.03, x, y, z: 0.026, size: radius * t, color: '#4fe08a', alpha: 0.75 });
    particles.draw({ shape: Shape.Ring, flat: true, param: 0.025, x, y, z: 0.027, size: radius * t, color, alpha: 0.9 });
    const wave = (now * 0.5) % 1;
    particles.draw({ shape: Shape.Ring, flat: true, param: 0.02, x, y, z: 0.028, size: radius * wave, color: '#5dff8f', alpha: 0.7 * (1 - wave) });
    if (Math.random() < dt * 7) {
      const turn = Math.random() * Math.PI * 2;
      const reach = Math.sqrt(Math.random()) * radius * 0.9;
      particles.emit({ shape: Shape.Twinkle, x: x + Math.cos(turn) * reach, y: y + Math.sin(turn) * reach, z: 0.1, size: 0.13, grow: 0, color: '#5dff8f', life: 0.8, dz: 0.9 });
    }
  }

  private drawThings(dt: number, step: number): void {
    for (const batch of this.batches.values()) batch.begin();
    const { particles, now } = this;
    if (this.zone) this.drawZone(this.zone);
    this.drawMachines(step);

    for (const [id, thing] of this.things) {
      const { wire, track } = thing;
      const spot = track.at(step);
      thing.hurt = Math.max(0, thing.hurt - dt * 6);
      const shake = Math.sin(now * 70) * thing.hurt * 0.07;
      if (wire[1] === 0) {
        this.batch('box', boxModel, 0.025).put({ x: spot.x + shake, y: spot.y, z: 0, size: 1 + thing.hurt * 0.06, heading: Math.PI / 2 });
        continue;
      }
      thing.age += dt;
      const color = wire[2] === this.me.player.team ? TEAM_COLORS.mine : TEAM_COLORS.theirs;
      if (wire[1] === 3) {
        this.batch(`safe ${color}`, () => safeModel(color), 0.03).put({ x: spot.x + shake, y: spot.y, z: 0, size: 1 + thing.hurt * 0.04, heading: (this.stage.side * Math.PI) / 2 });
        particles.draw({ shape: Shape.Ring, flat: true, param: 0.07, x: spot.x, y: spot.y, z: 0.035, size: 1.3, color, alpha: 0.9 });
        // The less is left, the more it smokes.
        const broken = 1 - wire[5] / wire[6];
        if (broken > 0.4 && Math.random() < dt * 9 * broken) particles.emit({ shape: Shape.Puff, x: spot.x + (Math.random() - 0.5) * 0.9, y: spot.y, z: 1.6, size: 0.12, grow: 0.42, color: broken > 0.75 ? '#4a4458' : '#8d879c', alpha: 0.8, life: 1.1, dz: 1.3 });
        continue;
      }
      if (wire[1] === 4) {
        // Grows out of the ground, one block a bit after the other. Half broken, it looks like that.
        const t = clamp((thing.age - (id % 5) * 0.04) / 0.26, 0, 1);
        const deep = 1.25 * (1 - t) ** 3 - Math.sin(t * Math.PI) * 0.1;
        const cracked = wire[5] < wire[6] * 0.5;
        this.batch(`wall ${color} ${cracked}`, () => wallModel(color, cracked), 0.03).put({ x: spot.x + shake, y: spot.y, z: -deep, size: 1, heading: (this.stage.side * Math.PI) / 2 });
        continue;
      }
      if (wire[1] === 2) {
        // Jumps out of the ground, a bit too high at first.
        const t = Math.min(1, thing.age / 0.4);
        const size = 1 + (t - 1) ** 3 + Math.sin(t * Math.PI) * 0.18 + thing.hurt * 0.04;
        const { side } = this.stage;
        this.batch(`house ${thing.color}`, () => houseModel(thing.color), 0.03).put({ x: spot.x + shake, y: spot.y, z: 0, size, heading: (side * Math.PI) / 2 });
        if (thing.sign) placeSign(thing.sign, spot.x + shake, spot.y, side, size);
        particles.draw({ shape: Shape.Ring, flat: true, param: 0.1, x: spot.x, y: spot.y, z: 0.035, size: 1.12, color, alpha: 0.9 });
        continue;
      }
      if (thing.body) {
        const { body } = thing;
        const tall = body.root.scale.y;
        const big = tall / SIZE;
        // Climbs out of the ground bit by bit, with both arms up, and lands on both feet.
        const out = thing.buried ? clamp(thing.age / DIGGING, 0, 1) : 1;
        const deep = (1 - out) ** 1.4 * (body.height * tall + 0.15) - Math.sin(clamp(out * 4 - 3, 0, 1) * Math.PI) * 0.35;
        if (thing.buried) this.effects.dig(spot.x, spot.y, out < 0.85 ? dt : 0);
        if (thing.buried && out === 1) {
          thing.buried = false;
          body.land();
        }
        // A balloon is light, even when it looks like somebody. Whoever looks closely can tell.
        const floats = this.makerOf(wire)?.decoy ? 0.05 + Math.sin(now * 2.6) * 0.045 : 0;
        body.root.position.set(spot.x + shake, floats - deep, spot.y);
        body.update(dt, { speed: Math.hypot(spot.dx, spot.dy) * TICK_RATE, heading: thing.buried ? (this.stage.side * Math.PI) / 2 : spot.heading, cheering: thing.buried });
        particles.draw({ shape: Shape.Puff, flat: true, x: spot.x, y: spot.y, z: 0.03, size: 0.4 * big, color: '#1b1430', alpha: 0.26 });
        particles.draw({ shape: Shape.Ring, flat: true, param: 0.17, x: spot.x, y: spot.y, z: 0.035, size: 0.5 * big, color, alpha: 0.9 });
        continue;
      }
      const ability = this.makerOf(wire);
      if (ability?.heals) {
        this.drawHealing(thing, spot.x + shake, spot.y, ability.heals.radius, color, dt);
        continue;
      }
      if (ability?.snowman) {
        // Grows out of the ground, and wobbles when it throws.
        const grown = clamp(thing.age / 0.35, 0, 1);
        this.batch('snowman', snowmanModel, 0.025).put({ x: spot.x + shake, y: spot.y, z: 0, size: 1.05 * (1 + (grown - 1) ** 3 + Math.sin(grown * Math.PI) * 0.15 + thing.hurt * 0.05), heading: spot.heading, tilt: Math.sin(now * 2.2 + id) * 0.04 });
        particles.draw({ shape: Shape.Puff, flat: true, x: spot.x, y: spot.y, z: 0.028, size: 0.62, color: '#ffffff', alpha: 0.75 });
        particles.draw({ shape: Shape.Ring, flat: true, param: 0.17, x: spot.x, y: spot.y, z: 0.035, size: 0.52, color, alpha: 0.9 });
        if (Math.random() < dt * 5) this.effects.flake(spot.x, spot.y);
        continue;
      }
      const walks = ability?.walks !== undefined;
      const moving = Math.hypot(spot.dx, spot.dy) > 0.01;
      const hop = walks && moving ? Math.abs(Math.sin(now * 13 + id)) * 0.09 : 0;
      this.batch(`helper ${thing.color} ${walks}`, () => helperModel(thing.color, walks), 0.025).put({
        x: spot.x + shake, y: spot.y, z: hop, size: 1.12, heading: spot.heading,
      });
      particles.draw({ shape: Shape.Ring, flat: true, param: 0.17, x: spot.x, y: spot.y, z: 0.035, size: 0.5, color, alpha: 0.9 });
    }

    for (const p of this.pickups) {
      p.age += dt;
      const [id, kind, x, y, fromX, fromY] = p.wire;
      const t = Math.min(1, p.age / 0.5);
      const px = (fromX + (x - fromX) * t) / 100;
      const py = (fromY + (y - fromY) * t) / 100;
      const z = 0.5 + (t < 1 ? Math.sin(t * Math.PI) * 1.1 : Math.sin(now * 3 + id) * 0.07);
      const star = kind === 'star';
      this.batch(kind, star ? starModel : powerModel, 0.03).put({ x: px, y: py, z, size: star ? 1 : 0.85, heading: Math.PI / 2 + now * 2.2 + id });
      particles.draw({ shape: Shape.Puff, flat: true, x: px, y: py, z: 0.03, size: 0.25, color: '#1b1430', alpha: 0.25 });
      particles.draw({ shape: Shape.Glow, flat: true, x: px, y: py, z: 0.04, size: 0.85, color: star ? '#ffd23f' : '#a67bff', alpha: 0.5 + Math.sin(now * 4 + id) * 0.15 });
    }

    for (const [id, owner, src, x, y, until] of this.pools.values()) {
      const view = this.fighters[owner];
      const pool = view && poolOf(view.def, src);
      if (!pool) continue;
      const left = (until - step) / TICK_RATE;
      const alpha = clamp(left * 2, 0, 1);
      const [px, py] = [x / 100, y / 100];
      if (pool.burns) {
        this.drawStuck(id, abilityOf(view.def, src), px, py, alpha, view.color, pool);
        continue;
      }
      const size = pool.radius * (1 + Math.sin(now * 3 + id) * 0.02);
      particles.draw({ shape: Shape.Area, flat: true, param: 0.05, x: px, y: py, z: 0.032, size, color: pool.color, alpha: alpha * 1.4 });
      particles.draw({ shape: Shape.Ring, flat: true, param: 0.035, x: px, y: py, z: 0.034, size, color: view.color, alpha });
      if (Math.random() < dt * 14 * pool.radius) {
        const turn = Math.random() * Math.PI * 2;
        const reach = Math.sqrt(Math.random()) * pool.radius * 0.9;
        particles.emit({ shape: Shape.Puff, x: px + Math.cos(turn) * reach, y: py + Math.sin(turn) * reach, z: 0.08, size: 0.13, grow: 0, color: pool.color, life: 0.5, dz: 1, solid: true });
      }
    }

    for (const view of this.fighters) {
      if (!view.present || !view.has(Flag.Riding)) continue;
      if (view.sailing) {
        const speed = Math.hypot(view.dx, view.dy);
        // Up and down on waves that only this ship has.
        this.batch('ship', shipModel, 0.03).put({ x: view.x, y: view.y, z: 0.04 + Math.sin(now * 3.4) * 0.04, size: 1.36, heading: view.heading, roll: Math.sin(now * 3.4 + 1) * 0.045, tilt: Math.sin(now * 2.6) * 0.05 });
        this.effects.sail(view.x, view.y, view.heading, speed > 1, dt);
        view.rolled += speed * dt;
        if (speed > 1 && Math.floor(view.rolled / 2.2) !== Math.floor((view.rolled - speed * dt) / 2.2)) this.noise('waves', view.x, view.y, 0.7);
        continue;
      }
      if (view.farming) {
        const speed = Math.hypot(view.dx, view.dy);
        const [cx, cy] = [Math.cos(view.heading), Math.sin(view.heading)];
        this.batch('tractor', tractorModel, 0.03).put({ x: view.x, y: view.y, z: Math.abs(Math.sin(now * 13)) * 0.02, size: 1.12, heading: view.heading, roll: Math.sin(now * 13) * 0.015, tilt: Math.sin(now * 17) * 0.015 });
        if (Math.random() < dt * 14) particles.emit({ shape: Shape.Fume, param: Math.random(), x: view.x + cx * 0.7 - cy * 0.11, y: view.y + cy * 0.7 + cx * 0.11, z: 1.25, size: 0.09, grow: 0.26, color: '#6d7480', alpha: 0.6, life: 0.7, dx: -cx * 0.7, dy: -cy * 0.7, dz: 0.9 });
        view.rolled += speed * dt;
        if (speed > 1 && Math.floor(view.rolled / 0.4) !== Math.floor((view.rolled - speed * dt) / 0.4)) for (const side of [-0.48, 0.48]) this.effects.dust(view.x - cx * 0.6 - cy * side, view.y - cy * 0.6 + cx * side, '#c9a878');
        continue;
      }
      if (view.boarding) {
        const [cx, cy] = [Math.cos(view.heading), Math.sin(view.heading)];
        this.batch('snowboard', snowboardModel, 0.03).put({ x: view.x + cx * 0.02, y: view.y + cy * 0.02, z: 0, size: 1.15, heading: view.heading });
        continue;
      }
      if (view.dribbling) {
        // The ball runs from one foot to the other.
        const [cx, cy] = [Math.cos(view.heading), Math.sin(view.heading)];
        const speed = Math.hypot(view.dx, view.dy);
        view.rolled += speed * dt;
        const [far, side] = [0.46 + Math.abs(Math.sin(view.rolled * 2.2)) * 0.2 * Math.min(1, speed), Math.sin(view.rolled * 2.2) * 0.13];
        const [bx, by] = [view.x + cx * far - cy * side, view.y + cy * far + cx * side];
        const { attack } = view.def;
        const color = attack.kind === 'shoot' && attack.look.shape === 'football' ? attack.look.color : '#ffffff';
        this.batch(`ball ${color}`, () => projectileShape('football', color), 0.1).put({ x: bx, y: by, z: 0.24, size: 0.24, heading: view.heading, roll: view.rolled / 0.24 });
        this.particles.draw({ shape: Shape.Puff, flat: true, x: bx, y: by, z: 0.03, size: 0.24, color: '#1b1430', alpha: 0.3 });
        continue;
      }
      const smoke = view.def.super.kind === 'buff' && view.def.super.ride?.smoke;
      if (smoke) this.effects.fumes(view.x, view.y, view.heading, Math.hypot(view.dx, view.dy) > 1, smoke, dt);
      this.batch('scooter', scooterModel, 0.03).put({ x: view.x, y: view.y, z: 0, size: 1, heading: view.heading });
    }
    this.drawBall(dt, step);
    for (const batch of this.batches.values()) batch.end();
  }

  private drawBall(dt: number, step: number): void {
    const { ball } = this;
    if (!ball || !ball.track.newest) return;
    let { x, y } = ball.track.at(step);
    if (ball.holder === this.match.you && this.me.alive) {
      // Your own ball sticks to your foot, without any delay.
      x = this.me.x + Math.cos(this.me.heading) * 0.42;
      y = this.me.y + Math.sin(this.me.heading) * 0.42;
    }
    const moved = Math.hypot(x - ball.x, y - ball.y);
    const heading = moved > 0.002 ? Math.atan2(y - ball.y, x - ball.x) : 0;
    ball.roll += Math.min(moved, 1) / 0.26;
    ball.x = x;
    ball.y = y;
    this.batch('ball', () => projectileShape('football', '#ffffff'), 0.1).put({ x, y, z: 0.27, size: 0.27, heading, roll: ball.roll });
    this.particles.draw({ shape: Shape.Puff, flat: true, x, y, z: 0.03, size: 0.27, color: '#1b1430', alpha: 0.3 });
    if (ball.holder < 0) {
      this.particles.draw({ shape: Shape.Dashes, flat: true, param: 0.1, x, y, z: 0.04, size: 0.62 + Math.sin(this.now * 5) * 0.05, color: '#ffd23f', alpha: 0.9 });
      if (moved > 0.1 && dt > 0) this.effects.dust(x, y, '#ffffff');
    }
  }

  private placePlates(): void {
    if (this.tile !== this.stage.tile) {
      this.tile = this.stage.tile;
      // Names and health bars grow with the arena.
      this.node.style.setProperty('--tile', `${this.tile.toFixed(2)}px`);
    }
    for (const view of this.fighters) {
      if (!view.present) continue;
      this.plates.place(view.plate, view.x, view.height + 0.5, view.y);
    }
    for (const { plate, track, wire, body } of this.things.values()) {
      const spot = track.newest;
      if (spot && wire[1] === 0) this.plates.placeFixed(plate, spot.x, 1.4, spot.y);
      // A whole wall of full bars would only be in the way.
      else if (wire[1] === 4 && wire[5] === wire[6]) plate.show(false);
      else if (spot && wire[1] === 4) this.plates.placeFixed(plate, spot.x, 1.35, spot.y);
      else if (spot) this.plates.place(plate, spot.x, wire[1] === 2 ? 2.3 : wire[1] === 3 ? 2 : body ? body.height * body.root.scale.y + 0.35 : 1.4, spot.y);
    }
  }

  /** Frees everything. The app takes `node` off the page itself when it shows the next screen. */
  dispose(): void {
    this.controls.dispose();
    this.hud.dispose();
    this.plates.dispose();
    for (const view of this.fighters) {
      view.dispose();
      // The next match has other outfits. Only the normal ones come back all the time.
      if (view.player.skin) forgetModel(view.def.id);
    }
    for (const thing of this.things.values()) this.forget(thing);
    for (const batch of this.batches.values()) batch.dispose();
    this.flights.dispose();
    this.aimView.dispose();
    this.particles.dispose();
    this.arena.dispose();
    this.stage.dispose();
  }
}
