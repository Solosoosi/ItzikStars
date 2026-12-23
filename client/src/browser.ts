// Things that phone browsers do by themselves and that get in the way of a game.

import { inApp } from './phone.ts';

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
