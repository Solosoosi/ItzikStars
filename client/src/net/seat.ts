// Remembers which room you are in while this tab lives. Phones like to throw a
// page away while you send the invite in another app, and then load it again.

const KEY = 'itzikstars-room';

export function rememberRoom(code: string | null): void {
  try {
    if (code) sessionStorage.setItem(KEY, code);
    else sessionStorage.removeItem(KEY);
  } catch {
    // Not allowed here. Then you tap the invite once more after a reload.
  }
}

export function rememberedRoom(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Loads the page again to get a newer version of the game. Only once per version, never in circles. */
export function reloadFor(build: string): boolean {
  const key = 'itzikstars-build';
  try {
    if (sessionStorage.getItem(key) === build) return false;
    sessionStorage.setItem(key, build);
  } catch {
    return false;
  }
  location.reload();
  return true;
}
