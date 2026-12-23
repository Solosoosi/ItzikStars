// Where the game website is, and the game server if there is one.

import { SERVER, WEBSITE } from '../../../shared/config.ts';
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

/** Set while building the website for GitHub Pages, where no server runs behind it. */
const onlyPages = import.meta.env.VITE_PAGES === '1';

/** The game server, such as https://example.com. Null when players connect directly with each other. */
export function gameServer(): string | null {
  const known = cleanAddress(SERVER);
  if (packed) return cleanAddress(saved.server) || known || null;
  // Without a word about it, the server is where this page came from.
  return known || (onlyPages ? null : location.origin);
}

/** The website of the game, such as https://example.com/game, without a slash at the end. */
export function website(): string {
  if (packed) return gameServer() ?? WEBSITE;
  return location.origin + location.pathname.replace(/\/[^/]*$/, '');
}

export const socketAddress = (site: string): string => `${site.replace(/^http/, 'ws')}/ws`;

/** Asks a website which version of the game it has. Null when it does not answer. */
export async function versionAt(site: string): Promise<string | null> {
  // A server that is asleep needs a while for its first answer. Plain websites only have the file.
  for (const page of gameServer() ? ['health', 'build.json'] : ['build.json']) {
    try {
      const answer = await fetch(`${site}/${page}`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
      if (answer.ok) return ((await answer.json()) as { build?: string }).build ?? '';
    } catch {
      // Then the next one.
    }
  }
  return null;
}

/** The link you send to friends. It opens the game and the right room. */
export const inviteLink = (code: string): string => `${website()}/#${code}`;
