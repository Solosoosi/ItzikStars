// The boss of the client: knows which screen is open, talks to the server or to
// the bots, and starts and ends matches.

import { BRAWLERS, findBrawler } from '../../shared/brawlers/index.ts';
import type { BrawlerDef } from '../../shared/brawlers/types.ts';
import { type Kit, readKit } from '../../shared/kit.ts';
import { dress, unlocked } from '../../shared/skins.ts';
import type { Drawing } from '../../shared/maps/drawn.ts';
import { findMode } from '../../shared/modes/index.ts';
import type { ModeId, Practice } from '../../shared/modes/types.ts';
import type { ErrorCode, MatchResults, MatchView, MemberView, RoomView, ServerMessage, Setup, Snapshot } from '../../shared/protocol.ts';
import { canFill, fillScreen, isFull, keepAwake, onFillChange } from './browser.ts';
import { dropDrawing, findAnyMap, findDrawing, isBookFull, isReady } from './drawings.ts';
import { Game } from './game/game.ts';
import { type Language, setLanguage, t, type Text } from './lang/index.ts';
import { apart, gameServer, inviteLink, previewOnly, versionAt, website } from './net/address.ts';
import { FRIENDS, HostLink, openName, roomName, STRANGERS } from './net/hosting.ts';
import { type Link, type LinkState, OnlineLink, SoloLink, socketTo } from './net/link.ts';
import { CallingWire } from './net/peers.ts';
import { reloadFor, rememberedRoom, rememberRoom } from './net/seat.ts';
import { claimToken } from './net/token.ts';
import { inApp, packed, phone, websiteFailed } from './phone.ts';
import type { Sound, SoundName } from './sound.ts';
import { addMatch } from './stats.ts';
import { keepSimple, save, saved, simpleBefore } from './store.ts';
import { brawlersScreen } from './ui/brawlers.ts';
import { el } from './ui/dom.ts';
import { friendsWindow, noServerWindow } from './ui/friends.ts';
import type { PracticePanel } from './ui/hud.ts';
import { homeScreen } from './ui/home.ts';
import { lobbyScreen } from './ui/lobby.ts';
import { matchesScreen } from './ui/matches.ts';
import { drawScreen } from './ui/draw.ts';
import { button, windowBox } from './ui/parts.ts';
import { ON_STAGE } from './ui/party.ts';
import { practiceWindow } from './ui/practice.ts';
import { resultsScreen } from './ui/results.ts';
import { statsScreen } from './ui/stats.ts';
import { OPENING, READING, versusScreen } from './ui/versus.ts';
import { waitingScreen } from './ui/waiting.ts';
import type { Portraits } from './view/portraits.ts';
import type { Mood, Showcase } from './view/showcase.ts';
import type { Quality, Screen } from './view/stage.ts';

export type Place = 'home' | 'brawlers' | 'matches' | 'draw' | 'lobby' | 'waiting' | 'match' | 'results' | 'stats';

const SCREENS = {
  home: homeScreen,
  brawlers: brawlersScreen,
  matches: matchesScreen,
  draw: drawScreen,
  lobby: lobbyScreen,
  waiting: waitingScreen,
  results: resultsScreen,
  stats: statsScreen,
};

/** Here you choose something and go back to where you came from. */
const PICKERS: Place[] = ['brawlers', 'matches', 'draw'];

/** How somebody in a room or in a match looks. */
const drawn = (who: { brawler: string; skin?: number }): BrawlerDef => dress(findBrawler(who.brawler) ?? BRAWLERS[0], who.skin);

const PROBLEMS: Record<ErrorCode, Text> = {
  'old-version': 'There is a newer version of the game.',
  'no-room': 'There is no room with this code.',
  'room-full': 'This room is full.',
  'server-full': 'The server is full right now. Try again in a minute.',
  'bad-message': 'Something went wrong. Try again.',
};

/** How long you see the winners dance before the results open. */
const DANCE = 2600;
/** So many steps of a match may wait for the arena to be drawn. */
const PATIENCE = 150;

/** Which version of the game this is. Set by the build, empty while making the game. */
const BUILD = (import.meta.env.VITE_BUILD as string | undefined) ?? '';
/** Seconds between two attempts to ask a sleeping website for its version. */
const ASK_AGAIN = 5;
/** How often we look for an open room without a server before we say that it does not work. */
const MAX_SEARCHES = 5;

export interface AppOptions {
  root: HTMLElement;
  /** The colored paper behind the menus. */
  paper: HTMLElement;
  screen: Screen;
  sound: Sound;
  portraits: Portraits;
  showcase: Showcase;
}

export class App {
  readonly sound: Sound;
  readonly portraits: Portraits;
  private readonly screen: Screen;
  private readonly showcase: Showcase;
  private readonly paper: HTMLElement;
  private readonly toasts = el('div', { class: 'toasts', attrs: { role: 'status' } });
  /** Hides the arena until it is ready. */
  private readonly curtain = el('div', { class: 'curtain' });
  private readonly windows = el('div', { class: 'windows' });
  private page: HTMLElement = el('main');

  room: RoomView | null = null;
  results: MatchResults | null = null;
  /** The outfit that the last match unlocked. */
  prize: { def: BrawlerDef; skin: number; worn: boolean } | null = null;
  linkState: LinkState = 'connecting';
  /** When the current attempt to reach the server started. */
  connectingSince = 0;

  private place: Place = 'home';
  /** Where the pickers go back to. */
  private before: Place = 'home';
  /** The training ground runs next to the room of your friends, which stays open. */
  private practice: { link: SoloLink; from: Place } | null = null;
  /** Stays the way you want it while you change brawlers. */
  private readonly wishes: Practice = { super: true, fight: false };
  /** The one you tried last. The brawler picker shows them when you come back. */
  private tried: BrawlerDef | null = null;
  /** The map on the desk of the map maker. */
  drawing: Drawing | null = null;
  /** What stands on the map screen when you come back from drawing. */
  private picked: Pick<Setup, 'mode' | 'map'> | null = null;
  private link: Link | null = null;
  private game: Game | null = null;
  /** The match that is about to start, and what the room said in the meantime. */
  private arrival: { build(): void; link: Link | null; since: number; pictures: number; built: boolean; early: [Snapshot, number | undefined][] } | null = null;
  private token = '';
  private startAgain = false;
  /** Counts how often we looked for others, and which mode we want to play with them. */
  private search: { mode: ModeId; tries: number } | null = null;
  private searchTimer = 0;
  private resultsTimer = 0;
  /** Until then somebody may be doing something. Work that can wait waits. In seconds. */
  private calmFrom = performance.now() / 1000 + 1.5;
  /** So many more seconds a new page slides in. Small pictures wait for that, so it does not stutter. */
  private settling = 0;
  /** A finger is on the screen, so the buttons must stay where they are. */
  private pressing = false;
  private stale = false;
  /** The version on the website, when it is not the one that is running here. */
  private newBuild: string | null = null;

  constructor(options: AppOptions) {
    const { root } = options;
    this.paper = options.paper;
    this.screen = options.screen;
    this.sound = options.sound;
    this.portraits = options.portraits;
    this.showcase = options.showcase;
    this.sound.on = saved.sound;
    this.screen.setQuality(saved.quality, simpleBefore());
    root.replaceChildren(this.page, this.curtain, this.windows, this.toasts);

    root.addEventListener('click', (e) => {
      if ((e.target as Element).closest('button')) this.sound.play('tap');
    });
    root.addEventListener('pointerdown', () => {
      this.pressing = true;
      this.calmFrom = performance.now() / 1000 + 0.8;
    }, { capture: true });
    const release = () => setTimeout(() => this.released(), 60);
    for (const kind of ['pointerup', 'pointercancel']) addEventListener(kind, release, { capture: true });
    addEventListener('keydown', (e) => e.key === 'Escape' && this.closeWindow());
    onFillChange(() => {
      this.refresh();
      this.game?.offerScreen(canFill && saved.fullscreen && !isFull());
    });
    this.draw(true);
  }

  /** Called once at the start, with the room code of an invite link if there was one. */
  async begin(invite: string): Promise<void> {
    this.token = await claimToken();
    if (websiteFailed) this.toast(t('Could not reach the game website.'), 'bad');
    else void this.lookForNewer();
    const mine = rememberedRoom();
    if (mine && (!invite || invite === mine.code)) {
      // Phones like to load a page again. A room that ran here is opened again, too.
      if (mine.key && !gameServer()) this.host(mine);
      else this.joinRoom(mine.code);
    }
    // The app opens the website like this when you were just about to play in a room.
    else if (invite && inApp) this.joinRoom(invite);
    else if (invite) this.invited(invite);
  }

  /** Someone opened an invite link. */
  invited(code: string): void {
    if (this.place === 'match' || this.room?.code === code) return;
    this.open(friendsWindow(this, code));
  }

  /**
   * The app brings its own copy of the game, so it opens at once and works
   * without internet. Here it asks the website if there is a newer one, with
   * new brawlers for example.
   */
  private async lookForNewer(): Promise<void> {
    if (previewOnly || !BUILD) return;
    // A page from a server hears about a new version when it connects.
    if (!packed && gameServer() && !apart) return;
    const site = website();
    if (packed && site.startsWith('http:')) {
      // A computer on your own Wi-Fi. Browsers do not let us ask it, but we may go there.
      this.newBuild = 'local';
      this.switchWhenIdle();
      return;
    }
    for (let tries = 0; tries < 20; tries++) {
      const build = await versionAt(site);
      if (build !== null) {
        if (build && build !== BUILD) this.newBuild = build;
        this.switchWhenIdle();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN * 1000));
    }
  }

  /** Changes to the newer version when nobody is in the middle of something. */
  private switchWhenIdle(): void {
    if (!this.newBuild || this.place !== 'home' || this.windows.childElementCount) return;
    if (this.pressing || document.activeElement instanceof HTMLInputElement) return;
    const build = this.newBuild;
    if (packed) this.toWebsite();
    else if (!gameServer() || apart) reloadFor(build);
    else return;
    this.newBuild = null;
  }

  private toWebsite(code = ''): void {
    phone?.open(`${website()}/${code && `#${code}`}`);
  }

  /** The app was told where the game website is. */
  useWebsite(address: string): void {
    save({ server: address });
    if (address) this.toWebsite();
    else this.closeWindow();
  }

  /** Changes to the newer version and returns to this room. False when there is no need to. */
  private switchInto(code: string): boolean {
    const build = this.newBuild;
    // A room on this device would be gone after loading the page again.
    if (!build || this.hosting) return false;
    this.newBuild = null;
    if (packed) {
      this.toWebsite(code);
      return true;
    }
    rememberRoom(code);
    return reloadFor(build);
  }

  /** The back button of a phone. False when there is nothing left to go back from. */
  back(): boolean {
    if (this.windows.childElementCount) this.closeWindow();
    else if (this.place === 'home') return false;
    else if (this.practice) this.leaveTraining();
    else if (this.place === 'match') this.askToLeave();
    else if (this.place === 'draw') this.leaveDrawing();
    else if (PICKERS.includes(this.place)) this.leavePicker();
    else if (this.place === 'stats') this.go('home');
    else if (this.place === 'results' && this.room?.kind === 'friends') this.go('lobby');
    else this.leaveRoom();
    return true;
  }

  /** One picture. `at` is its time, in seconds. */
  frame(dt: number, at: number): void {
    this.arrive(at);
    const game = this.place === 'match' ? this.game : null;
    // First this: a new sharpness empties the picture, and drawing fills it again.
    if (game) this.screen.watch(dt);
    game?.act(dt, at);
    this.link?.tick(dt);
    this.practice?.link.tick(dt);
    if (this.settling > 0) this.settling -= Math.min(dt, 0.05);
    else if (this.portraits.work(this.screen, !game && at > this.calmFrom)) {
      this.showcase.redraw();
      this.calmFrom = Math.max(this.calmFrom, at + 0.15);
    }
    if (!game) this.showcase.frame(dt);
    // The match may have ended just now.
    else if (game === this.game && this.place === 'match') game.draw(dt);
  }

  // --------------------------------------------------------------- screens

  go(place: Place): void {
    if (PICKERS.includes(place) && this.place !== 'match') {
      if (!PICKERS.includes(this.place)) this.before = this.place;
      this.tried = null;
      this.picked = null;
    }
    // Nobody is pulled into a match while they still choose.
    if (PICKERS.includes(place) && this.me?.ready) this.wait();
    const changed = place !== this.place;
    this.place = place;
    this.pressing = false;
    if (place !== 'match') {
      this.stopTraining();
      this.endGame();
      clearTimeout(this.resultsTimer);
    }
    this.paper.hidden = place === 'match';
    this.draw(changed);
    this.switchWhenIdle();
  }

  leavePicker(): void {
    // The room may have closed in the meantime.
    this.go(this.before === 'lobby' && this.room ? 'lobby' : 'home');
  }

  /** Draws the open screen again after something changed. */
  refresh(): void {
    // A button that moves away while you press it would swallow the tap.
    if (this.pressing) this.stale = true;
    else this.draw(false);
  }

  private released(): void {
    this.pressing = false;
    if (!this.stale) return;
    this.stale = false;
    this.draw(false);
  }

  private draw(entering: boolean): void {
    if (entering) this.settling = 0.35;
    this.stale = false;
    if (this.place === 'match') {
      if (this.game && this.page !== this.game.node) {
        this.page.replaceWith(this.game.node);
        this.page = this.game.node;
      }
      return;
    }
    const next = SCREENS[this.place](this);
    next.classList.add('screen');
    if (entering) next.classList.add('entering');
    // Lists stay scrolled to where they were, and keyboard players keep their place.
    const lists = [...this.page.querySelectorAll<HTMLElement>('[data-keep]')].map((n) => [n.dataset.keep, n.scrollTop] as const);
    const controls = [...this.page.querySelectorAll<HTMLElement>('button, input')];
    const focused = controls.indexOf(document.activeElement as HTMLElement);
    this.page.replaceWith(next);
    this.page = next;
    if (!entering) {
      for (const [name, top] of lists) next.querySelector<HTMLElement>(`[data-keep="${name}"]`)?.scrollTo(0, top);
      if (focused >= 0) next.querySelectorAll<HTMLElement>('button, input')[focused]?.focus({ preventScroll: true });
    }
    const { results } = this;
    if (this.place === 'lobby' && this.room?.kind === 'friends') {
      const others = this.room.members.filter((m) => m.id !== this.room?.you);
      this.paint(this.dressed(), 'normal', others.slice(0, ON_STAGE - 1).map(drawn), true, others.length ? [this.me, ...others].map((m) => m?.ready ?? false) : []);
    } else if (this.place !== 'results' || !results) this.paint(this.dressed());
    else {
      const me = results.rows.find((r) => r.id === results.you);
      const teams = findMode(results.mode)?.teams;
      const group = findMode(results.mode)?.group;
      const happy = teams ? results.winner === me?.team : (me?.place ?? 9) <= (group ? 2 : 3);
      const friends = teams || group ? results.rows.filter((r) => r.team === me?.team && r !== me) : [];
      this.paint(
        this.prize?.worn ? this.dressed() : me ? drawn(me) : this.dressed(),
        happy ? 'happy' : results.winner < 0 ? 'normal' : 'sad',
        friends.slice(0, 2).map(drawn),
      );
    }
  }

  /** Puts this brawler on the stage. The paper behind takes on their color. */
  paint(def: BrawlerDef, mood?: Mood, friends?: BrawlerDef[], wide?: boolean, ready?: boolean[]): void {
    this.showcase.show(def, mood, friends, wide, ready);
    this.paper.style.setProperty('--world', def.color);
  }

  /** The part of a screen where the 3D brawler stands. */
  stand(): HTMLElement {
    const node = el('div', { class: 'stand', attrs: { 'aria-hidden': 'true' } });
    this.showcase.standIn(node);
    return node;
  }

  open(content: HTMLElement): void {
    const shade = el('div', { class: 'shade' }, content);
    shade.addEventListener('pointerdown', (e) => e.target === shade && this.closeWindow());
    this.windows.replaceChildren(shade);
  }

  closeWindow(): void {
    this.windows.replaceChildren();
  }

  toast(text: string, tone: 'plain' | 'bad' | 'good' = 'plain'): void {
    const node = el('div', { class: `toast ${tone}`, text });
    this.toasts.replaceChildren(node);
    setTimeout(() => node.remove(), 3600);
  }

  click(name: SoundName): void {
    this.sound.play(name);
  }

  // --------------------------------------------------------- your settings

  get brawler(): BrawlerDef {
    return findBrawler(saved.brawler) ?? BRAWLERS[0];
  }

  /** Who stands on the stage of the brawler picker first. */
  get looksAt(): BrawlerDef {
    return this.tried ?? this.brawler;
  }

  /** The map you want in this mode. Empty is a surprise. */
  wishFor(mode: ModeId): string {
    const id = saved.maps[mode] ?? '';
    const drawing = findDrawing(id);
    if (drawing && !isReady(drawing)) return '';
    return findAnyMap(id)?.modes.includes(mode) ? id : '';
  }

  /** The same, ready to send. A map that you drew goes along, because nobody else knows it. */
  private wish(mode: ModeId, map = this.wishFor(mode)): Pick<Setup, 'mode' | 'map' | 'drawn'> {
    return { mode, map, drawn: findDrawing(map) };
  }

  /** What is chosen right now: in your room, or for yourself. */
  get match(): Pick<Setup, 'mode' | 'map'> {
    if (this.picked) return this.picked;
    return this.before === 'lobby' && this.room ? this.room.setup : { mode: saved.mode, map: this.wishFor(saved.mode) };
  }

  pickMatch(mode: ModeId, map: string): void {
    save({ mode, maps: { ...saved.maps, [mode]: map } });
    this.click('pick');
    if (this.before === 'lobby' && this.room) this.changeSetup(this.wish(mode, map));
    this.leavePicker();
  }

  // ------------------------------------------------------- your own maps

  /** To the map maker, with a drawing from your book or a new one. `map` is what you had chosen before. */
  drawMap(drawing: Drawing | null, map: string): void {
    if (!drawing) return;
    if (!findDrawing(drawing.id) && isBookFull()) return this.toast(t('You have a lot of maps. Delete one first.'), 'bad');
    this.drawing = drawing;
    this.picked = { mode: drawing.mode, map };
    this.go('draw');
  }

  leaveDrawing(): void {
    this.go('matches');
  }

  finishDrawing(drawing: Drawing): void {
    this.pickMatch(drawing.mode, drawing.id);
    this.toast(t('Your map is ready!'), 'good');
  }

  /** A match against bots, and then back to the map maker. Friends who wait in a room don't notice. */
  tryDrawing(drawing: Drawing): void {
    this.fullscreen();
    const player = { name: saved.name || t('You'), brawler: saved.brawler, kit: this.kitOf(this.brawler) };
    const link = new SoloLink(player, { mode: drawing.mode, map: drawing.id, drawn: drawing, bots: saved.bots }, {
      message: (message) => {
        if (message.t === 's') this.game?.receive(message, link.behind);
        else if (message.t === 'match') this.startGame(message.match, link, () => this.leaveTraining());
        else if (message.t === 'end') {
          this.game?.finish(message.results);
          this.resultsTimer = window.setTimeout(() => this.leaveTraining(), DANCE);
        }
      },
    });
    this.practice = { link, from: 'draw' };
    link.send({ t: 'play', on: true });
  }

  askToDelete(drawing: Drawing): void {
    this.open(
      windowBox(
        this,
        t('Delete {name}?', { name: drawing.name }),
        el(
          'div',
          { class: 'row' },
          button(t('Keep it'), { look: 'sun', tap: () => this.closeWindow() }),
          button(t('Delete'), {
            icon: 'trash',
            look: 'red',
            tap: () => {
              this.closeWindow();
              dropDrawing(drawing.id);
              this.picked = { mode: drawing.mode, map: '' };
              this.refresh();
            },
          }),
        ),
      ),
    );
  }

  private get playerName(): string {
    return saved.name || t('Player');
  }

  get canGoOnline(): boolean {
    return !previewOnly;
  }

  /** You, in the room you are in. */
  private get me(): MemberView | undefined {
    return this.room?.members.find((m) => m.id === this.room?.you);
  }

  /** The room runs on this device. */
  get hosting(): boolean {
    return this.link instanceof HostLink;
  }

  get searching(): boolean {
    return this.search !== null;
  }

  rename(name: string): void {
    save({ name: name.trim() });
    this.link?.send({ t: 'me', name: this.playerName });
  }

  choose(def: BrawlerDef): void {
    save({ brawler: def.id });
    this.link?.send({ t: 'me', brawler: def.id, kit: this.kitOf(def) });
  }

  /** The star power and the add-ons that you chose for somebody. */
  kitOf(def: BrawlerDef): Kit {
    return readKit(saved.kits[def.id]);
  }

  /** Somebody in the outfit that you chose for them. */
  dressed(def: BrawlerDef = this.brawler): BrawlerDef {
    return dress(def, this.kitOf(def).skin);
  }

  /** Puts on the outfit that you just won. */
  wearPrize(): void {
    if (!this.prize) return;
    const { def, skin } = this.prize;
    this.prize.worn = true;
    this.equip(def, { ...this.kitOf(def), skin });
    this.click('power');
    this.draw(false);
  }

  equip(def: BrawlerDef, kit: Kit): void {
    save({ kits: { ...saved.kits, [def.id]: kit } });
    if (def.id === saved.brawler) this.link?.send({ t: 'me', kit });
  }

  setLanguage(language: Language): void {
    setLanguage(language);
    this.draw(false);
  }

  setSound(on: boolean): void {
    save({ sound: on });
    this.sound.on = on;
  }

  /** Full screen on phones: right now, and every time a match starts. */
  setFullscreen(on: boolean): void {
    save({ fullscreen: on });
    void fillScreen(on);
  }

  setQuality(quality: Quality): void {
    save({ quality });
    this.screen.setQuality(quality);
  }

  // --------------------------------------------------------------- playing

  playSolo(mode: ModeId): void {
    this.hangUp();
    this.fullscreen();
    this.link = new SoloLink(
      { name: saved.name || t('You'), brawler: saved.brawler, kit: this.kitOf(this.brawler) },
      { ...this.wish(mode), bots: saved.bots },
      { message: (m) => this.hear(m) },
    );
    this.link.send({ t: 'play', on: true });
  }

  /** To the training ground with this brawler, or change into them when we are there already. */
  train(def: BrawlerDef = this.brawler, chosen: Pick<Kit, 'star' | 'gadget'> = this.kitOf(def)): void {
    const from = this.practice?.from ?? this.place;
    this.stopTraining();
    this.closeWindow();
    this.fullscreen();
    this.tried = def;
    const link = new SoloLink({ name: saved.name || t('You'), brawler: def.id, kit: { ...this.kitOf(def), star: chosen.star, gadget: chosen.gadget } }, { mode: 'training' }, {
      message: (message) => {
        if (message.t === 's') this.game?.receive(message, link.behind);
        else if (message.t === 'match') {
          this.startGame(message.match, link, () => this.leaveTraining(), {
            wishes: this.wishes,
            change: (wishes) => link.send({ t: 'train', wishes: Object.assign(this.wishes, wishes) }),
            swap: () => this.open(practiceWindow(this, def, chosen)),
          });
        }
      },
    });
    this.practice = { link, from };
    link.send({ t: 'play', on: true });
    link.send({ t: 'train', wishes: this.wishes });
  }

  private leaveTraining(): void {
    this.closeWindow();
    this.go(this.practice?.from ?? 'home');
  }

  private stopTraining(): void {
    this.practice?.link.close();
    this.practice = null;
  }

  playOnline(mode: ModeId): void {
    if (!this.canGoOnline) return this.open(noServerWindow(this));
    // Strangers don't know your own maps, but bots play everywhere.
    if (findDrawing(this.wishFor(mode))) return this.playSolo(mode);
    this.fullscreen();
    if (gameServer()) {
      this.connect();
      this.link?.send({ t: 'quick', mode, map: this.wishFor(mode) });
    } else {
      this.hangUp();
      this.search = { mode, tries: 0 };
      this.openPublicRoom();
    }
    this.go('waiting');
  }

  createRoom(): void {
    if (!this.canGoOnline) return this.open(noServerWindow(this));
    if (!gameServer()) return this.host();
    this.connect();
    this.link?.send({ t: 'create', setup: this.wish(saved.mode) });
    this.go('waiting');
  }

  joinRoom(code: string): void {
    if (!this.canGoOnline) return this.open(noServerWindow(this));
    if (gameServer()) this.connect();
    else this.call(roomName(code));
    this.link?.send({ t: 'join', code });
    this.go('waiting');
  }

  // ----------------------------------------- rooms without a game server

  /** Opens a room for friends that runs on this device. `again` brings one back. */
  private host(again: { code: string; key: string } | null = null): void {
    this.hangUp();
    this.newLine();
    this.link = new HostLink({
      again,
      build: BUILD,
      me: { name: this.playerName, brawler: saved.brawler, kit: this.kitOf(this.brawler) },
      setup: this.wish(saved.mode),
      listener: { message: (m) => this.hear(m), state: (s) => this.lineChanged(s) },
      opened: rememberRoom,
      taken: () => {},
    });
    this.go('waiting');
  }

  /** Connects to the device where a room runs. */
  private call(name: string, search: typeof this.search = null): void {
    this.hangUp();
    this.search = search;
    this.newLine();
    this.link = new OnlineLink(
      () => new CallingWire(name),
      () => ({ token: this.token, name: this.playerName, brawler: saved.brawler, kit: this.kitOf(this.brawler) }),
      { message: (m) => this.hear(m), state: (s) => this.lineChanged(s) },
      search ? STRANGERS : FRIENDS,
    );
  }

  /** Whoever looks for others first opens a room for everybody. Those who come later find it there. */
  private openPublicRoom(): void {
    const { search } = this;
    if (!search) return;
    if (++search.tries > MAX_SEARCHES) return this.goHomeWith(t('Could not reach the other players. Try again.'));
    this.link?.close();
    this.newLine();
    this.link = new HostLink({
      open: true,
      build: BUILD,
      me: { name: this.playerName, brawler: saved.brawler, kit: this.kitOf(this.brawler) },
      setup: { mode: search.mode, map: this.wishFor(search.mode) },
      listener: { message: (m) => this.hear(m), state: (s) => this.lineChanged(s) },
      opened: () => {},
      taken: () => this.call(openName(search.mode), search),
    });
  }

  /** The open room we found is full, or its match has just started. Then look once more. */
  private searchAgain(): boolean {
    if (!this.search || this.room) return false;
    this.link?.close();
    this.link = null;
    clearTimeout(this.searchTimer);
    this.searchTimer = window.setTimeout(() => this.openPublicRoom(), 700);
    return true;
  }

  private newLine(): void {
    this.linkState = 'connecting';
    this.connectingSince = performance.now();
  }

  changeSetup(setup: Partial<Setup>): void {
    if (setup.mode) save({ mode: setup.mode });
    if (setup.bots && setup.bots !== 'off' && this.room?.kind === 'solo') save({ bots: setup.bots });
    this.link?.send({ t: 'setup', setup });
  }

  changeTeam(team: number): void {
    this.link?.send({ t: 'me', team });
  }

  /** Ready! The match starts when everybody in the room is. */
  start(): void {
    this.fullscreen();
    this.link?.send({ t: 'play', on: true });
  }

  /** Not ready after all. */
  wait(): void {
    this.link?.send({ t: 'play', on: false });
  }

  askToKick(member: MemberView): void {
    this.open(
      windowBox(
        this,
        t('Send {name} out of the room?', { name: member.name }),
        el('p', { text: t('They can come back with the code.') }),
        el(
          'div',
          { class: 'row' },
          button(t('Stay'), { look: 'sun', tap: () => this.closeWindow() }),
          button(t('Send {name} away', { name: member.name }), {
            icon: 'door',
            look: 'red',
            tap: () => {
              this.closeWindow();
              this.link?.send({ t: 'kick', id: member.id });
            },
          }),
        ),
      ),
    );
  }

  /** The big button after a match. */
  again(): void {
    const { room } = this;
    if (room?.kind === 'friends') {
      this.go('lobby');
      this.start();
    } else if (room?.kind === 'solo') {
      // The arena may still be behind its curtain. Then start as soon as it is free.
      if (room.playing) this.startAgain = true;
      else this.start();
    } else this.playOnline(this.results?.mode ?? saved.mode);
  }

  /** The button that leaves a room. Whoever runs it is asked first, because it closes for everybody. */
  leaveRoom(): void {
    if (this.link instanceof HostLink && this.link.friends) this.askToLeave();
    else this.leave();
  }

  leave(): void {
    this.link?.send({ t: 'leave' });
    this.hangUp();
    this.go('home');
  }

  /** Sends the invite link the way your phone sends things, or copies it. */
  async invite(): Promise<void> {
    if (!this.room) return;
    const url = inviteLink(this.room.code);
    const text = t('Play ItzikStars with me! Room {code}', { code: this.room.code });
    if (phone) {
      phone.share(`${text}\n${url}`);
      return;
    }
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: 'ItzikStars', text, url });
        return;
      } catch (error) {
        // Closing the menu is fine. Anything else: copy the link instead.
        if ((error as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      this.toast(t('Link copied. Send it to your friends!'), 'good');
    } catch {
      this.open(
        windowBox(
          this,
          t('Invite friends'),
          el('p', { text: t('Send them this link:') }),
          el('input', { attrs: { value: url, readonly: true, dir: 'ltr', 'aria-label': t('Invite link') } }),
        ),
      );
    }
  }

  /** Only the four numbers, for telling somebody. */
  async copyCode(): Promise<void> {
    if (!this.room) return;
    try {
      await navigator.clipboard.writeText(this.room.code);
      this.toast(t('Code copied: {code}', { code: this.room.code }), 'good');
    } catch {
      // Not allowed here. Then the invite window shows the whole link.
      await this.invite();
    }
  }

  /** Makes sure there is a line to the server. */
  private connect(): void {
    if (this.link instanceof OnlineLink) return;
    this.hangUp();
    this.newLine();
    this.link = new OnlineLink(
      socketTo(gameServer() ?? location.origin),
      () => ({ token: this.token, name: this.playerName, brawler: saved.brawler, kit: this.kitOf(this.brawler) }),
      { message: (m) => this.hear(m), state: (s) => this.lineChanged(s) },
    );
  }

  private hangUp(): void {
    this.link?.close();
    this.link = null;
    this.search = null;
    clearTimeout(this.searchTimer);
    this.startAgain = false;
    this.leftRoom();
    clearTimeout(this.resultsTimer);
  }

  private leftRoom(): void {
    this.room = null;
    rememberRoom(null);
    if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
  }

  private lineChanged(state: LinkState): void {
    this.linkState = state;
    // The training ground needs no line.
    if (state === 'lost' && !this.practice) this.game?.lostConnection();
    if (state === 'open' && !this.practice) this.game?.reconnected();
    if (state === 'failed' && this.link instanceof OnlineLink && this.searchAgain()) return;
    if (state === 'failed' || state === 'taken-over') {
      let problem: Text = 'There is no room with this code.';
      if (gameServer()) problem = 'Could not reach the game server.';
      else if (this.hosting) problem = 'Could not connect. Is the internet on?';
      else if (this.room) problem = 'The room is closed.';
      else if (this.link instanceof OnlineLink && this.link.blocked) problem = 'The room is there, but your networks do not let you in. Try the same Wi-Fi.';
      this.goHomeWith(t(state === 'failed' ? problem : 'You opened the game in another window.'));
      return;
    }
    if (this.place === 'waiting') this.refresh();
  }

  private goHomeWith(problem: string): void {
    this.hangUp();
    this.go('home');
    this.toast(problem, 'bad');
  }

  // ----------------------------------------------------------- messages in

  private hear(message: ServerMessage): void {
    switch (message.t) {
      case 's':
        if (this.practice) return;
        if (this.arrival && !this.game) {
          this.arrival.early.push([message, this.link?.behind]);
          // Nothing is drawn while the phone is locked, and the match does not wait forever.
          if (this.arrival.early.length > PATIENCE) this.walkIn();
        } else this.game?.receive(message, this.link?.behind);
        return;
      case 'welcome':
        // The website was updated while this page was open.
        if (BUILD && message.build && message.build !== BUILD && !apart) this.newBuild = message.build;
        return;
      case 'room':
        // Everybody in a room needs the same version, or somebody may not know a new brawler.
        if (!this.switchInto(message.room.code)) this.enterRoom(message.room);
        return;
      case 'match':
        this.stopTraining();
        this.startAgain = false;
        this.results = null;
        clearTimeout(this.resultsTimer);
        this.startGame(message.match, this.link, () => this.askToLeave());
        return;
      case 'end':
        this.results = message.results;
        {
          const won = this.won(message.results);
          const def = findBrawler(message.results.rows.find((r) => r.id === message.results.you)?.brawler ?? '') ?? this.brawler;
          const winsWith = () => saved.stats.brawlers[def.id]?.wins ?? 0;
          const before = unlocked(winsWith());
          save({ wins: saved.wins + Number(won), stats: addMatch(saved.stats, message.results, won, !!findMode(message.results.mode)?.teams) });
          const now = unlocked(winsWith());
          this.prize = now > before ? { def, skin: now - 1, worn: false } : null;
        }
        this.closeWindow();
        // Out, and the others play on: nothing to celebrate here, so straight to your place.
        if (message.results.rows.some((r) => r.place === 0) && !findMode(message.results.mode)?.teams) return this.go('results');
        this.game?.finish(message.results);
        this.resultsTimer = window.setTimeout(() => this.go('results'), DANCE);
        return;
      case 'left':
        this.sentAway(message.kicked);
        return;
      case 'error':
        this.failed(message.code);
        return;
      default:
    }
  }

  /** Puts a match on the screen. */
  private startGame(match: MatchView, link: Link | null, leave: () => void, practice?: PracticePanel): void {
    this.closeWindow();
    this.endGame();
    const { screen, sound, portraits } = this;
    const build = () => {
      const ready = () => {
        if (this.arrival) this.arrival.built = true;
        else link?.send({ t: 'ready' });
      };
      this.game = new Game({ screen, sound, portraits, match, send: (m) => link?.send(m), ready, leave, fill: () => this.setFullscreen(true), practice, phase: link?.behind });
    };
    // On the training ground there is nobody to introduce, and a match that you come back to goes on without you.
    if (practice || this.practice || match.tick >= match.begins) build();
    else {
      this.arrival = { build, link, since: performance.now() / 1000, pictures: 0, built: false, early: [] };
      this.curtain.replaceChildren(versusScreen(this, match));
      const empty = el('div');
      this.page.replaceWith(empty);
      this.page = empty;
      this.sound.play('versus');
    }
    this.go('match');
    keepAwake(true);
  }

  /** One step after the other, so the screen with both teams is there at once and never stands still for long. */
  private arrive(at: number): void {
    const { arrival } = this;
    if (!arrival || ++arrival.pictures < 3) return;
    if (!this.game) {
      if (this.portraits.work(this.screen, false)) return;
      this.walkIn();
    } else if (arrival.built && at - arrival.since > READING) {
      this.arrival = null;
      arrival.link?.send({ t: 'ready' });
      const doors = this.curtain.firstElementChild;
      doors?.classList.add('open');
      setTimeout(() => doors?.remove(), OPENING * 1000);
    }
  }

  /** Makes the arena, and tells it what happened in the meantime. */
  private walkIn(): void {
    if (!this.arrival) return;
    this.arrival.build();
    this.draw(false);
    for (const [message, behind] of this.arrival.early) (this.game as Game | null)?.receive(message, behind);
    this.arrival.early = [];
  }

  private won({ mode, rows, you, winner }: MatchResults): boolean {
    const me = rows.find((r) => r.id === you);
    return findMode(mode)?.teams ? winner === me?.team : me?.place === 1;
  }

  private enterRoom(room: RoomView): void {
    const known = this.room;
    this.room = room;
    if (known && known.members.length < room.members.length) this.sound.play('join');
    const eager = (r: RoomView | null) => r?.members.filter((m) => m.ready && m.id !== r.you).length ?? 0;
    if (eager(room) > eager(known) && this.place !== 'match') this.sound.play('join');
    if (room.kind === 'friends' && known?.code !== room.code) {
      if (!(this.link instanceof HostLink)) rememberRoom(room.code);
      history.replaceState(history.state, '', `#${room.code}`);
    }
    if (this.startAgain && !room.playing) {
      this.startAgain = false;
      this.start();
      return;
    }
    // The match is gone, and nobody said how it ended.
    if (this.practice) return;
    if (this.place === 'match' && room.kind === 'friends' && !this.results && !this.me?.playing) return this.go('lobby');
    // Shows who is ready for the next match.
    if (this.place === 'results' && room.kind === 'friends') this.refresh();
    // Do not pull anyone out of a match, the results or the brawler picker.
    if (this.place === 'match' || this.place === 'results' || (PICKERS.includes(this.place) && this.before === 'lobby')) return;
    // Against bots there is nothing to wait for.
    if (room.kind === 'solo' && this.place !== 'lobby') return;
    const goal = room.kind === 'public' ? 'waiting' : 'lobby';
    if (this.place === goal) this.refresh();
    else this.go(goal);
  }

  /** The server says that we are in no room. */
  private sentAway(kicked = false): void {
    const { room } = this;
    // Right after connecting this is normal.
    if (!room) return;
    this.leftRoom();
    // Whoever ran the open room went away before the match. Then look for another one.
    if (this.place === 'waiting' && this.searchAgain()) return this.refresh();
    if (!gameServer()) {
      this.link?.close();
      this.link = null;
    }
    // A public room lets go of everyone when its match is over.
    if (this.results && (this.place === 'match' || this.place === 'results')) return;
    this.goHomeWith(t(kicked ? 'The leader of the room sent you out.' : 'The room is closed.'));
  }

  private failed(code: ErrorCode): void {
    if (code === 'room-full' && this.searchAgain()) return;
    if (code === 'old-version') {
      this.hangUp();
      this.go('home');
      this.open(
        windowBox(
          this,
          t('Time for an update'),
          el('p', { text: t('There is a newer version of the game.') }),
          button(t('Get it'), { icon: 'check', look: 'sun', tap: () => (packed ? this.toWebsite() : location.reload()) }),
        ),
      );
      return;
    }
    if (this.place !== 'waiting' || this.room) {
      this.toast(t(PROBLEMS[code]), 'bad');
      return;
    }
    this.goHomeWith(t(PROBLEMS[code]));
    if (code === 'no-room' || code === 'room-full') this.open(friendsWindow(this));
  }

  private askToLeave(): void {
    const playing = this.place === 'match' && !this.results;
    const friends = this.room?.kind === 'friends';
    // The room of your friends stays open, so the way out of a match leads there.
    const back = () => {
      if (playing) this.link?.send({ t: 'exit' });
      this.go('lobby');
    };
    if (this.place === 'match' && this.results) return friends ? back() : this.leave();
    const words: Text = !playing
      ? 'The room runs on your device. When you leave, it closes for everybody.'
      : friends
        ? 'A bot will take over for you. You go back to your friends’ room.'
        : this.room?.kind === 'solo' || this.hosting
          ? 'The match against the bots ends here.'
          : 'A bot will take over for you.';
    this.open(
      windowBox(
        this,
        t(playing ? 'Leave the match?' : 'Close the room?'),
        el('p', { text: t(words) }),
        el(
          'div',
          { class: 'row' },
          button(t(playing ? 'Keep playing' : 'Stay'), { look: 'sun', tap: () => this.closeWindow() }),
          button(t('Leave'), {
            icon: 'door',
            look: 'red',
            tap: () => {
              this.closeWindow();
              if (playing && friends) back();
              else this.leave();
            },
          }),
        ),
      ),
    );
  }

  private endGame(): void {
    keepAwake(false);
    if (this.game) keepSimple(this.screen.simple);
    this.game?.dispose();
    this.game = null;
    this.arrival = null;
    this.curtain.replaceChildren();
  }

  // ----------------------------------------------------------------- misc

  /** Phones get the whole screen, sideways. Computers stay as they are. */
  private fullscreen(): void {
    if (saved.fullscreen) void fillScreen(true);
  }
}
