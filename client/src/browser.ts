// Things that phone browsers do by themselves and that get in the way of a game.

import { inApp, standalone } from './phone.ts';

/** With less than this left above the keyboard, windows only show the field you type in. */
const TIGHT = 300;

export function tameBrowser(): void {
  const root = document.documentElement;
  const seen = window.visualViewport;
  const writing = () => document.activeElement instanceof HTMLInputElement;

  // The keyboard covers the page on iPhones and pushes it around on others. Windows stay in the part you can see.
  const measure = () => {
    const height = seen?.height ?? innerHeight;
    root.style.setProperty('--seen-top', `${Math.max(0, seen?.offsetTop ?? 0)}px`);
    root.style.setProperty('--seen-height', `${height}px`);
    root.classList.toggle('typing', writing() && height < TIGHT);
  };
  measure();
  for (const kind of ['resize', 'scroll']) seen?.addEventListener(kind, measure);
  addEventListener('resize', measure);
  addEventListener('focusin', measure);
  addEventListener('focusout', () => {
    measure();
    // Safari sometimes leaves the page shifted after typing.
    setTimeout(() => writing() || scrollTo(0, 0), 60);
  });

  // Safari zooms with two fingers even when the page asks it not to.
  for (const kind of ['gesturestart', 'gesturechange']) document.addEventListener(kind, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.target instanceof HTMLInputElement || e.preventDefault());
}

// ----------------------------------------------------------- the whole screen

// Safari on iPads only knows the old names. iPhones may know none of them: there the Home Screen helps.
type Old = { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type OldElement = { webkitRequestFullscreen?: () => void };
const page = document.documentElement as HTMLElement & OldElement;
const old = document as Document & Old;

/** A phone or tablet whose browser gives a website the whole screen. The app has it anyway. */
export const canFill = !inApp && !standalone && matchMedia('(pointer: coarse)').matches && window.top === window && Boolean(page.requestFullscreen ?? page.webkitRequestFullscreen);

export const isFull = (): boolean => Boolean(document.fullscreenElement ?? old.webkitFullscreenElement);

/** Takes the whole screen, sideways, or gives it back. Browsers only allow it right after a tap. */
export async function fillScreen(on: boolean): Promise<void> {
  if (!canFill || on === isFull()) return;
  try {
    if (!on) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else old.webkitExitFullscreen?.();
      return;
    }
    if (page.requestFullscreen) await page.requestFullscreen({ navigationUI: 'hide' });
    else page.webkitRequestFullscreen?.();
    await (screen.orientation as unknown as { lock?(o: string): Promise<void> }).lock?.('landscape');
  } catch {
    // Not every phone allows it. The game works without.
  }
}

export function onFillChange(tell: () => void): void {
  for (const kind of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(kind, tell);
}

// ------------------------------------------------------- the screen stays on

let wanted = false;
let lock: { release(): Promise<void> } | null = null;

async function hold(): Promise<void> {
  if (!wanted || lock || document.visibilityState !== 'visible') return;
  try {
    const held = await navigator.wakeLock.request('screen');
    held.addEventListener('release', () => (lock = null));
    if (wanted) lock = held;
    else await held.release();
  } catch {
    // Old browsers do not know this, and an empty battery may forbid it.
  }
}

/** Keeps the phone from going dark during a match. The Android app does that by itself. */
export function keepAwake(on: boolean): void {
  if (inApp) return;
  wanted = on;
  if (on) void hold();
  else void lock?.release().catch(() => {});
}
// Phones let go of it whenever you look at something else.
document.addEventListener('visibilitychange', () => void hold());
