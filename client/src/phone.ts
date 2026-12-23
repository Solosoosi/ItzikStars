// What the Android app can do for the game.
// The other end is android/src/main/java/io/github/solosoosi/itzikstars/MainActivity.java

interface Phone {
  /** Opens the menu for sending something to a friend. */
  share(text: string): void;
  /** Shows the game from the website instead of the copy inside the app. */
  open(address: string): void;
  /** Both copies of the game remember the same name, brawler and settings. */
  load(): string;
  save(text: string): void;
}

export const phone = (window as { ItzikApp?: Phone }).ItzikApp ?? null;

/** True in the Android app. */
export const inApp = phone !== null;

/** True for the copy of the game that is packed into the app and works without internet. */
export const packed = inApp && location.hostname === 'appassets.androidplatform.net';

/** True when the app wanted to open the website and came back because that did not work. */
export const websiteFailed = packed && location.search === '?failed';
