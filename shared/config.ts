// Numbers that shape the whole game. Change them here and both the server and
// every player's screen follow.

/** The address of the game website. Invite links point there, and the Android app looks there for news. */
export const WEBSITE = 'https://solosoosi.github.io/ItzikStars';

/**
 * The address of your own game server. The website on GitHub Pages and the Android app play there.
 * Leave it empty and it works without a server: whoever opens a room runs it on their own device,
 * and friends connect to that device.
 */
export const SERVER = 'https://itzikstars.onrender.com';

/** Where two devices find each other before they play. A free public service of the PeerJS project. */
export const MEETING_POINT = 'wss://0.peerjs.com/peerjs';

/**
 * They tell a device its own address on the internet, so that devices behind different routers find
 * a way to each other. Some networks (mobile data, schools) let nobody in. For those, add a server
 * that passes the match on: { urls: ['turn:…'], username: '…', credential: '…' }.
 */
export const PATHFINDERS: { urls: string[]; username?: string; credential?: string }[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
];

/** Where people get the Android app. GitHub builds it after every change. */
export const APP_DOWNLOAD = 'https://github.com/Solosoosi/ItzikStars/releases/latest/download/ItzikStars.apk';

/** Game steps per second. */
export const TICK_RATE = 30;
/** Length of one step in seconds. */
export const DT = 1 / TICK_RATE;

/** Seconds it takes a helper to dig themselves out of the ground. */
export const DIGGING = 0.9;

/** Nobody builds a wall right on their own toes, but at least this far away, in tiles. */
export const WALL_AWAY = 1.9;

/** Raise this when an old app can no longer talk to a new server, or when it would walk at another speed. */
export const PROTOCOL_VERSION = 27;

/** One tile is one unit, so every distance below is in tiles. */
export const BODY_RADIUS = 0.4;
/** Shots hit when they touch this circle around the feet. Not bigger than the body on the screen: nobody gets hit by something that flies past. */
export const HIT_RADIUS = 0.4;
/** Explosions, clouds and punches need more than a touch: this share of the circle has to be inside. */
export const EDGE = 0.6;

/** Walking speeds in tiles per second. */
export const SPEEDS = { slow: 2.2, normal: 2.4, fast: 2.6, 'very fast': 2.8 } as const;

export const MAX_AMMO = 3;
/** Seconds between two attacks when an ability does not say otherwise. */
export const DEFAULT_COOLDOWN = 0.45;
/** How many times a gadget works in one match, and the seconds from one time to the next. */
export const GADGET_USES = 3;
export const GADGET_WAIT = 4;
/** An attack pressed a moment too early still goes off when it can. */
export const FIRE_BUFFER = 0.3;

/** After this many quiet seconds a brawler starts to heal... */
export const REGEN_DELAY = 3;
/** ...by this share of full health every second. */
export const REGEN_SHARE = 0.13;

/** Attacking or being hit shows you to enemies for this long, even in a bush. */
export const REVEAL_SECONDS = 1;
/** Enemies this close see you inside a bush. */
export const BUSH_SIGHT = 2.3;

/** Nobody can hurt you for this long after you come back. */
export const SPAWN_SHIELD = 2;

export const PICKUP_RADIUS = 0.95;

/** What one power-up from a crate gives. */
export const POWER_DAMAGE = 0.1;
export const POWER_HP = 500;

/** The "3, 2, 1" before a match. */
export const INTRO_SECONDS = 3.5;

export const MAX_NAME_LENGTH = 14;

export const ticks = (seconds: number): number => Math.round(seconds * TICK_RATE);
