// What a brawler is made of. Every field has a note, so your editor explains it
// while you type. To make a new brawler, copy `_template.ts`.

import type { SPEEDS } from '../config.ts';

/** A color such as '#ff8800'. */
export type Color = string;

// ---------------------------------------------------------------- abilities

/** Extra things that happen to an enemy who gets hit. */
export interface HitEffects {
  /** Makes them walk slower. `percent: 40` means 40% slower. */
  slow?: { percent: number; seconds: number };
  /** They cannot move or attack for this many seconds. */
  stun?: number;
  /** Extra damage spread over a few seconds. `damage` is the total. With `poison` it bubbles green instead of burning, with `smoke` it is grey. */
  burn?: { damage: number; seconds: number; poison?: boolean; smoke?: boolean };
  /** Pushes them away by this many tiles. A minus number pulls them in, but never past you. */
  knockback?: number;
  /** Heals you by this share of the damage. `0.5` is half. */
  lifesteal?: number;
}

/** What a flying thing looks like. */
export type ProjectileShape =
  | 'bullet'
  | 'laser'
  | 'ball'
  | 'football'
  | 'star'
  | 'wave'
  | 'note'
  | 'bottle'
  | 'bomb'
  | 'rocket'
  | 'card'
  | 'pizza'
  | 'book'
  | 'cloud'
  /** The brawler's own head! It is gone from the shoulders until it lands. `color` is the hair. */
  | 'head'
  | 'sandal'
  | 'crate'
  | 'carrot'
  | 'melon'
  | 'heart'
  | 'cup'
  | 'sandwich'
  | 'drop'
  /** A wobbly slice of cold jelly with meat and carrots in it. */
  | 'jelly'
  /** A carton of milk. `color` is what the milk looks like by now. */
  | 'milk'
  /** A big lump of rock and mud. */
  | 'boulder'
  /** A brown bottle full of foam. */
  | 'rootbeer'
  | 'headphones'
  /** Clothes that somebody has worn before. */
  | 'shirt'
  | 'jeans'
  | 'sock'
  /** A small sun with a big smile. */
  | 'sunshine'
  /** A long spear from the Olympics. `color` is the cord around it. */
  | 'javelin'
  /** Not for flying, but for `holds`. */
  | 'pistol'
  /** A bottle of water, for `drinks`. */
  | 'water'
  /** A computer, for `hack`. */
  | 'laptop'
  /** A slimy green ball. */
  | 'snot'
  /** Rolls on the floor. */
  | 'barrel'
  /** A shopping cart full of food. It flies in a high bow, lands on its wheels and rolls on. */
  | 'cart'
  | 'dumbbell'
  /** As long as a finger, straight from the hammer. */
  | 'nail'
  /** A lump of rock with flat sides, thrown with the free hand. */
  | 'stone'
  /** A big balloon with a knot. It swells on the way and goes off with a bang. */
  | 'balloon'
  /** A small striped tube that bursts into a colorful cloud. */
  | 'cloud stick'
  /** A giant open hand. `color` is the skin. */
  | 'hand'
  /** Heavy and shiny, with three holes for the fingers. It rolls on the floor. */
  | 'bowling ball'
  /** Bent and striped. It turns around itself all the way. */
  | 'boomerang'
  /** The flat one for cricket. Not for flying, but for `holds`. */
  | 'cricket bat'
  /** A bat for table tennis, for `holds`. */
  | 'paddle'
  /** For `holds`, too. */
  | 'guitar'
  /** A big one. For `holds`. */
  | 'hammer'
  /** Layers of biscuits and cream. */
  | 'cake'
  /** Heavy, and on a rope that goes back to whoever threw it. */
  | 'anchor'
  /** A garland of flowers that turns like a wheel. */
  | 'garland'
  | 'sausage'
  /** A piece of wood that is thick at the top and at the bottom, as in the card game with the fast hands. */
  | 'totem'
  | 'snowball'
  /** Fire. With `cloud` it burns on for a moment where it ends. */
  | 'flame'
  /** Another brawler, head first! `friend` says who. */
  | 'friend';

export interface ProjectileLook {
  shape: ProjectileShape;
  color: Color;
  /** Only for the shape 'friend': the `id` of the brawler who flies. */
  friend?: string;
  /** The next ones look like these, one after the other. */
  others?: ProjectileLook[];
}

interface AbilityText {
  /** Shown on the brawler's card. */
  name: string;
  /** One short sentence for the brawler's card. */
  description: string;
  /** Seconds before the next attack can start. Default 0.45. */
  cooldown?: number;
  /** What they yell while doing it. Everybody sees it in a speech bubble. */
  shout?: string;
  /** Only so many times out of 100. Leave out to yell every time. */
  shoutsOften?: number;
  /** For those who never know what comes next: this is shown on the button. */
  badge?: string;
}

export interface Bullet {
  damage: number;
  /** Damage at the very end of its range. It grows on the way there, starting with `damage`. */
  farDamage?: number;
  /** Gives teammates it touches this much health. */
  heal?: number;
  /** How far it flies, in tiles. Short is 5, normal is 7-8, sniper is 10. */
  range: number;
  /** Tiles per second. Slow is 8, normal is 11, very fast is 16. */
  speed: number;
  /** How wide it is (radius in tiles). It is drawn exactly this big, and it hits what it touches. Default 0.18. */
  size?: number;
  /** Flies through enemies and hits all of them. */
  pierce?: boolean;
  /**
   * A cloud. It slows down and grows to this `size` on the way, hangs in the air for `stays` seconds
   * at the end, and hurts whoever is inside again `every` so many seconds. The clouds of one attack
   * count as one: standing in two of them is not worse.
   */
  cloud?: { size: number; stays: number; every: number };
  /** How many times it bounces off walls. */
  bounces?: number;
  /**
   * Where it ends or hits something, it breaks into `count` of these. They fly off in a circle:
   * two of them go left and right, six go everywhere.
   */
  splits?: Bullet & { count: number };
  /**
   * Turns around at the first enemy, a wall or the end of its range, and flies back into the hand.
   * On the way back it hits everybody it did not hit before. It only reloads once it is back.
   */
  returns?: boolean;
  /** After a hit it goes on to the closest other enemy `within` so many tiles, this many `times`. */
  leaps?: { times: number; within: number };
  /**
   * Bounces along the floor so many `times`. Every time it touches the floor, or somebody, it splashes:
   * first `splash` tiles wide, and `grows` tiles more each time. With `pierce` it does not stop at somebody.
   */
  skips?: { times: number; splash: number; grows: number };
  /** When it hits nobody it stays in the ground, but only the last `most` of them. Goes with a pool that `burns`. */
  sticks?: Pool & { most: number };
  /** Destroys walls and bushes on its way. */
  breaksWalls?: boolean;
  effects?: HitEffects;
  look: ProjectileLook;
}

/** Fires bullets: a shotgun, a burst, a sniper shot, a sound wave... */
export interface ShootAbility extends AbilityText, Bullet {
  kind: 'shoot';
  /** Bullets that leave at the same moment, side by side in a fan. Default 1. */
  bullets?: number;
  /** How wide the fan is, in degrees. */
  spread?: number;
  /** Repeat the shot this many times (a burst). Default 1. */
  bursts?: number;
  /** Seconds between the shots of a burst. Default 0.1. */
  burstDelay?: number;
  /** The fan opens wide and closes again: all bullets meet at the spot you aim at. */
  meets?: boolean;
  /** Every shot of a burst is turned by this many degrees, so a fan becomes a spiral. */
  turns?: number;
  /** Something to hold only while shooting this. */
  holds?: ProjectileLook;
  /** Where it comes from. Usually the hands. For `behind` they turn around first. */
  from?: 'nose' | 'behind';
  /** So many shots out of 100 fly somewhere else, just like that. */
  misses?: number;
  /** Keeps coming for as long as the button is held. Goes with a big `ammo` and a short `cooldown`. */
  stream?: boolean;
}

/** A puddle, fire or cloud that stays on the ground. */
export interface Pool {
  radius: number;
  seconds: number;
  /** Damage every second to enemies standing in it. */
  damage?: number;
  /** Healing every second to your team standing in it. */
  heal?: number;
  slow?: { percent: number; seconds: number };
  /** Sets the first enemy who steps on it on fire, and then it is gone. */
  burns?: { damage: number; seconds: number };
  color: Color;
}

/** Something that flies in an arc and explodes where it lands. */
export interface Thrown {
  damage: number;
  /** Size of the explosion, in tiles. */
  radius: number;
  /** Tiles per second in the air. Default 9. */
  speed?: number;
  /** Seconds to shake it over the head first, with the face to the camera. Give the ability a longer `cooldown` as well. */
  shake?: number;
  /** Not shaken for those seconds, but blown up with the mouth, bigger with every breath. */
  inflates?: boolean;
  /** Throw several, landing around the target. Default 1. */
  count?: number;
  /** How far apart several throws land, in tiles. */
  scatter?: number;
  /** The others land in a row across the way you throw, not in a circle. */
  row?: boolean;
  breaksWalls?: boolean;
  effects?: HitEffects;
  /** Leaves something on the ground after the explosion. */
  pool?: Pool;
  look: ProjectileLook;
}

/** Throws something over walls. */
export interface ThrowAbility extends AbilityText, Thrown {
  kind: 'throw';
  /** How far it can be thrown, in tiles. */
  range: number;
}

/** Hits everyone right in front: fists, a bat, a spin... */
export interface PunchAbility extends AbilityText {
  kind: 'punch';
  damage: number;
  /** Reach in tiles. 2.5 is normal. */
  range: number;
  /** How wide the swing is, in degrees. 90 is normal, 360 is a full spin. */
  angle: number;
  /** Hit this many times in a row. Default 1. */
  hits?: number;
  /** Seconds between those hits. Default 0.12. */
  hitDelay?: number;
  /** Terrible technique: every hit goes up to this many degrees to the wrong side. */
  wild?: number;
  /** No fist, but a scream so loud that it hurts. */
  yell?: boolean;
  /** Not a swing of the arms, but a party, a thunderstorm, a glow, a pull with both arms, a spin like a top, or an angry foot. */
  style?: 'confetti' | 'lightning' | 'glow' | 'grab' | 'spin' | 'stomp';
  /** Something to swing only this time. */
  holds?: ProjectileLook;
  effects?: HitEffects;
  color: Color;
}

/** Moves the brawler fast, hitting everyone on the way or on landing. */
export interface DashAbility extends AbilityText {
  kind: 'dash';
  /** 0 when only what it `drops` hurts. */
  damage: number;
  /** How far, in tiles. */
  range: number;
  /** Tiles per second. A dash is 12, a jump is 9. */
  speed: number;
  /** Jump over walls and land on the chosen spot instead of running. */
  jump?: boolean;
  /** How high a jump goes, in tiles. Out of the picture is 7, and it takes longer to come down. */
  height?: number;
  /** A jump that comes down on the enemy closest to the chosen spot, even if they walk away. */
  hunts?: boolean;
  /** How many jumps in a row. The next ones go to the closest enemy, or where you steer. */
  hops?: number;
  /** Leaves `count` of these behind, `scatter` tiles around the place where it started. A good way out. */
  drops?: Thrown & { count: number; scatter: number };
  /** Hangs on to this in the air, such as a balloon. */
  holds?: ProjectileLook;
  /** A jump that turns around in the air and comes down sitting. */
  sits?: boolean;
  /** A jump with a somersault, backwards. */
  flip?: boolean;
  /** Flies head first and turns around and around, like a screw going into a wall. */
  drill?: boolean;
  /** Flies feet first and kicks with both legs instead of running. */
  kick?: boolean;
  /** Slides along the grass on one side, with one leg out in front. */
  slides?: boolean;
  /** Is there at once, on the other side of any wall. */
  teleport?: boolean;
  /** Holds on to the first enemy it reaches and hugs them hard. `damage` is for all squeezes together. */
  hugs?: { seconds: number; squeezes: number };
  /** Size of the hit around you when you land, in tiles. */
  radius?: number;
  breaksWalls?: boolean;
  effects?: HitEffects;
  color: Color;
}

/** Helps you, or your whole team when `radius` is set. */
export interface BuffAbility extends AbilityText {
  kind: 'buff';
  /** Also helps teammates this close, in tiles. Leave out to help only yourself. */
  radius?: number;
  /** Health given back at once. */
  heal?: number;
  /** Take less damage. `percent: 50` halves it. */
  shield?: { percent: number; seconds: number };
  /** Walk faster. `percent: 30` means 30% faster. */
  speed?: { percent: number; seconds: number };
  /** Hits harder and attacks faster. `damage: 30` means 30% more, `rate: 50` means 50% faster. With `grows` the second gadget does twice as much and the third one three times, until a knockout. */
  pump?: { damage: number; rate: number; seconds: number; grows?: boolean };
  /** Gets red with anger for as long as `pump` lasts. */
  rage?: boolean;
  /** Types for `typing` seconds. After that no enemy can use a super for `seconds`. */
  hack?: { typing: number; seconds: number; stun?: { radius: number; seconds: number }; look: ProjectileLook };
  /** What they drink or eat while doing it. */
  drinks?: ProjectileLook;
  /** All attacks are back at once. */
  reloads?: boolean;
  /** Walks on top of walls. Shots still reach them there, but fists do not. */
  climbs?: { seconds: number };
  /** Back to the place where they were so many seconds ago, with the health they had there if that was more. */
  rewinds?: { seconds: number };
  /** Down on the floor for a few push-ups first. */
  pushups?: boolean;
  /** What comes out of them for everybody close by. */
  sends?: 'music' | 'hearts' | 'melons';
  /**
   * Rides a scooter, a snowboard or a tractor, turns into a cargo ship, or runs with a football at the feet, as long
   * as `speed` lasts. With `damage` it runs over everybody in the way. `smoke` is the color of the
   * smoke that comes along.
   */
  ride?: { damage?: number; effects?: HitEffects; smoke?: Color; as?: 'cargo ship' | 'snowboard' | 'dribble' | 'tractor' };
  /** Dances, and hits everybody inside `radius` (in tiles) every so many seconds. Walking while dancing is fine. */
  dance?: { seconds: number; every: number; damage: number; radius: number; effects?: HitEffects };
  /** Shoots twice as many bullets as usual. */
  double?: { seconds: number };
  /**
   * Nobody on the other team sees them, wherever they walk. It works like a bush: attacking or getting
   * hurt shows them for a moment, and so does standing very close to somebody.
   */
  hides?: { seconds: number };
  /** Cannot be knocked out for so long: a last bit of health always stays. */
  stands?: { seconds: number };
  /** An emoji that pops up over the head. */
  says?: string;
  /** Only one of these happens, and nobody knows which one. */
  oneOf?: Omit<BuffAbility, keyof AbilityText | 'kind' | 'color' | 'oneOf'>[];
  color: Color;
}

/** Places a helper that fights for you: a turret that stays, or a pet that walks. Or a spot that heals, or a wall. */
export interface SummonAbility extends AbilityText {
  kind: 'summon';
  /** How far away you can place it, in tiles. */
  range: number;
  hp: number;
  /** Seconds until it disappears. Leave out: it stays until somebody breaks it, or until you place the next one. */
  seconds?: number;
  /** Tiles per second for a pet that walks. Leave out for a turret. */
  walks?: number;
  /** So many come at once. Default 1. */
  count?: number;
  /** 1 is normal, 1.5 is a giant that is easier to hit. */
  size?: number;
  /** They dig themselves out of the ground, and that takes a moment. */
  digs?: boolean;
  /** Looks like a person instead of a machine. */
  body?: Look;
  /**
   * A house stands there first, and helpers come out of it, one every `every` seconds. After `count` of
   * them it is empty. Without `count` they never stop coming, but only `most` of them fight at the same time.
   */
  house?: { hp: number; count?: number; most?: number; every: number; sign: string };
  /** What it shoots, and how often (`every` is seconds between shots). */
  weapon?: Bullet & { every: number };
  /** Everybody of your team this close (in tiles) gets so much health every second, you too. */
  heals?: { radius: number; amount: number };
  /**
   * A wall right across the way you aim, `count` blocks long (5 when you leave it out). Nobody walks through it,
   * and shots of the other team stop at it, but your own team shoots over it. Every block has `hp` of its own.
   */
  wall?: boolean;
  /** Ducks behind it, and nobody can hurt them for so many seconds, or until they attack. */
  ducks?: number;
  /** Three balls of snow with a hat, a scarf and a carrot. */
  snowman?: boolean;
  /** Looks exactly like whoever places it, name and all. */
  decoy?: boolean;
  /** Goes off with a bang when somebody breaks it, or when its time is over. */
  bursts?: { damage: number; radius: number; effects?: HitEffects };
  color: Color;
}

export type Ability = ShootAbility | ThrowAbility | PunchAbility | DashAbility | BuffAbility | SummonAbility;

/** A super is any ability plus how hard it is to earn. */
export type SuperAbility = Ability & {
  /** Damage you must deal with normal attacks to fill it. About 5-9 good hits, e.g. 7000. */
  charge: number;
};

/** The picture on the green button. They are drawn in client/src/ui/logos.ts. */
export type GadgetLogo =
  | 'sandwich' | 'head' | 'music' | 'confetti' | 'bat' | 'shield' | 'pistol' | 'pull' | 'kick' | 'wall' | 'aura' | 'lightning' | 'muscle'
  | 'reload' | 'crown' | 'climb' | 'dreidel' | 'teleport' | 'leap' | 'bowling' | 'boomerang' | 'parkour' | 'melon' | 'twin' | 'undo' | 'hands'
  | 'fart' | 'disguise' | 'cancel' | 'smash' | 'cake' | 'anchor' | 'foam' | 'guitar' | 'garland' | 'stomp' | 'snowman' | 'hammer' | 'clothes'
  | 'avner' | 'boycott' | 'rocket' | 'shake' | 'life' | 'tractor' | 'firewall' | 'avalanche' | 'tackle' | 'pouch' | 'listen' | 'helium' | 'pocket'
  | 'water' | 'jump';

/** The green button. Any ability, as often as it recharges. It does not fill the super. */
export type GadgetAbility = Ability & {
  /** Players know what it does from this picture. Everybody has their own. */
  logo: GadgetLogo;
  /** Seconds until it works again. 12 to 20: the better it is, the longer it takes. */
  recharge: number;
};

// -------------------------------------------------- star powers and add-ons

/** Something good that a perk gives for a moment, or at once. */
export interface Reward {
  /** So many hundredths of full health. */
  heal?: number;
  /** So many attacks come back right away, counted for somebody who has 3. All of them is always 3. */
  ammo?: number;
  /** Fills this much of the super, out of 100. */
  charge?: number;
  speed?: { percent: number; seconds: number };
  /** Takes less damage. */
  armor?: { percent: number; seconds: number };
  /** Hits harder. */
  damage?: { percent: number; seconds: number };
}

/** What a star power or a blue add-on does all the time. Numbers without a note are out of 100. */
export interface Perk {
  /** Blue extra health. It comes back after `wait` seconds without being hit. */
  shield?: { hp: number; wait: number };
  /** Heals so much faster while nobody bothers them. */
  healing?: number;
  /** Heals this share of full health every second, even in a fight. */
  calm?: number;
  /** Attacks come back so much faster. */
  reload?: number;
  /** The super fills up so much faster. */
  charge?: number;
  /** Takes so much less damage. */
  armor?: number;
  /** Slowing, stunning and pushing work so much less. */
  tough?: number;
  /** Whoever gets hit cannot hide in a bush for so many extra seconds. */
  sight?: number;
  /** Inside bushes: walks faster, and heals this share of full health every second. */
  bush?: { speed?: number; heal?: number };
  /** Only while health is `below` this. */
  low?: { below: number; damage?: number; reload?: number; speed?: number; armor?: number };
  /** Everybody else within `radius` tiles loses `damage` health every second, or fills the super a bit every second. */
  aura?: { radius: number; damage?: number; charge?: number; color: Color };
  /** Takes less damage while a helper is around. */
  guards?: { armor: number };
  /** Every so many seconds, one hit just misses. */
  dodge?: number;
  /** Once per life: heals as soon as health is `below` this. `emoji` pops up over the head. */
  snack?: { below: number; heal: number; emoji: string };
  afterAttack?: Reward;
  afterSuper?: Reward;
  afterKnockout?: Reward;
}

/** Every field can be left out, all the way down. */
type Partly<T> = T extends readonly unknown[] ? T : T extends object ? { [K in keyof T]?: Partly<T[K]> } : T;

/** Players pick one of two. It changes numbers of the brawler (`change`), does something new (`perk`), or both. */
export interface StarPower {
  name: string;
  /** One short sentence that says what is different. */
  description: string;
  hebrew: { name: string; description: string };
  /** New numbers. `{ attack: { bullets: 3 } }` leaves everything else about the attack as it is. */
  change?: Partly<Pick<BrawlerDef, 'hp' | 'speed' | 'reload' | 'ammo' | 'attack' | 'secondAttack' | 'super'>>;
  perk?: Perk;
}

// -------------------------------------------------------------------- looks

export type HairStyle =
  | 'short'
  | 'messy'
  | 'fringe'
  /** Short sides, and a wild heap on top that falls over the forehead. */
  | 'tousled'
  | 'bowl'
  | 'crop'
  /** Very short, combed to the front, in a clean line over the forehead. */
  | 'trim'
  | 'shaggy'
  | 'curtain'
  | 'wavy'
  | 'curly'
  | 'curly top'
  /** A thick heap of curls that falls over the forehead, down to the eyebrows. */
  | 'curly fringe'
  | 'short curls'
  | 'mop'
  | 'mullet'
  | 'buzz'
  | 'spiky'
  | 'afro'
  | 'side'
  | 'long'
  | 'ponytail'
  | 'bun'
  | 'mohawk'
  | 'bald on top';
export type BeardStyle = 'stubble' | 'mustache' | 'goatee' | 'full' | 'long';
export type GlassesStyle = 'round' | 'square' | 'sunglasses' | 'shades' | 'pixels' | 'goggles';
export type HatStyle =
  | 'cap'
  | 'backwards cap'
  | 'beanie'
  | 'bucket'
  | 'kippah'
  /** A knitted cap that covers the whole top of the head. `accent` is its pattern. */
  | 'knitted cap'
  | 'chef'
  | 'crown'
  | 'headband'
  | 'headphones'
  | 'helmet'
  | 'cowboy'
  | 'captain'
  | 'party'
  | 'straw hat'
  | 'top hat'
  | 'wizard'
  /** With horns. */
  | 'viking'
  /** Metal with a crest in the `accent` color. */
  | 'spartan'
  | 'pirate'
  /** Open in front, with golden glass above. */
  | 'space helmet'
  /** Covers everything but the eyes. `accent` is the band. */
  | 'ninja'
  | 'bear hood'
  | 'bunny ears'
  | 'flower crown';
export type ShirtStyle =
  | 'tshirt'
  | 'polo'
  | 'long sleeves'
  | 'tank top'
  | 'hoodie'
  | 'jacket'
  | 'jersey'
  | 'suit'
  | 'apron'
  | 'sweater'
  /** A soft fleece jacket with a zip, open over a shirt in the accent color. */
  | 'fleece'
  /** Warm and with squares, open over a white T-shirt. `accent` is the color of the squares. */
  | 'flannel';
/** A small drawing on the shirt. */
export type PrintStyle = 'hand' | 'tractor' | 'dancers' | 'badge' | 'scribble' | 'poster' | 'frame' | 'target';
export type PantsStyle = 'long' | 'cargo' | 'shorts' | 'cargo shorts' | 'skirt';
export type ItemStyle =
  | 'none'
  | 'blaster'
  | 'shotgun'
  | 'sniper'
  | 'gloves'
  | 'bat'
  | 'bottle'
  | 'pan'
  | 'guitar'
  | 'microphone'
  | 'speaker'
  | 'wrench'
  | 'phone'
  | 'gamepad'
  | 'football'
  | 'book'
  | 'cart'
  | 'megaphone'
  | 'dumbbell'
  | 'crate'
  | 'cup'
  | 'sandwich'
  | 'paddle'
  | 'pitchfork'
  /** `accent` is the handle. */
  | 'hammer';
export type FaceStyle =
  | 'happy'
  | 'laugh'
  | 'smile'
  | 'grin'
  | 'goofy'
  | 'cool'
  | 'proud'
  | 'pout'
  | 'grumpy'
  | 'angry'
  | 'sleepy'
  | 'surprised';
export type ExtraStyle =
  | 'backpack'
  | 'cape'
  | 'scarf'
  | 'chain'
  /** A thick one and a thin one. */
  | 'silver chains'
  | 'beads'
  /** A wide necklace with many rows of colorful beads. */
  | 'bead collar'
  | 'belt'
  | 'strap'
  /** A small bag on a strap, in front of the hip. */
  | 'pouch'
  /** On a string, tied to the back. */
  | 'balloon'
  | 'watch'
  | 'gold watch'
  | 'earrings'
  | 'freckles'
  /** Three small dark spots on the left side of the face. */
  | 'moles'
  | 'blush'
  /** White face, with black around the eyes and on the lips. */
  | 'face paint'
  /** For faces that show teeth. */
  | 'braces'
  | 'barefoot'
  /** High boots with thick soles. */
  | 'boots'
  /** Bandages around the lower arms. */
  | 'wraps'
  /** The left hand always has the first and the last finger up. Goes well with the pose 'rock'. */
  | 'rock hand'
  /** Long curls that hang down in front of the ears. */
  | 'sidelocks'
  /** A garland of flowers around the neck. */
  | 'flowers';

/**
 * How somebody is built. A brawler has to be easy to tell apart even as a black shadow, so
 * be bold here. 1 is normal, 0.5 is half and 2 is double, except for the last two.
 */
export interface BodyShape {
  head?: number;
  /** How long the upper body and the legs are. */
  chest?: number;
  legs?: number;
  /** How thick the legs are. */
  thighs?: number;
  feet?: number;
  /** How thick the arms are, and how long. */
  arms?: number;
  reach?: number;
  hands?: number;
  /** 0 is normal. -1 is narrow at the top, 1 is a V. */
  shoulders?: number;
  /** 0 is flat, 1 is round. */
  belly?: number;
  /** 1 is a six-pack that shows through a tight shirt. */
  sixPack?: number;
}

/** What makes a face somebody's own. 0 is normal, -1 and 1 are as far as it should go. */
export interface HeadShape {
  /** A wide or a narrow face. */
  wide?: number;
  /** A long or a short face. */
  long?: number;
  /** A wide or a narrow jaw. */
  jaw?: number;
  /** A pointed or a round chin. */
  chin?: number;
  cheeks?: number;
  nose?: number;
  noseWide?: number;
  ears?: number;
  /** Size of the eyes. */
  eyes?: number;
  /** Eyes far from each other or close together. */
  apart?: number;
  /** One eye bigger than the other. */
  odd?: number;
  /** Thick or thin eyebrows. */
  brows?: number;
  /** Eyebrows that sit low, close to the eyes, or high. */
  browHigh?: number;
  lips?: number;
  /** A wide or a small mouth. */
  mouth?: number;
}

/** How the 3D character looks. Only `skin`, `shirt` and `pants` are needed. */
export interface Look {
  skin: Color;
  /** 1 is normal. 0.85 is short, 1.15 is tall. */
  height?: number;
  /** 1 is normal. 0.85 is skinny, 1.3 is big. */
  width?: number;
  head?: HeadShape;
  body?: BodyShape;
  /** `tips` is a lighter color for the ends of the hair. */
  hair?: { style: HairStyle; color: Color; tips?: Color };
  beard?: { style: BeardStyle; color?: Color };
  glasses?: { style: GlassesStyle; color?: Color };
  hat?: { style: HatStyle; color: Color; accent?: Color };
  face?: FaceStyle;
  eyes?: Color;
  shirt: {
    style: ShirtStyle;
    color: Color;
    accent?: Color;
    /** Short text on the front, such as a shirt number. */
    text?: string;
    /** A drawing on the front, in the accent color. */
    print?: PrintStyle;
    /** Too big: 0.5 hangs over the pants, 1 goes down to the knees. */
    baggy?: number;
  };
  /** `stripes` is a second color for thin lines. */
  pants: { style: PantsStyle; color: Color; stripes?: Color };
  shoes?: Color;
  item?: { style: ItemStyle; color?: Color; accent?: Color };
  extras?: ExtraStyle[];
  /** What the hands do while standing still. */
  pose?: 'thinking' | 'rock';
  /** Color for the scarf, cape, backpack, strap, wraps, beads, flowers or balloon. */
  extrasColor?: Color;
}

/** Another outfit. */
export interface Skin {
  name: string;
  hebrew: string;
  /** What is different. A shirt, hat or list of extras is written down whole, and the rest stays. Keep the hair and the face, so everybody knows who it is. */
  look: Partial<Look>;
  /** Another color for the card. */
  color?: Color;
}

// ------------------------------------------------------------------ brawler

export type Role = 'Fighter' | 'Tank' | 'Sniper' | 'Thrower' | 'Support' | 'Assassin' | 'Builder';

export interface BrawlerDef {
  /** A unique short name in lowercase letters, e.g. 'itzik'. Never change it later. */
  id: string;
  /** The name players see. Any language works. */
  name: string;
  /** A few funny words under the name. */
  title: string;
  role: Role;
  /** Background color of the brawler's card. */
  color: Color;
  /** Health. Weak is 4000, normal is 5000, tank is 8000. */
  hp: number;
  /** Bigger than the others, and easier to hit. 1.3 is 30% bigger. */
  size?: number;
  speed: keyof typeof SPEEDS;
  /** Seconds to get one attack back. Fast is 1, normal is 1.6, slow is 2.2. */
  reload: number;
  /** How many attacks they carry. Default 3. With more of them, each one should be weaker and come back faster. */
  ammo?: number;
  attack: Ability;
  /** Takes turns with `attack`: first that one, then this one, and so on. */
  secondAttack?: Ability;
  super: SuperAbility;
  /** The super is one of these or `super`, and nobody knows which one comes next. They share its `charge`. */
  otherSupers?: Ability[];
  /** `attack` and `secondAttack` do not take turns, but come as they like. */
  random?: boolean;
  /** Something from the life of the friend. Players choose this one or `secondGadget`. Never swap them later. */
  gadget?: GadgetAbility;
  /** The other one. During a match, the one that somebody chose stands in `gadget` (see `withKit`). */
  secondGadget?: GadgetAbility;
  /** A private joke: hurts only this one brawler (an `id`) so much more. `percent: 200` is three times as much. */
  grudge?: { against: string; percent: number };
  /** Players choose one of the two. Never swap them later: saved choices count on the order. */
  stars: [StarPower, StarPower];
  look: Look;
  /** Outfits that players unlock by winning. Two of them, and never swap them later. A golden one comes by itself. */
  skins?: Skin[];
  /**
   * The same words for players who use the game in Hebrew. Everything here can be left out,
   * then they see the English (or whatever you wrote above).
   */
  hebrew?: {
    name?: string;
    title?: string;
    attack?: { name: string; description: string; shout?: string };
    super?: { name: string; description: string; shout?: string };
    gadget?: { name: string; description: string; shout?: string };
    secondGadget?: { name: string; description: string; shout?: string };
    /** In the same order as `secondAttack` and `otherSupers`. */
    secondAttack?: { name: string; description: string; shout?: string };
    otherSupers?: { name: string; description: string; shout?: string }[];
  };
}
