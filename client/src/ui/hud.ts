// Everything on top of the arena during a match: score, clock, who got whom,
// big messages, and the buttons.

import type { MatchView, PlayerView } from '../../../shared/protocol.ts';
import { EMOTES } from '../../../shared/protocol.ts';
import { findMode } from '../../../shared/modes/index.ts';
import type { ModeState, Practice } from '../../../shared/modes/types.ts';
import { playerName, t } from '../lang/index.ts';
import type { Portraits } from '../view/portraits.ts';
import { el, icon, type IconName, nameOf } from './dom.ts';
import { MODE_ICONS } from './parts.ts';

/** The buttons of the training ground. */
export interface PracticePanel {
  wishes: Practice;
  change(wishes: Partial<Practice>): void;
  /** Become somebody else. */
  swap(): void;
}

export type Tone = 'plain' | 'good' | 'bad' | 'gold';

const SCORE_ICONS: Record<string, IconName> = { ...MODE_ICONS, showdown: 'people' };
/** Knockouts in the corner: how many at once. */
const LINES = 3;

function practiceButtons({ wishes, change, swap }: PracticePanel): HTMLElement[] {
  const toggle = (name: keyof Practice, sign: IconName, words: string) => {
    const node = el('button', { class: 'wish', attrs: { 'aria-pressed': String(wishes[name]) } }, icon(sign), el('span', { text: words }));
    node.addEventListener('click', () => {
      change({ [name]: !wishes[name] });
      node.setAttribute('aria-pressed', String(wishes[name]));
    });
    return node;
  };
  return [
    el('button', { class: 'wish swap', tap: swap }, icon('swap'), el('span', { text: t('Change brawler') })),
    el('div', { class: 'wishes' }, toggle('super', 'bolt', t('Endless super')), toggle('fight', 'target', t('Dummies shoot'))),
  ];
}

export class Hud {
  readonly node = el('div', { class: 'hud' });
  /** Turns red for a moment when you are hit. */
  private readonly alarm = el('div', { class: 'alarm' });
  /** Glows while there is little health left. */
  private readonly danger = el('div', { class: 'danger' });
  private readonly feedList = el('div', { class: 'feed' });
  private readonly banner = el('div', { class: 'banner', attrs: { 'aria-live': 'polite' } });
  private readonly back = el('div', { class: 'comeback' });
  private readonly eyes = el('div', { class: 'watching' });
  private readonly clock = el('div', { class: 'clock' });
  /** Seconds left, as shown last time. */
  private left = Infinity;
  private readonly mine = el('b');
  private readonly theirs = el('b');
  /** Fill up on the way to the target. */
  private readonly myFill = el('i');
  private readonly theirFill = el('i');
  /** Everybody's face next to the score, in modes with two teams. */
  private readonly heads = new Map<number, HTMLElement>();
  private readonly holding = el('div', { class: 'holding' });
  private readonly emotes = el('div', { class: 'emotes' });
  private readonly signal = el('div', { class: 'signal' }, icon('wifi'), el('span', { text: t('Reconnecting…') }));
  private bannerTimer = 0;
  private readonly myTeam: number;
  private readonly match: MatchView;
  private readonly portraits: Portraits;
  private readonly onHold: (mine: boolean) => void;
  private readonly done: HTMLElement;
  private readonly grow: HTMLElement;
  private lastHolder = -1;
  private lastBack = '';
  private watched: PlayerView | null = null;

  constructor(options: {
    match: MatchView;
    portraits: Portraits;
    leave: () => void;
    /** Out for good, and enough seen. */
    done: () => void;
    /** Take the whole screen again. */
    fill: () => void;
    emote: (index: number) => void;
    /** Big changes on the scoreboard also make a sound. */
    onHold: (mine: boolean) => void;
    practice?: PracticePanel;
  }) {
    const { match } = options;
    this.match = match;
    this.portraits = options.portraits;
    this.myTeam = match.players[match.you].team;
    this.onHold = options.onHold;
    this.done = el('button', { class: 'btn sun', tap: options.done }, el('span', { text: t('Continue') }), icon('next', 'icon flip-me'));
    const mode = findMode(match.mode);
    const sign = SCORE_ICONS[match.mode] ?? 'star';

    const { practice } = options;
    const board = practice
      ? el('div', { class: 'board meter' }, icon('target'), this.mine, el('span', { text: t('damage') }), this.theirs, el('span', { text: t('per second') }))
      : mode?.teams
      ? el(
          'div',
          { class: 'board' },
          this.faces(true),
          el('div', { class: 'side mine' }, this.myFill, icon(sign), this.mine),
          this.clock,
          el('div', { class: 'side theirs' }, this.theirFill, this.theirs, icon(sign)),
          this.faces(false),
        )
      : el('div', { class: 'board' }, el('div', { class: 'side left' }, icon(sign), this.mine, el('small', { text: t(mode?.group ? 'teams left' : 'left') })));

    for (const [i, emoji] of EMOTES.entries()) {
      this.emotes.append(
        el('button', {
          text: emoji,
          tap: () => {
            options.emote(i);
            this.emotes.classList.remove('open');
          },
        }),
      );
    }
    this.grow = el('button', { class: 'round grow', tap: options.fill, attrs: { 'aria-label': t('Full screen') } }, icon('expand'));
    this.signal.hidden = this.eyes.hidden = this.grow.hidden = this.holding.hidden = true;
    if (practice) {
      this.measure(0, 0);
      this.node.classList.add('training');
      this.node.append(...practiceButtons(practice));
    }
    this.node.append(
      this.alarm,
      this.danger,
      board,
      this.holding,
      this.feedList,
      this.banner,
      this.back,
      this.eyes,
      el('button', { class: 'round exit', tap: options.leave, attrs: { 'aria-label': t('Leave the match') } }, icon('door')),
      el(
        'button',
        { class: 'round talk', tap: () => this.emotes.classList.toggle('open'), attrs: { 'aria-label': t('Send an emoji') } },
        icon('smile'),
      ),
      this.grow,
      this.emotes,
      this.signal,
    );
  }

  /** The training ground counts what you do, not who wins. */
  measure(damage: number, perSecond: number): void {
    this.mine.textContent = String(damage);
    this.theirs.textContent = String(Math.round(perSecond));
  }

  state(state: ModeState): void {
    if (this.node.classList.contains('training')) return;
    const teams = findMode(this.match.mode)?.teams;
    const score = teams && this.myTeam === 1 ? [state.score[1], state.score[0]] : state.score;
    const outOf = state.percent ? '%' : state.target ? `/${state.target}` : '';
    const target = state.percent ? 100 : state.target;
    this.score(this.mine, this.myFill, score[0], target, teams ? outOf : '');
    this.score(this.theirs, this.theirFill, score[1], target, outOf);
    if (state.time >= 0) {
      const seconds = String(state.time % 60).padStart(2, '0');
      this.clock.textContent = `${Math.floor(state.time / 60)}:${seconds}`;
      this.clock.classList.toggle('hurry', state.time <= 15);
      // The clock only ever goes up when a draw gets extra time.
      if (state.time > this.left + 20) this.say(t('Extra time!'), { tone: 'gold', small: t(this.match.mode === 'hill' ? 'Whoever gets ahead wins' : 'The next goal wins. Coming back takes longer now'), seconds: 3 });
      this.left = state.time;
    }
    const holder = state.countdown?.team ?? -1;
    const mine = holder === this.myTeam;
    this.holding.hidden = holder < 0;
    if (state.countdown) {
      this.holding.className = `holding ${mine ? 'mine' : 'theirs'}`;
      this.holding.textContent = `${t(mine ? 'Hold on!' : 'Stop them!')} ${state.countdown.seconds}`;
    }
    if (holder >= 0 && holder !== this.lastHolder) this.onHold(mine);
    this.lastHolder = holder;
  }

  /** One number on the board. It jumps when it goes up. */
  private score(node: HTMLElement, fill: HTMLElement, score: number, target: number | undefined, outOf: string): void {
    const text = String(score) + outOf;
    if (node.textContent === text) return;
    const up = node.textContent !== '' && score > parseInt(node.textContent ?? '', 10);
    node.textContent = text;
    fill.style.setProperty('--share', String(target ? Math.min(1, score / target) : 0));
    if (up) node.parentElement?.animate([{ scale: 1 }, { scale: 1.22, filter: 'brightness(1.5)' }, { scale: 1 }], { duration: 420, easing: 'ease-out' });
  }

  private faces(mine: boolean): HTMLElement {
    const team = this.match.players.filter((player) => (player.team === this.myTeam) === mine);
    for (const player of team) {
      const head = el('span', { class: `head${player.id === this.match.you ? ' me' : ''}` }, el('img', { attrs: { src: this.portraits.get(player.brawler, player.skin), alt: '' } }), el('i'));
      this.heads.set(player.id, head);
    }
    return el('div', { class: `heads ${mine ? 'mine' : 'theirs'}${team.length > 3 ? ' many' : ''}` }, ...team.map((player) => this.heads.get(player.id) ?? ''));
  }

  /** A big message in the upper part of the screen, so it never covers your brawler. */
  say(text: string, options: { tone?: Tone; small?: string; seconds?: number } = {}): void {
    clearTimeout(this.bannerTimer);
    this.banner.replaceChildren(
      el('div', { class: `shout ${options.tone ?? 'plain'}` }, el('span', { text }), options.small !== undefined && el('small', { text: options.small })),
    );
    if (options.seconds !== Infinity) {
      this.bannerTimer = window.setTimeout(() => this.banner.replaceChildren(), (options.seconds ?? 1.6) * 1000);
    }
  }

  /** 3, 2, 1, Go! */
  count(text: string, small = ''): void {
    clearTimeout(this.bannerTimer);
    const last = small === '';
    this.banner.replaceChildren(el('div', { class: `counting ${last ? 'go' : ''}` }, !last && el('small', { text: small }), el('b', { text })));
    if (last) this.bannerTimer = window.setTimeout(() => this.banner.replaceChildren(), 900);
  }

  quiet(): void {
    clearTimeout(this.bannerTimer);
    this.banner.replaceChildren();
  }

  private person(player: PlayerView): HTMLElement {
    const side = player.id === this.match.you ? 'me' : player.team === this.myTeam ? 'mate' : 'enemy';
    return el('span', { class: `who ${side}` }, el('img', { attrs: { src: this.portraits.get(player.brawler, player.skin), alt: '' } }), nameOf(playerName(player)));
  }

  /** Somebody is back in the match. */
  returned(id: number): void {
    this.heads.get(id)?.classList.remove('out');
  }

  knockout(victim: PlayerView, by: PlayerView | null, train = false): void {
    // The face goes dark, and lights up from below until they are back.
    const wait = findMode(this.match.mode)?.respawn;
    const head = this.heads.get(victim.id);
    if (head && wait) {
      head.classList.add('out');
      head.lastElementChild?.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], { duration: wait * 1000 });
    }
    const line = el('div', { class: 'line' }, by && this.person(by), icon(train ? 'train' : 'burst'), this.person(victim));
    this.feedList.append(line);
    if (by?.id === this.match.you) line.classList.add('yours');
    while (this.feedList.children.length > LINES) this.feedList.firstChild?.remove();
    setTimeout(() => line.classList.add('gone'), 3600);
    setTimeout(() => line.remove(), 4000);
  }

  /** Tells how long until you are back. An empty text hides it. */
  comeback(text: string, small = ''): void {
    if (text + small === this.lastBack) return;
    this.lastBack = text + small;
    this.back.replaceChildren(...(text ? [small && el('small', { text: small }), el('b', { text })].filter((part) => part !== '') : []));
  }

  /** Shows who you are watching after you are out, and the way out when it may take a while. */
  watching(player: PlayerView | null, wayOut = false): void {
    if (player !== this.watched) {
      this.watched = player;
      this.eyes.hidden = !player;
      this.eyes.replaceChildren(...(player ? [el('div', { class: 'eyes' }, t('Watching'), this.person(player)), this.done] : []));
    }
    this.done.hidden = !wayOut;
  }

  hurt(): void {
    this.alarm.classList.remove('on');
    void this.alarm.offsetWidth;
    this.alarm.classList.add('on');
  }

  /** Little health left, or not. */
  warn(on: boolean): void {
    this.danger.classList.toggle('on', on);
  }

  /** Zeros and ones fall over the screen for a moment. */
  codeRain(): void {
    const drops = Array.from({ length: 16 }, (_, i) => {
      const digits = Array.from({ length: 14 }, () => (Math.random() < 0.5 ? '0' : '1')).join('\n');
      return el('span', { text: digits, vars: { at: `${(i + 0.2 + Math.random() * 0.6) * 6.25}%`, wait: `${(Math.random() * 0.4).toFixed(2)}s` } });
    });
    const rain = el('div', { class: 'code-rain', attrs: { 'aria-hidden': 'true' } }, ...drops);
    this.node.prepend(rain);
    window.setTimeout(() => rain.remove(), 1700);
  }

  offerScreen(show: boolean): void {
    this.grow.hidden = !show;
  }

  online(ok: boolean): void {
    this.signal.hidden = ok;
  }

  dispose(): void {
    clearTimeout(this.bannerTimer);
    this.node.remove();
  }
}
