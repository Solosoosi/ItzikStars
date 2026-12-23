// Every brawler in the game, in the order players see them.
// Made a new one? Import it here and add it to the list.

import { boomer } from './boomer.ts';
import { bruno } from './bruno.ts';
import { gizmo } from './gizmo.ts';
import { luna } from './luna.ts';
import { pepper } from './pepper.ts';
import { scout } from './scout.ts';
import type { BrawlerDef } from './types.ts';
import { zippy } from './zippy.ts';

export const BRAWLERS: BrawlerDef[] = [boomer, zippy, bruno, pepper, scout, luna, gizmo];

export const findBrawler = (id: string): BrawlerDef | undefined => BRAWLERS.find((b) => b.id === id);
