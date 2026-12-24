// The language of the game. The English text is its own key:  t('Play again')
// A text that is missing in `he.ts` does not pass the type check.

import type { Ability, BrawlerDef } from '../../../shared/brawlers/types.ts';
import type { GameMap } from '../../../shared/maps/types.ts';
import type { ModeDef } from '../../../shared/modes/types.ts';
import { save, saved } from '../store.ts';
import { BOTS, HEBREW, ORDINALS } from './he.ts';

export type Language = 'en' | 'he';
export type Text = keyof typeof HEBREW;

/** Hebrew phones start in Hebrew. `iw` is what some old Androids call it. */
const usual: Language = /^(he|iw)\b/i.test(navigator.language ?? '') ? 'he' : 'en';

let current: Language = saved.language ?? usual;

export const language = (): Language => current;
export const hebrew = (): boolean => current === 'he';

/** Tells the page which language it is in, so that menus run from right to left. */
export function applyLanguage(): void {
  document.documentElement.lang = current;
  document.documentElement.dir = current === 'he' ? 'rtl' : 'ltr';
}

export function setLanguage(next: Language): void {
  current = next;
  save({ language: next });
  applyLanguage();
}

/** Says something in the chosen language. `{n}` in the text is replaced by `values.n`. */
export function t(text: Text, values?: Record<string, string | number>): string {
  const words: string = current === 'he' ? HEBREW[text] : text;
  return values ? words.replace(/\{(\w+)\}/g, (whole, key: string) => String(values[key] ?? whole)) : words;
}

// ------------------------------------------------- texts that belong to things

export const modeName = (mode: ModeDef): string => (hebrew() ? mode.hebrew.name : mode.name);
export const modeGoal = (mode: ModeDef): string => (hebrew() ? mode.hebrew.goal : mode.goal);
export const mapName = (map: GameMap): string => (hebrew() && map.hebrew) || map.name;

export const brawlerName = (def: BrawlerDef): string => (hebrew() && def.hebrew?.name) || def.name;
export const brawlerTitle = (def: BrawlerDef): string => (hebrew() && def.hebrew?.title) || def.title;

/** The Hebrew words of an attack, a super or a gadget. A second attack without its own words uses those of the first one. */
function hebrewWords(def: BrawlerDef, ability: Ability): { name: string; description: string; shout?: string } | undefined {
  const words = def.hebrew;
  if (ability === def.super) return words?.super;
  // First the second one: whoever chose it has it in both places.
  if (ability === def.secondGadget) return words?.secondGadget;
  if (ability === def.gadget) return words?.gadget;
  if (ability === def.secondAttack && words?.secondAttack) return words.secondAttack;
  const other = def.otherSupers?.indexOf(ability) ?? -1;
  return other >= 0 ? words?.otherSupers?.[other] : words?.attack;
}

/** Name and description of an attack, a super or a gadget. */
export function abilityWords(def: BrawlerDef, ability: Ability): { name: string; description: string } {
  const own = hebrew() ? hebrewWords(def, ability) : undefined;
  return { name: own?.name ?? ability.name, description: own?.description ?? ability.description };
}

/** Name and description of a star power or a blue add-on. */
export const upgradeWords = (upgrade: { name: string; description: string; hebrew: { name: string; description: string } }): { name: string; description: string } =>
  hebrew() ? upgrade.hebrew : upgrade;

/** What somebody yells while using an ability, if anything. */
export const shoutOf = (def: BrawlerDef, ability: Ability): string | undefined =>
  (hebrew() && hebrewWords(def, ability)?.shout) || ability.shout;

/** The name of a player. Computer players have a Hebrew name too. */
export const playerName = (player: { name: string; bot?: boolean }): string =>
  (hebrew() && player.bot !== false && BOTS[player.name]) || player.name;

/** 1st, 2nd, 3rd... In Hebrew it follows the word for "place". */
export function ordinal(place: number): string {
  if (hebrew()) return ORDINALS[place] ?? String(place);
  const ending = place % 10 === 1 && place !== 11 ? 'st' : place % 10 === 2 && place !== 12 ? 'nd' : place % 10 === 3 && place !== 13 ? 'rd' : 'th';
  return `${place}${ending}`;
}
