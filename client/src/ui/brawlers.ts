// Pick your brawler and read what they can do.

import { BRAWLERS } from '../../../shared/brawlers/index.ts';
import type { Ability, BrawlerDef, GadgetAbility } from '../../../shared/brawlers/types.ts';
import { MAX_AMMO, SPEEDS } from '../../../shared/config.ts';
import { findGear, type GearId, GEARS } from '../../../shared/gears.ts';
import { gadgetsOf, withKit } from '../../../shared/kit.ts';
import { dress, skinsOf, WINS_FOR } from '../../../shared/skins.ts';
import { damageOf } from '../../../shared/sim/tactics.ts';
import type { App } from '../app.ts';
import { saved } from '../store.ts';
import { abilityWords, brawlerName, brawlerTitle, hebrew, t, type Text, upgradeWords } from '../lang/index.ts';
import { el, icon, type IconName, nameOf } from './dom.ts';
import { gadgetLogo } from './logos.ts';
import { button, face, GEAR_ICONS, iconButton, short } from './parts.ts';

const SPEED_WORDS: Record<BrawlerDef['speed'], Text> = { slow: 'Slow', normal: 'Normal', fast: 'Fast', 'very fast': 'Very fast' };

/** `share` from 0 to 1 is how full the bar is. */
const fact = (name: IconName, label: string, value: string, share: number): HTMLElement =>
  el('div', { class: `fact is-${name}`, vars: { share: Math.max(0.08, Math.min(1, share)).toFixed(2) } }, icon(name), el('dt', { text: label }), el('dd', { text: value }), el('i'));

/** How long a gadget takes to come back. */
const recharge = ({ recharge: seconds }: GadgetAbility): HTMLElement => el('span', { class: 'recharge' }, icon('clock'), t('{n} s', { n: seconds }));

const move = (def: BrawlerDef, ability: Ability, sign: HTMLElement, kind: string): HTMLElement => {
  const words = abilityWords(def, ability);
  return el(
    'div',
    { class: `move ${kind}` },
    sign,
    el('div', {}, el('h3', {}, el('bdi', { text: words.name }), 'recharge' in ability && recharge(ability as GadgetAbility)), el('p', { text: words.description, attrs: { dir: 'auto' } })),
  );
};

/** What one attack does when all of it hits. */
const fullDamage = (attack: Ability): number =>
  attack.kind === 'shoot' && !attack.cloud ? Math.max(attack.damage, attack.farDamage ?? 0) * (attack.bullets ?? 1) * (attack.bursts ?? 1) : attack.kind === 'punch' ? attack.damage * (attack.hits ?? 1) : attack.kind === 'throw' ? attack.damage * (attack.count ?? 1) : damageOf(attack);

type Page = 'powers' | 'star' | 'gadget' | 'gears' | 'outfits';

const heading = (def: BrawlerDef): HTMLElement[] => [
  el('header', {}, nameOf(brawlerName(def), 'name inked'), el('span', { class: 'role', text: t(def.role) })),
  el('p', { class: 'title', text: brawlerTitle(def), attrs: { dir: 'auto' } }),
];

function facts(def: BrawlerDef): HTMLElement[] {
  const damage = fullDamage(def.attack);
  const range = 'range' in def.attack ? def.attack.range : 0;
  const shots = def.ammo ?? MAX_AMMO;
  return [
    el(
      'dl',
      {},
      fact('heart', t('Health'), String(def.hp), def.hp / 9000),
      fact('shoe', t('Speed'), t(SPEED_WORDS[def.speed]), (SPEEDS[def.speed] - 1.9) / 0.95),
      fact('clock', t('Reload'), t('{n} s', { n: def.reload }), 1.25 - def.reload / 2.4),
      fact('fist', t('Damage'), String(damage), damage / 2200),
      fact('range', t('Range'), String(range), range / 10),
      fact('shots', t('Shots'), String(shots), shots / 8),
    ),
    move(def, def.attack, icon('target'), 'attack-info'),
    move(def, def.super, icon('bolt'), 'super-info'),
    ...(def.gadget ? [move(def, def.gadget, gadgetLogo(def.gadget.logo), 'gadget-info')] : []),
  ];
}

/** A big button for one of two. A tap counts at once. */
const oneOfTwo = (sign: HTMLElement, look: string, words: { name: string; description: string }, on: boolean, pick: () => void, more?: HTMLElement): HTMLElement =>
  el(
    'button',
    { class: `star-power ${look}`, attrs: { 'aria-pressed': String(on) }, tap: pick },
    sign,
    el('span', {}, el('b', {}, el('bdi', { text: words.name }), more), el('small', { text: words.description, attrs: { dir: 'auto' } })),
  );

function starPowers(app: App, def: BrawlerDef, again: () => void): HTMLElement[] {
  const kit = app.kitOf(def);
  const pick = (star: 0 | 1) => () => {
    app.equip(def, { ...kit, star });
    app.click('pick');
    again();
  };
  return [el('h4', { text: t('Your star power: pick one') }), ...([0, 1] as const).map((i) => oneOfTwo(icon('star'), '', upgradeWords(def.stars[i]), kit.star === i, pick(i)))];
}

/** What the green button does. */
function gadgets(app: App, def: BrawlerDef, again: () => void): HTMLElement[] {
  const kit = app.kitOf(def);
  const pick = (gadget: 0 | 1) => () => {
    app.equip(def, { ...kit, gadget });
    app.click('pick');
    again();
  };
  return [el('h4', { text: t('Your gadget: pick one') }), ...gadgetsOf(def).map((ability, i) => oneOfTwo(gadgetLogo(ability.logo), 'green', abilityWords(def, ability), kit.gadget === i, pick(i as 0 | 1), recharge(ability)))];
}

/** The blue add-ons. `latest` is the one whose words are shown. */
function addOns(app: App, def: BrawlerDef, latest: GearId, again: (latest: GearId) => void): HTMLElement[] {
  const kit = app.kitOf(def);
  const gear = (id: GearId, name: string) =>
    el(
      'button',
      {
        class: 'gear',
        attrs: { 'aria-pressed': String(kit.gears.includes(id)), 'aria-label': name, title: name },
        tap: () => {
          // The newest one stays, and the older one makes room.
          if (!kit.gears.includes(id)) app.equip(def, { ...kit, gears: [kit.gears[1], id] });
          app.click('pick');
          again(id);
        },
      },
      icon(GEAR_ICONS[id]),
    );
  const about = findGear(latest);
  const words = about && upgradeWords(about);
  return [
    el('h4', { text: t('Your add-ons: pick two') }),
    el('div', { class: 'gears' }, ...GEARS.map((g) => gear(g.id, upgradeWords(g).name))),
    el('p', { class: 'gear-words' }, el('b', { text: `${words?.name}:` }), ' ', words?.description ?? ''),
  ];
}

/** Outfits. Everybody can look at all of them, but you have to win some first. `shown` is the one on the stage. */
function outfits(app: App, def: BrawlerDef, shown: number, again: (shown: number) => void): HTMLElement[] {
  const kit = app.kitOf(def);
  const wins = saved.stats.brawlers[def.id]?.wins ?? 0;
  const names = [t('Normal'), ...skinsOf(def).map((skin) => (hebrew() ? skin.hebrew : skin.name))];
  const has = (skin: number) => wins >= WINS_FOR[skin];
  const card = (name: string, skin: number) =>
    el(
      'button',
      {
        class: `outfit${has(skin) ? '' : ' locked'}`,
        vars: { card: dress(def, skin).color },
        attrs: { 'aria-pressed': String(skin === shown) },
        tap: () => {
          if (has(skin)) app.equip(def, { ...kit, skin });
          app.click(has(skin) ? 'pick' : 'empty');
          app.paint(dress(def, skin));
          again(skin);
        },
      },
      face(app, def.id, skin),
      el('b', { text: name, attrs: { dir: 'auto' } }),
      has(skin) ? skin === kit.skin && el('i', { class: 'worn' }, icon('check')) : el('i', { class: 'still inked' }, icon('lock'), el('bdi', { text: `${wins}/${WINS_FOR[skin]}` })),
    );
  const left = WINS_FOR[shown] - wins;
  return [
    el('h4', { text: t('Win with {name} to get outfits', { name: brawlerName(def) }) }),
    el('div', { class: 'outfits' }, ...names.map(card)),
    el('p', { class: 'gear-words' }, el('b', { text: `${names[shown]}:`, attrs: { dir: 'auto' } }), ' ', has(shown) ? t('yours!') : left === 1 ? t('one more win with {name}.', { name: brawlerName(def) }) : t('{n} more wins with {name}.', { n: left, name: brawlerName(def) })),
  ];
}

/** Stays the same while you look at one brawler after the other. */
let page: Page = 'powers';

export function brawlersScreen(app: App): HTMLElement {
  let shown = app.looksAt;
  const info = el('section', { class: 'about' });
  const cards = BRAWLERS.map((def) => {
    const wins = saved.stats.brawlers[def.id]?.wins ?? 0;
    return el(
      'button',
      { class: 'card', vars: { card: def.color }, tap: () => look(def) },
      face(app, def.id, app.kitOf(def).skin),
      nameOf(brawlerName(def), 'name inked'),
      wins > 0 && el('span', { class: 'card-wins inked', attrs: { 'aria-label': `${t('Wins')}: ${wins}` } }, icon('cup'), short(wins)),
    );
  });
  const fill = (latest: GearId, outfit = app.kitOf(shown).skin) => {
    const tab = (name: Page, words: Text, sign: IconName) =>
      el(
        'button',
        {
          attrs: { 'aria-pressed': String(page === name), 'aria-label': t(words) },
          tap: () => {
            page = name;
            // Whoever stood there in an outfit that is still locked changes back.
            app.paint(app.dressed(shown));
            fill(latest);
          },
        },
        icon(sign),
        el('span', { class: 'word', text: t(words) }),
      );
    cards[BRAWLERS.indexOf(shown)]?.querySelector('.face')?.replaceWith(face(app, shown.id, app.kitOf(shown).skin));
    info.replaceChildren(
      ...heading(shown),
      el('div', { class: 'tabs', attrs: { role: 'group' } }, tab('powers', 'Powers', 'bolt'), tab('star', 'Star power', 'star'), tab('gadget', 'Gadget', 'gadget'), tab('gears', 'Add-ons', 'shield'), tab('outfits', 'Outfits', 'shirt')),
      // The numbers are the ones you get with your star power.
      ...(page === 'powers' ? facts(withKit(shown, app.kitOf(shown))) : page === 'star' ? starPowers(app, shown, () => fill(latest)) : page === 'gadget' ? gadgets(app, shown, () => fill(latest)) : page === 'gears' ? addOns(app, shown, latest, (gear) => fill(gear)) : outfits(app, shown, outfit, (skin) => fill(latest, skin))),
    );
  };
  const look = (def: BrawlerDef) => {
    shown = def;
    app.paint(app.dressed(def));
    fill(app.kitOf(def).gears[1]);
    cards.forEach((card, i) => card.setAttribute('aria-pressed', String(BRAWLERS[i] === def)));
  };
  const screen = el(
    'main',
    { class: 'brawlers' },
    app.stand(),
    el('header', { class: 'bar' }, iconButton('back', t('Back'), () => app.leavePicker(), 'flip'), el('h1', { class: 'inked', text: t('Brawlers') })),
    el('div', { class: 'cards', attrs: { 'data-keep': 'cards' } }, ...cards),
    info,
    el(
      'div',
      { class: 'row decide' },
      button(t('Try'), { icon: 'target', look: 'ink', big: true, tap: () => app.train(shown) }),
      button(t('Choose'), {
        icon: 'check',
        look: 'sun',
        big: true,
        tap: () => {
          app.choose(shown);
          app.click('pick');
          app.leavePicker();
        },
      }),
    ),
  );
  // The colors change once the screen is on the page.
  queueMicrotask(() => look(shown));
  return screen;
}
