// Where the game server is.

import { WEBSITE } from '../../../shared/config.ts';
import { packed } from '../phone.ts';
import { saved } from '../store.ts';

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
  // The website plays on the server it came from. Only the app has to be told where that is.
  if (!packed) return location.origin;
  return cleanAddress(saved.server) || cleanAddress(WEBSITE) || null;
}

export const socketAddress = (site: string): string => `${site.replace(/^http/, 'ws')}/ws`;

/** Asks a website which version of the game it has. Null when it does not answer. */
export async function versionAt(site: string): Promise<string | null> {
  try {
    const answer = await fetch(`${site}/health`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
    const health = (await answer.json()) as { ok?: boolean; build?: string };
    return health.ok ? (health.build ?? '') : null;
  } catch {
    return null;
  }
}

/** The link you send to friends. It opens the game and the right room. */
export function inviteLink(code: string): string {
  const site = website();
  const page = site === location.origin ? site + location.pathname : `${site}/`;
  return `${page}#${code}`;
}
