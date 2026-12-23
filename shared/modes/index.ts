import { football } from './football.ts';
import { knockout } from './knockout.ts';
import { duos, showdown, trios } from './showdown.ts';
import { starGrab } from './starGrab.ts';
import type { ModeDef, ModeId } from './types.ts';

/** Every game mode, in the order players see them. */
export const MODES: ModeDef[] = [starGrab, football, knockout, showdown, duos, trios];

export const findMode = (id: string): ModeDef | undefined => MODES.find((mode) => mode.id === (id as ModeId));
