// Every brawler in the game, in the order players see them.
// Made a new one? Import it here and add it to the list.

import { alon } from './alon.ts';
import { amon } from './amon.ts';
import { asif } from './asif.ts';
import { avinoam } from './avinoam.ts';
import { avner } from './avner.ts';
import { dolev } from './dolev.ts';
import { goni } from './goni.ts';
import { halias } from './halias.ts';
import { heiblum } from './heiblum.ts';
import { hillel } from './hillel.ts';
import { iftach } from './iftach.ts';
import { ili } from './ili.ts';
import { nine } from './nine.ts';
import { nir } from './nir.ts';
import { nitzan } from './nitzan.ts';
import { odex } from './odex.ts';
import { omrezi } from './omrezi.ts';
import { regevinho } from './regevinho.ts';
import { rotem } from './rotem.ts';
import { shabota } from './shabota.ts';
import { shaglil } from './shaglil.ts';
import { tima } from './tima.ts';
import { tomi } from './tomi.ts';
import type { BrawlerDef } from './types.ts';
import { yam } from './yam.ts';
import { yotkay } from './yotkay.ts';
import { yuval } from './yuval.ts';

export const BRAWLERS: BrawlerDef[] = [
  halias,
  heiblum,
  avinoam,
  odex,
  tima,
  iftach,
  yuval,
  omrezi,
  yotkay,
  avner,
  amon,
  nir,
  goni,
  regevinho,
  nitzan,
  shaglil,
  nine,
  ili,
  yam,
  shabota,
  asif,
  dolev,
  tomi,
  alon,
  hillel,
  rotem,
];

export const findBrawler = (id: string): BrawlerDef | undefined => BRAWLERS.find((b) => b.id === id);
