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

const { userAgent, maxTouchPoints } = navigator;
/** iPhones and iPads. An iPad says that it is a Mac, but Macs have no touch screen. */
export const onApple = /iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && maxTouchPoints > 1);
export const onAndroid = userAgent.includes('Android');

/** Opened from the Home Screen, without any browser around it. */
export const standalone = (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

/** An iPhone where the browser takes a part of the screen away. Only the Home Screen helps there. */
export const iPhoneBrowser = onApple && !standalone && window.top === window;

/** True when the app wanted to open the website and came back because that did not work. */
export const websiteFailed = packed && location.search === '?failed';
