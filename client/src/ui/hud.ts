// Everything on top of the arena during a match: score, clock, who got whom,
// big messages, and the buttons.

import type { MatchView, PlayerView } from '../../../shared/protocol.ts';
import { EMOTES } from '../../../shared/protocol.ts';
import { findMode } from '../../../shared/modes/index.ts';
import type { ModeState } from '../../../shared/modes/types.ts';
import { playerName, t } from '../lang/index.ts';
import type { Portraits } from '../view/portraits.ts';
import { el, icon, type IconName, nameOf } from './dom.ts';

export type Tone = 'plain' | 'good' | 'bad' | 'gold';

const SCORE_ICONS: Record<string, IconName> = { starGrab: 'star', football: 'ball', knockout: 'burst', showdown: 'people', duos: 'pair', trios: 'trio' };
/** Knockouts in the corner: how many at once. */
const LINES = 3;

export class Hud {
  readonly node = el('div', { class: 'hud' });
  /** Turns red for a moment when you are hit. */
  private readonly alarm = el('div', { class: 'alarm' });
  private readonly feedList = el('div', { class: 'feed' });
  private readonly banner = el('div', { class: 'banner', attrs: { 'aria-live': 'polite' } });
  private readonly back = el('div', { class: 'comeback' });
  private readonly eyes = el('div', { class: 'watching' });
  private readonly clock = el('div', { class: 'clock' });
  private readonly mine = el('b');
  private readonly theirs = el('b');
  private readonly holding = el('div', { class: 'holding' });
  private readonly emotes = el('div', { class: 'emotes' });
  private readonly signal = el('div', { class: 'signal' }, icon('wifi'), el('span', { text: t('Reconnecting…') }));
  private bannerTimer = 0;
  private readonly myTeam: number;
  private readonly match: MatchView;
  private readonly portraits: Portraits;
  private readonly onHold: (mine: boolean) => void;
  private lastHolder = -1;
  private lastBack = '';
  private watched: PlayerView | null = null;

  constructor(options: {
    match: MatchView;
    portraits: Portraits;
    leave: () => void;
    emote: (index: number) => void;
    /** Big changes on the scoreboard also make a sound. */
    onHold: (mine: boolean) => void;
  }) {
    const { match } = options;
    this.match = match;
    this.portraits = options.portraits;
    this.myTeam = match.players[match.you].team;
    this.onHold = options.onHold;
    const mode = findMode(match.mode);
    const sign = SCORE_ICONS[match.mode] ?? 'star';

    const board = mode?.teams
      ? el(
          'div',
          { class: 'board' },
          el('div', { class: 'side mine' }, icon(sign), this.mine),
          this.clock,
          el('div', { class: 'side theirs' }, this.theirs, icon(sign)),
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
    this.signal.hidden = this.eyes.hidden = true;
    this.node.append(
      this.alarm,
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
      this.emotes,
      this.signal,
    );
  }

  state(state: ModeState): void {
    const teams = findMode(this.match.mode)?.teams;
    const score = teams && this.myTeam === 1 ? [state.score[1], state.score[0]] : state.score;
    const outOf = state.target ? `/${state.target}` : '';
    this.mine.textContent = String(score[0]) + (teams ? outOf : '');
    this.theirs.textContent = String(score[1]) + outOf;
    if (state.time >= 0) {
      const seconds = String(state.time % 60).padStart(2, '0');
      this.clock.textContent = `${Math.floor(state.time / 60)}:${seconds}`;
      this.clock.classList.toggle('hurry', state.time <= 15);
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
    return el('span', { class: `who ${side}` }, el('img', { attrs: { src: this.portraits.get(player.brawler), alt: '' } }), nameOf(playerName(player)));
  }

  knockout(victim: PlayerView, by: PlayerView | null): void {
    const line = el('div', { class: 'line' }, by && this.person(by), icon('burst'), this.person(victim));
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
    this.back.replaceChildren(...(text ? [el('small', { text: small }), el('b', { text })] : []));
  }

  /** Shows who you are watching after you are out. */
  watching(player: PlayerView | null): void {
    if (player === this.watched) return;
    this.watched = player;
    this.eyes.hidden = !player;
    this.eyes.replaceChildren(...(player ? [t('Watching'), this.person(player)] : []));
  }

  hurt(): void {
    this.alarm.classList.remove('on');
    void this.alarm.offsetWidth;
    this.alarm.classList.add('on');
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

  online(ok: boolean): void {
    this.signal.hidden = ok;
  }

  dispose(): void {
    clearTimeout(this.bannerTimer);
    this.node.remove();
  }
}
