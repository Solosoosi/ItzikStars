// Bots play hundreds of matches against each other and show who is too strong or too weak.
//
//   npm run balance            about a minute: 250 rounds, half with medium bots and half with hard ones
//   npm run balance -- 1000    more rounds, steadier numbers
//   npm run balance -- 250 7   other luck (the last number is the seed)
//
// One round is one match in every game mode. Everybody plays on every map, with random star
// powers and add-ons. Around 50% wins is fair; between 45 and 55 nobody will complain.

import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { BRAWLERS } from '../shared/brawlers/index.ts';
import { ticks } from '../shared/config.ts';
import { GEARS } from '../shared/gears.ts';
import { randomKit } from '../shared/kit.ts';
import { mapsFor } from '../shared/maps/index.ts';
import { MODES } from '../shared/modes/index.ts';
import { Match } from '../shared/room/match.ts';

interface Count {
  plays: number;
  wins: number;
  damage: number;
  knockouts: number;
  defeats: number;
}

type Tally = Record<string, Count>;
interface Job {
  from: number;
  rounds: number;
  seed: number;
}

/** The same luck every time, so a change of numbers is what makes the difference. */
function luck(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ (state >>> 15), 1 | state);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 2 ** 32;
  };
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const cards = [...list];
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

function play({ from, rounds, seed }: Job): Tally {
  const tally: Tally = {};
  for (let round = from; round < from + rounds; round++) {
    const random = luck(seed * 100_003 + round);
    // Everybody is dealt out like cards, so all of them play equally often.
    let deck = shuffled(BRAWLERS, random);
    for (const mode of MODES) {
      const { group } = mode;
      const seats = mode.teams ? 2 * (mode.size ?? 3) : group ? group.size * group.teams : 8;
      if (deck.length < seats) deck = [...deck, ...shuffled(BRAWLERS.filter((b) => !deck.includes(b)), random)];
      const cast = deck.splice(0, seats).map((b) => ({ def: b, kit: randomKit(random) }));
      const maps = mapsFor(mode.id);
      const match = new Match({
        mode,
        map: maps[Math.floor(random() * maps.length)],
        seats: cast.map(({ def, kit }, i) => ({ name: def.id, brawler: def.id, kit, team: i % (group?.teams ?? 2), bot: true })),
        level: round % 2 ? 'hard' : 'normal',
        seed: Math.floor(random() * 1e9),
      });
      for (let t = 0; t < ticks(300) && !match.over; t++) match.step();
      const { result } = match.world.rules;
      match.world.fighters.forEach((f, i) => {
        const { def, kit } = cast[i];
        const won = mode.teams ? (!result || result.winner === -1 ? 0.5 : Number(result.winner === f.team)) : Number((result?.places?.[f.id] ?? seats) <= (group?.teams ?? seats) / 2);
        for (const key of [def.id, `${def.id}:${mode.id}`, `${def.id}:star${kit.star}`, ...kit.gears]) {
          const count = (tally[key] ??= { plays: 0, wins: 0, damage: 0, knockouts: 0, defeats: 0 });
          count.plays++;
          count.wins += won;
          count.damage += f.stats.damage;
          count.knockouts += f.stats.knockouts;
          count.defeats += f.stats.deaths;
        }
      });
    }
  }
  return tally;
}

function show(tally: Tally): void {
  const wins = (key: string) => (tally[key] ? (100 * tally[key].wins) / tally[key].plays : Number.NaN);
  const cell = (n: number, digits = 1, width = 7) => n.toFixed(digits).padStart(width);
  console.log(`${'wins in %'.padEnd(11)}    all${MODES.map((m) => m.id.slice(0, 9).padStart(10)).join('')}   star 1  star 2  damage   k.o.   out`);
  for (const { id } of [...BRAWLERS].sort((a, b) => wins(b.id) - wins(a.id))) {
    const { plays, damage, knockouts, defeats } = tally[id];
    const all = wins(id);
    const mark = all > 55 ? ' ▲' : all < 45 ? ' ▼' : '  ';
    console.log(
      `${id.padEnd(11)}${cell(all)}${mark}${MODES.map((m) => cell(wins(`${id}:${m.id}`), 0, 8)).join('  ')} ${cell(wins(`${id}:star0`))} ${cell(wins(`${id}:star1`))} ${cell(damage / plays, 0)} ${cell(knockouts / plays)}${cell(defeats / plays)}`,
    );
  }
  console.log(`\nAdd-ons: ${GEARS.map((g) => `${g.id} ${wins(g.id).toFixed(1)}`).join(', ')}`);
  const { plays } = tally[BRAWLERS[0].id];
  console.log(`About ${plays} matches each, so a number can be off by ${(100 / Math.sqrt(plays)).toFixed(1)} just by luck.`);
}

if (isMainThread) {
  const [rounds = 250, seed = 1] = process.argv.slice(2).map(Number);
  const hands = Math.min(availableParallelism(), rounds);
  const share = Math.ceil(rounds / hands);
  const parts = await Promise.all(
    Array.from({ length: hands }, (_, i) => {
      const job: Job = { from: i * share, rounds: share, seed };
      return new Promise<Tally>((done, fail) => new Worker(new URL(import.meta.url), { workerData: job }).once('message', done).once('error', fail));
    }),
  );
  const all: Tally = {};
  for (const part of parts) {
    for (const [key, count] of Object.entries(part)) {
      const sum = (all[key] ??= { plays: 0, wins: 0, damage: 0, knockouts: 0, defeats: 0 });
      for (const field of Object.keys(count) as (keyof Count)[]) sum[field] += count[field];
    }
  }
  show(all);
} else {
  parentPort?.postMessage(play(workerData as Job));
}
