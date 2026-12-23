import { newToken, saved } from '../store.ts';

const KEY = 'itzikstars-seat';

/**
 * The secret that lets you come back to your place after losing signal. It stays
 * the same on this device, but a second tab gets its own, so two people can try
 * the game in two windows of one computer.
 */
export async function claimToken(): Promise<string> {
  const read = () => {
    try {
      return sessionStorage.getItem(KEY);
    } catch {
      return null;
    }
  };
  const mine = read();
  if (mine) return mine;

  if (navigator.locks) {
    const free = await new Promise<boolean>((resolve) => {
      navigator.locks
        .request(`${KEY}-${saved.token}`, { ifAvailable: true }, (lock) => {
          resolve(lock !== null);
          // Keep it for as long as this tab is open.
          return lock ? new Promise<void>(() => {}) : undefined;
        })
        .catch(() => resolve(false));
    });
    if (free) return saved.token;
  }
  const token = newToken();
  try {
    sessionStorage.setItem(KEY, token);
  } catch {
    // Then a reload counts as a new player. Everything else works.
  }
  return token;
}
