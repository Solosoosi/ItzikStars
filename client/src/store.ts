// What the game remembers on this device: your name, brawler and settings.

import { BRAWLERS, findBrawler } from '../../shared/brawlers/index.ts';
import type { Kit } from '../../shared/kit.ts';
import { type Drawing, readDraft } from '../../shared/maps/drawn.ts';
import { MODES } from '../../shared/modes/index.ts';
import type { ModeId } from '../../shared/modes/types.ts';
import type { BotSetting } from '../../shared/protocol.ts';
import { phone } from './phone.ts';
import { noStats, type Stats } from './stats.ts';
import type { Quality } from './view/stage.ts';

export interface Saved {
  /** Proves to the server that it is you when you come back after losing signal. */
  token: string;
  name: string;
  brawler: string;
  /** The chosen star power and add-ons, for every brawler where somebody chose. */
  kits: Record<string, Kit>;
  mode: ModeId;
  /** The map you like, for every mode where you chose one. */
  maps: Partial<Record<ModeId, string>>;
  /** The maps that you drew, the newest first. Some may not be finished. */
  drawings: Drawing[];
  /** How good the computer players are when you play alone. */
  bots: Exclude<BotSetting, 'off'>;
  sound: boolean;
  /** The phone shakes a little when something hits you. */
  buzz: boolean;
  /** Matches won on this device. */
  wins: number;
  /** Everything else that is counted, see `stats.ts`. */
  stats: Stats;
  quality: Quality;
  /** How simple the picture had to be the last time, and on which day that was. */
  simple: { level: number; day: number };
  /** On phones the matches take the whole screen, without the bars of the browser. */
  fullscreen: boolean;
  /** Missing until somebody chooses one: then it follows the phone. */
  language?: 'en' | 'he';
  /** In the app: the address of the game website, if it is not the usual one. */
  server: string;
}

const KEY = 'itzikstars';

export const newToken = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
};

function load(): Saved {
  const fresh: Saved = {
    token: newToken(),
    name: '',
    brawler: BRAWLERS[0].id,
    kits: {},
    mode: MODES[0].id,
    maps: {},
    drawings: [],
    bots: 'normal',
    sound: true,
    buzz: true,
    wins: 0,
    stats: noStats(Date.now()),
    quality: 'auto',
    simple: { level: 0, day: 0 },
    fullscreen: true,
    server: '',
  };
  try {
    const known = JSON.parse((phone ? phone.load() : localStorage.getItem(KEY)) || '{}') as Partial<Saved>;
    const saved = { ...fresh, ...known, stats: { ...fresh.stats, ...known.stats } };
    // A brawler or mode may have been removed since the last visit.
    if (!findBrawler(saved.brawler)) saved.brawler = fresh.brawler;
    if (!MODES.some((m) => m.id === saved.mode)) saved.mode = fresh.mode;
    saved.drawings = (Array.isArray(saved.drawings) ? saved.drawings : []).map(readDraft).filter((d) => d !== null);
    return saved;
  } catch {
    // Private windows and embedded pages may not allow saving. The game works without it.
    return fresh;
  }
}

export const saved: Saved = load();

export function save(change: Partial<Saved>): void {
  Object.assign(saved, change);
  try {
    // Another tab may have changed something in the meantime, but this tab's choice wins.
    if (phone) phone.save(JSON.stringify(saved));
    else localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Nothing to do: it stays for this visit only.
  }
}

const today = (): number => Math.floor(Date.now() / 86_400_000);

/** How simple the picture should be when the game starts. On another day it tries something prettier again. */
export const simpleBefore = (): number => (saved.simple.day === today() ? saved.simple.level : saved.simple.level - 1);

export const keepSimple = (level: number): void => {
  if (level !== saved.simple.level || saved.simple.day !== today()) save({ simple: { level, day: today() } });
};

// Keep a new token right away. With another one after a reload, the server would take you for somebody else.
save({});
