// What the game remembers on this device: your name, brawler and settings.

import { BRAWLERS, findBrawler } from '../../shared/brawlers/index.ts';
import { MODES } from '../../shared/modes/index.ts';
import type { ModeId } from '../../shared/modes/types.ts';
import type { BotSetting } from '../../shared/protocol.ts';
import type { Quality } from './view/stage.ts';

export interface Saved {
  /** Proves to the server that it is you when you come back after losing signal. */
  token: string;
  name: string;
  brawler: string;
  mode: ModeId;
  /** How good the computer players are when you play alone. */
  bots: Exclude<BotSetting, 'off'>;
  sound: boolean;
  quality: Quality;
  /** Address of the game server. Empty means: the website this page came from. */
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
    mode: MODES[0].id,
    bots: 'normal',
    sound: true,
    quality: 'auto',
    server: '',
  };
  try {
    const known = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    const saved = { ...fresh, ...known };
    // A brawler or mode may have been removed since the last visit.
    if (!findBrawler(saved.brawler)) saved.brawler = fresh.brawler;
    if (!MODES.some((m) => m.id === saved.mode)) saved.mode = fresh.mode;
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
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Nothing to do: it stays for this visit only.
  }
}
