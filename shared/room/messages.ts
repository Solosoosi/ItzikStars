// Reads messages from players. Anyone can send anything to a room, so
// nothing gets through unless every part of it looks right.

import { findBrawler } from '../brawlers/index.ts';
import { MAX_NAME_LENGTH } from '../config.ts';
import { readKit } from '../kit.ts';
import { readDrawing } from '../maps/drawn.ts';
import { findMap } from '../maps/index.ts';
import { MODES } from '../modes/index.ts';
import type { ModeId } from '../modes/types.ts';
import type { BotSetting, ClientMessage, Setup, WireCommand } from '../protocol.ts';
import { cleanText } from '../text.ts';

const MAX_COMMANDS = 40;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** Makes a name safe to show. */
export const cleanName = (raw: unknown): string => cleanText(raw, MAX_NAME_LENGTH) || 'Player';

/** One of the modes that people play together. */
const isMode = (raw: unknown): raw is ModeId => MODES.some((mode) => mode.id === raw);

function readSetup(raw: unknown): Partial<Setup> | null {
  if (!isObject(raw)) return null;
  const setup: Partial<Setup> = {};
  if (isMode(raw.mode)) setup.mode = raw.mode;
  if (typeof raw.map === 'string' && (raw.map === '' || findMap(raw.map))) setup.map = raw.map;
  const drawn = raw.drawn === undefined ? null : readDrawing(raw.drawn);
  if (drawn) Object.assign(setup, { drawn, map: drawn.id });
  if (isInt(raw.size, 1, 5)) setup.size = raw.size;
  if (['off', 'easy', 'normal', 'hard'].includes(raw.bots as string)) setup.bots = raw.bots as BotSetting;
  if (raw.against === 'others' || raw.against === 'friends') setup.against = raw.against;
  return setup;
}

function readCommand(raw: unknown): WireCommand | null {
  if (!Array.isArray(raw)) return null;
  const [seq, move, slot, angle, distance] = raw;
  if (!isInt(seq, 1, 1e9) || !isInt(move, -1, 359)) return null;
  if (raw.length === 2) return [seq, move];
  if (raw.length !== 5 || (slot !== 0 && slot !== 1 && slot !== 4) || !isInt(angle, 0, 3600) || !isInt(distance, 0, 5000)) return null;
  return [seq, move, slot, angle, distance];
}

/** The message, or null when it is not one we understand. */
export function readMessage(text: string): ClientMessage | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw)) return null;
  switch (raw.t) {
    case 'hello':
      if (typeof raw.token !== 'string' || !/^[\w-]{16,64}$/.test(raw.token) || typeof raw.v !== 'number') return null;
      return {
        t: 'hello',
        v: raw.v,
        token: raw.token,
        name: cleanName(raw.name),
        brawler: typeof raw.brawler === 'string' ? raw.brawler : '',
        kit: readKit(raw.kit),
      };
    case 'quick':
      return isMode(raw.mode) ? { t: 'quick', mode: raw.mode, ...(typeof raw.map === 'string' && findMap(raw.map) && { map: raw.map }) } : null;
    case 'create':
      return { t: 'create', setup: readSetup(raw.setup) ?? {} };
    case 'join':
      return typeof raw.code === 'string' ? { t: 'join', code: raw.code.trim().toUpperCase().slice(0, 8) } : null;
    case 'leave':
      return { t: 'leave' };
    case 'me':
      return {
        t: 'me',
        ...(raw.name !== undefined && { name: cleanName(raw.name) }),
        ...(typeof raw.brawler === 'string' && findBrawler(raw.brawler) && { brawler: raw.brawler }),
        ...(raw.kit !== undefined && { kit: readKit(raw.kit) }),
        ...(isInt(raw.team, 0, 9) && { team: raw.team }),
      };
    case 'setup': {
      const setup = readSetup(raw.setup);
      return setup && { t: 'setup', setup };
    }
    case 'play':
      return { t: 'play', on: raw.on !== false };
    case 'exit':
      return { t: 'exit' };
    case 'kick':
      return typeof raw.id === 'string' ? { t: 'kick', id: raw.id.slice(0, 40) } : null;
    case 'ready':
      return { t: 'ready' };
    case 'in': {
      if (!Array.isArray(raw.c) || raw.c.length > MAX_COMMANDS) return null;
      const commands = raw.c.map(readCommand);
      return commands.every((c) => c !== null) ? { t: 'in', c: commands } : null;
    }
    case 'emote':
      return isInt(raw.e, 0, 20) ? { t: 'emote', e: raw.e } : null;
    case 'ping':
      return typeof raw.at === 'number' ? { t: 'ping', at: raw.at } : null;
    default:
      return null;
  }
}
