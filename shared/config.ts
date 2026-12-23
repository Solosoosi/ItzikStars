// Numbers that shape the whole game. Change them here and both the server and
// every player's screen follow.

/**
 * The address of your game website, such as 'https://itzikstars.onrender.com'.
 * Fill it in once the website is online. The Android app needs it to find your friends.
 */
export const WEBSITE = '';

/** Where people get the Android app. GitHub builds it after every change. */
export const APP_DOWNLOAD = 'https://github.com/Solosoosi/ItzikStars/releases/latest/download/ItzikStars.apk';

/** Game steps per second. */
export const TICK_RATE = 30;
/** Length of one step in seconds. */
export const DT = 1 / TICK_RATE;

/** Raise this when an old app can no longer talk to a new server. */
export const PROTOCOL_VERSION = 1;

/** One tile is one unit, so every distance below is in tiles. */
export const BODY_RADIUS = 0.4;
/** Slightly bigger than the walking size, so grazing shots count. */
export const HIT_RADIUS = 0.5;

/** Walking speeds in tiles per second. */
export const SPEEDS = { slow: 2.35, normal: 2.65, fast: 2.95, 'very fast': 3.25 } as const;

export const MAX_AMMO = 3;
/** Seconds between two attacks when an ability does not say otherwise. */
export const DEFAULT_COOLDOWN = 0.45;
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
