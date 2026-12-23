import { football, football5 } from './football.ts';
import { hill } from './hill.ts';
import { knockout, knockout5 } from './knockout.ts';
import { safe } from './safe.ts';
import { duos, showdown, trios } from './showdown.ts';
import { starGrab, starGrab5 } from './starGrab.ts';
import { training } from './training.ts';
import type { ModeDef, ModeId } from './types.ts';

/** Every game mode, in the order players see them. The training ground has its own button. */
export const MODES: ModeDef[] = [starGrab, football, knockout, safe, hill, starGrab5, football5, knockout5, showdown, duos, trios];

export const findMode = (id: string): ModeDef | undefined => [...MODES, training].find((mode) => mode.id === (id as ModeId));
