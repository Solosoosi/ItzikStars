// Where the game server is.

import { saved } from '../store.ts';

/** True inside the Android app, where the game is packed into the app itself. */
export const inApp = 'Capacitor' in window || location.protocol === 'capacitor:' || location.protocol === 'file:';

/** Set while building: the address of your website, for the app. */
const BUILT_IN = (import.meta.env.VITE_SERVER as string | undefined) ?? '';
/** Set while building a page that can never reach a server, such as a preview. */
export const previewOnly = import.meta.env.VITE_PREVIEW === '1';

/** Turns what somebody typed into a proper address. Empty when it makes no sense. */
export function cleanAddress(typed: string): string {
  const text = typed.trim();
  if (!text) return '';
  try {
    const local = /^(https?:\/\/)?(localhost|\d+\.\d+\.\d+\.\d+)([:/]|$)/.test(text);
    const url = new URL(/^https?:\/\//.test(text) ? text : `${local ? 'http' : 'https'}://${text}`);
    return url.hostname.includes('.') || url.hostname === 'localhost' ? url.origin : '';
  } catch {
    return '';
  }
}

/** The website of the game, such as https://example.com, or null when there is none yet. */
export function website(): string | null {
  if (previewOnly) return null;
  const chosen = cleanAddress(saved.server) || cleanAddress(BUILT_IN);
  if (chosen) return chosen;
  return inApp || !location.protocol.startsWith('http') ? null : location.origin;
}

export const socketAddress = (site: string): string => `${site.replace(/^http/, 'ws')}/ws`;

/** The link you send to friends. It opens the game and the right room. */
export function inviteLink(code: string): string {
  const site = website();
  const page = site === location.origin ? site + location.pathname : `${site}/`;
  return `${page}#${code}`;
}
