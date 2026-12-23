// Remembers which room you are in while this tab lives. Phones like to throw a
// page away while you send the invite in another app, and then load it again.

const KEY = 'itzikstars-room';

/** `key` is only there when the room runs on this device. With it the room can be opened again. */
export function rememberRoom(code: string | null, key = ''): void {
  try {
    if (code) sessionStorage.setItem(KEY, `${code} ${key}`);
    else sessionStorage.removeItem(KEY);
  } catch {
    // Not allowed here. Then you tap the invite once more after a reload.
  }
}

export function rememberedRoom(): { code: string; key: string } | null {
  try {
    const [code, key = ''] = (sessionStorage.getItem(KEY) ?? '').split(' ');
    return code ? { code, key } : null;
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
