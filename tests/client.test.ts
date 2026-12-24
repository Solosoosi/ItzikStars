// Parts of the client that work without a browser: the Hebrew texts and the sharpness of the picture.

import { describe, expect, test } from 'vitest';
import { BOTS, HEBREW } from '../client/src/lang/he.ts';
import { Tuner } from '../client/src/view/stage.ts';

describe('Hebrew', () => {
  const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

  test.each(Object.entries(HEBREW))('"%s"', (english, hebrew) => {
    expect(hebrew.trim()).not.toBe('');
    expect(holes(hebrew), 'words in {brackets} have to stay the same').toEqual(holes(english));
  });

  test('knows every bot', () => {
    for (const name of Object.values(BOTS)) expect(name).toMatch(/[א-ת]/);
  });
});

describe('sharpness of the picture', () => {
  /** Plays for a while on a phone whose speed depends on the level. Returns the level at the end. */
  const play = (pace: (level: number) => number, seconds = 60): number => {
    const tuner = new Tuner();
    for (let time = 0; time < seconds; ) {
      const frame = pace(tuner.level);
      tuner.frame(frame);
      time += frame;
    }
    return tuner.level;
  };

  test('stays sharp on a fast phone', () => {
    expect(play(() => 1 / 60)).toBe(0);
  });

  test('gets simpler until a slow phone keeps up', () => {
    expect(play((level) => [1 / 25, 1 / 32, 1 / 42, 1 / 58, 1 / 60][level])).toBe(3);
  });

  test('a very slow phone does not try every level on the way', () => {
    const tuner = new Tuner();
    let seen = 0;
    while (tuner.level === 0 && seen++ < 1000) tuner.frame(1 / 12);
    expect(tuner.level).toBe(2);
  });

  test('stays sharp when the phone never draws more than 30 pictures per second', () => {
    expect(play(() => 1 / 30)).toBe(0);
  });

  test('ignores breaks', () => {
    const tuner = new Tuner();
    for (let i = 0; i < 100; i++) expect(tuner.frame(1)).toBe(false);
  });
});
