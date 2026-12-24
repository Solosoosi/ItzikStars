// Little shakes of the phone in your hands. iPhones do not let websites do that.

import { saved } from './store.ts';

/** Phones that can do it. Computers often say yes, but nothing happens. */
export const canBuzz = typeof navigator.vibrate === 'function' && matchMedia('(pointer: coarse)').matches;

/** Milliseconds on, off, on... */
const FEELS = {
  hurt: 18,
  heavy: 38,
  knockout: [22, 45, 40],
  defeated: [70, 50, 110],
  ready: [14, 60, 14],
  goal: [40, 60, 40, 60, 90],
  super: 26,
  gadget: 20,
} satisfies Record<string, VibratePattern>;

let quiet = 0;

export function buzz(feel: keyof typeof FEELS): void {
  if (!canBuzz || !saved.buzz) return;
  // Ten small hits in a second must not become one long hum.
  const now = performance.now();
  if (feel === 'hurt' && now < quiet) return;
  quiet = now + 130;
  navigator.vibrate(FEELS[feel]);
}
